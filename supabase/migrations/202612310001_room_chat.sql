-- Realtime carries only a per-room cursor. Seed old and future rooms so even
-- the first message produces an UPDATE on the chat subscription.
create table public.imposter_chat_events (
  topic uuid primary key references imposter.rooms(topic) on delete cascade,
  revision bigint not null default 0
);
alter table public.imposter_chat_events enable row level security;
revoke all on public.imposter_chat_events from public, anon, authenticated;
grant select on public.imposter_chat_events to authenticated;
create policy chat_members_only on public.imposter_chat_events for select to authenticated
  using (imposter.is_member(topic));

create function imposter.start_chat() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.imposter_chat_events(topic) values(new.topic);
  return new;
end;
$$;
revoke all on function imposter.start_chat() from public, anon, authenticated;
create trigger start_chat after insert on imposter.rooms
  for each row execute function imposter.start_chat();
insert into public.imposter_chat_events(topic) select topic from imposter.rooms;
do $$
begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.imposter_chat_events;
  end if;
end;
$$;

-- A null revision reserves an immutable upload path. Only published messages
-- receive a sequence number. Player IDs and names survive roster changes.
create table imposter.chat_messages (
  topic uuid references imposter.rooms(topic) on delete cascade,
  id uuid,
  revision bigint,
  sender integer not null,
  name text not null,
  sent_at timestamptz not null default clock_timestamp(),
  body text check (char_length(body) between 1 and 500 and body ~ '[^[:space:]]'),
  duration_ms integer check (duration_ms between 1 and 60000),
  primary key(topic,id),
  unique(topic,revision),
  check ((body is null) <> (duration_ms is null)),
  check (body is null or revision is not null)
);
alter table imposter.chat_messages enable row level security;
revoke all on imposter.chat_messages from public, anon, authenticated;

create function imposter.chat_view(m imposter.chat_messages) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',m.id,'revision',m.revision,'sender',m.sender,
    'name',m.name,'time',m.sent_at,'text',m.body,'duration',m.duration_ms);
$$;
revoke all on function imposter.chat_view(imposter.chat_messages) from public, anon, authenticated;

-- Storage RLS is evaluated even for paths supplied outside the app. Require
-- the exact two canonical UUIDs and bind uploads to the reserving player.
create function imposter.audio_access(path text, uploading boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
  room_topic uuid;
  message_id uuid;
begin
  room_topic := split_part(path,'/',1)::uuid;
  message_id := split_part(path,'/',2)::uuid;
  return path=room_topic::text||'/'||message_id::text
    and imposter.is_member(room_topic) and exists (
      select from imposter.chat_messages m
      where m.topic=room_topic and m.id=message_id and m.duration_ms is not null
        and case when uploading then
          m.revision is null and m.sent_at>now()-interval '15 minutes'
          and exists(select from imposter.players p where p.id=m.sender and p.account=auth.uid())
        else m.revision is not null end
    );
exception when invalid_text_representation then return false;
end;
$$;
revoke all on function imposter.audio_access(text,boolean) from public, anon;
grant execute on function imposter.audio_access(text,boolean) to authenticated;

-- Vite installs a local implementation after migrations. Without either
-- backend, a missing or unverified upload can never publish a message.
create function imposter.audio_uploaded(path text, caller uuid) returns boolean
language plpgsql stable set search_path='' as $$
begin
  if to_regclass('storage.objects') is null then return false; end if;
  return exists(select from storage.objects o
    where o.bucket_id='imposter-voice' and o.name=path and o.owner_id=caller::text
      and (o.metadata->>'size')::bigint between 1 and 2097152
      and o.metadata->>'mimetype' in ('audio/webm','audio/mp4','audio/ogg'));
end;
$$;
revoke all on function imposter.audio_uploaded(text,uuid) from public, anon, authenticated;

do $$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('imposter-voice','imposter-voice',false,2097152,array['audio/webm','audio/mp4','audio/ogg']);
    create policy imposter_voice_upload on storage.objects for insert to authenticated
      with check (bucket_id='imposter-voice' and imposter.audio_access(name,true));
    create policy imposter_voice_play on storage.objects for select to authenticated
      using (bucket_id='imposter-voice' and imposter.audio_access(name,false));
  end if;
end;
$$;

create function public.imposter_chat(command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  action text := command->>'action';
  r imposter.rooms;
  me imposter.players;
  msg imposter.chat_messages;
  mid uuid;
  body text := command->>'text';
  duration integer;
  seq bigint;
  cursor_after bigint;
  cursor_before bigint;
begin
  if caller is null then raise exception 'Sign in to chat.'; end if;
  if not imposter.take_quota(caller,'chat',150)
     or (action='send' and not imposter.take_quota(caller,'chat_send',30))
     or (action='prepare' and not imposter.take_quota(caller,'chat_voice',5)) then
    return jsonb_build_object('error','Chat limit reached. Try again in a minute.');
  end if;
  begin
    if action is null or action not in ('list','send','prepare') or octet_length(command::text)>4096 then
      raise exception 'Invalid chat request.';
    end if;
    -- Serialize publication with kicks, phase transitions and room deletion.
    select * into r from imposter.rooms where topic=(command->>'topic')::uuid for share;
    if not imposter.is_member(r.topic) then raise exception 'Room membership required.'; end if;
    if action='list' then
      cursor_after := (command->>'after')::bigint;
      cursor_before := (command->>'before')::bigint;
      if cursor_after is not null then
        return (select coalesce(jsonb_agg(imposter.chat_view(m) order by m.revision),'[]')
          from (select * from imposter.chat_messages where topic=r.topic
            and revision>cursor_after order by revision limit 50) m);
      end if;
      return (select coalesce(jsonb_agg(imposter.chat_view(m) order by m.revision),'[]')
        from (select * from imposter.chat_messages where topic=r.topic
          and revision<coalesce(cursor_before,9223372036854775807) order by revision desc limit 50) m);
    end if;

    select * into strict me from imposter.players where room=r.code and account=caller;
    mid := (command->>'id')::uuid;
    if mid is null then raise exception 'Missing message ID.'; end if;
    select * into msg from imposter.chat_messages where topic=r.topic and id=mid;
    if found then
      if msg.sender<>me.id then raise exception 'Message ID already used.'; end if;
      if msg.revision is not null then return imposter.chat_view(msg); end if;
    end if;

    if action='prepare' or msg.id is not null then
      duration := (command->>'duration')::integer;
      if duration is null or duration not between 1 and 60000 or command ? 'text' then
        raise exception 'Voice messages must be 60 seconds or less.';
      end if;
      if msg.id is null then
        insert into imposter.chat_messages(topic,id,sender,name,duration_ms)
          values(r.topic,mid,me.id,me.name,duration) returning * into msg;
      elsif duration<>msg.duration_ms or msg.sent_at<=now()-interval '15 minutes' then
        raise exception 'Recording expired. Record a new message.';
      end if;
      if action='prepare' then
        return jsonb_build_object('uploaded',imposter.audio_uploaded(r.topic||'/'||mid,caller));
      end if;
      if not imposter.audio_uploaded(r.topic||'/'||mid,caller) then
        raise exception 'Upload a valid audio file up to 2 MB.';
      end if;
    else
      if jsonb_typeof(command->'text') is distinct from 'string'
         or char_length(body) not between 1 and 500 or body !~ '[^[:space:]]' then
        raise exception 'Write 1 to 500 characters.';
      end if;
      if r.phase in ('secret','discussion') and strpos(
        lower(regexp_replace(body,'[[:space:]]+',' ','g')),
        lower(r.pair->>(case when me.spy then 1 else 0 end)))>0 then
        raise exception 'Leave your secret word out of chat.';
      end if;
    end if;

    update public.imposter_chat_events set revision=revision+1 where topic=r.topic
      returning revision into strict seq;
    if duration is null then
      insert into imposter.chat_messages(topic,id,revision,sender,name,body)
        values(r.topic,mid,seq,me.id,me.name,body) returning * into msg;
    else
      update imposter.chat_messages set revision=seq,sent_at=clock_timestamp()
        where topic=r.topic and id=mid returning * into strict msg;
    end if;
    return imposter.chat_view(msg);
  exception
    when raise_exception then return jsonb_build_object('error',sqlerrm);
    when data_exception or integrity_constraint_violation then
      return jsonb_build_object('error','Invalid chat request.');
  end;
end;
$$;
revoke all on function public.imposter_chat(jsonb) from public, anon;
grant execute on function public.imposter_chat(jsonb) to authenticated;

-- Metadata is read-only. Only the scheduled function can request a batch.
-- A reservation expires after 15 minutes. Wait 30 before collecting a file
-- so that no in-flight publish or retry can race a Storage removal.
do $setup$
begin
  if to_regclass('storage.objects') is not null then
    create function public.imposter_orphan_audio() returns table(path text)
    language sql stable security definer set search_path='' as $fn$
      select o.name from storage.objects o
      where o.bucket_id='imposter-voice' and o.created_at<now()-interval '30 minutes'
        and not exists (
          select from imposter.chat_messages m
          where m.topic::text=split_part(o.name,'/',1) and m.id::text=split_part(o.name,'/',2)
            and m.duration_ms is not null
            and (m.revision is not null or m.sent_at>now()-interval '15 minutes')
        )
      order by o.created_at limit 100
    $fn$;
    revoke all on function public.imposter_orphan_audio() from public, anon, authenticated;
    grant execute on function public.imposter_orphan_audio() to service_role;
  end if;
end;
$setup$;

-- The scheduler gets a dedicated invocation token, never the service role.
-- Until both Vault entries exist the job issues no HTTP requests.
do $setup$
begin
  if exists(select from pg_extension where extname='pg_cron') and
     to_regclass('storage.objects') is not null then
    create extension if not exists pg_net;
    perform cron.schedule('imposter-voice-cleanup','*/15 * * * *',$job$
      select net.http_post(
        url:=project.decrypted_secret||'/functions/v1/cleanup-voice',
        headers:=jsonb_build_object('Content-Type','application/json',
          'x-cleanup-token',token.decrypted_secret),
        body:='{}'::jsonb, timeout_milliseconds:=30000
      )
      from vault.decrypted_secrets project, vault.decrypted_secrets token
      where project.name='imposter_project_url' and token.name='imposter_cleanup_token'
        and project.decrypted_secret ~ '^https://[a-z0-9]+[.]supabase[.]co$'
        and length(token.decrypted_secret)>=32
    $job$);
  end if;
end;
$setup$;
