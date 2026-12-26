-- Keep the original migration history intact. Publish opaque change counters only.
alter table imposter.rooms
  add column topic uuid not null unique default gen_random_uuid(),
  add column host_id integer,
  add column created_at timestamptz not null default clock_timestamp();
alter table imposter.players
  add column last_seen timestamptz not null default clock_timestamp(),
  add column online boolean not null default true;
update imposter.rooms r set host_id=(select min(id) from imposter.players where room=r.code);
create index room_activity on imposter.rooms(updated_at);
create index room_age on imposter.rooms(created_at);

create table public.imposter_events (
  topic uuid primary key references imposter.rooms(topic) on delete cascade,
  revision bigint not null default 1
);
alter table public.imposter_events enable row level security;
revoke all on public.imposter_events from public, anon, authenticated;
grant select on public.imposter_events to authenticated;
insert into public.imposter_events(topic) select topic from imposter.rooms;

create function imposter.is_member(channel_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select from imposter.players p join imposter.rooms r on r.code=p.room
    where r.topic=channel_id and p.account=(select auth.uid())
      and r.created_at > now()-interval '12 hours'
      and r.updated_at > now()-interval '30 minutes'
  );
$$;
create policy room_members_only on public.imposter_events for select to authenticated
  using (imposter.is_member(topic));

-- Local PostgreSQL does not have a Supabase publication.
do $$
begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.imposter_events;
  end if;
end;
$$;

create table imposter.limits (
  account uuid not null,
  bucket text not null,
  opened timestamptz not null default clock_timestamp(),
  used integer not null default 1,
  primary key(account,bucket)
);
create table imposter.removals (
  room text references imposter.rooms(code) on delete cascade,
  account uuid,
  primary key(room,account)
);
alter table imposter.limits enable row level security;
alter table imposter.removals enable row level security;
revoke all on all tables in schema imposter from public, anon, authenticated;

-- The conflict update takes a per-account lock, including for concurrent failures.
create function imposter.take_quota(who uuid, kind text, cap integer) returns boolean
language plpgsql set search_path='' as $$
declare total integer;
begin
  insert into imposter.limits as l(account,bucket) values(who,kind)
  on conflict(account,bucket) do update set
    opened=case when l.opened <= excluded.opened-interval '1 minute' then excluded.opened else l.opened end,
    used=case when l.opened <= excluded.opened-interval '1 minute' then 1 else least(l.used+1,cap+1) end
  returning used into total;
  return total<=cap;
end;
$$;

create function imposter.cleanup() returns void language plpgsql set search_path='' as $$
begin
  delete from imposter.rooms where code in (
    select code from imposter.rooms
    where updated_at <= now()-interval '30 minutes' or created_at <= now()-interval '12 hours'
    order by updated_at limit 500 for update skip locked
  );
  delete from imposter.limits where opened < now()-interval '10 minutes';
end;
$$;

-- Reconcile under the existing room lock. Keep a recovered player's seat and ballot.
create function imposter.elect_host(key_code text, current_host integer) returns integer
language sql stable set search_path='' as $$
  select id from imposter.players where room=key_code and online
  order by (id is not distinct from current_host) desc, id limit 1;
$$;

-- The caller only receives a projection of the room. Auth IDs never leave the database.
create or replace function imposter.snapshot(r imposter.rooms, me imposter.players)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'topic', r.topic, 'hostId', r.host_id, 'code', r.code, 'phase', r.phase, 'round', r.round_no, 'me', me.id,
    'category', r.category, 'minutes', r.minutes, 'imposters', r.imposters,
    'players', jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'online', p.online) order by p.id),
    'readyCount', count(*) filter (where p.ready), 'ready', me.ready,
    'voteCount', count(p.vote), 'vote', me.vote,
    'word', case when r.phase in ('secret','discussion')
      then r.pair ->> (case when me.spy then 1 else 0 end) end,
    'paused', r.held is not null,
    'milliseconds', greatest(0,ceil(extract(epoch from coalesce(r.held,r.deadline - clock_timestamp())) * 1000)),
    'result', case when r.phase = 'results' then jsonb_build_object(
      'pair', r.pair, 'spies', jsonb_agg(p.id) filter (where p.spy),
      'ballots', coalesce(jsonb_agg(jsonb_build_object('from',p.id,'to',p.vote)
          order by p.voted_at,p.id) filter (where p.vote is not null),'[]'::jsonb)
    ) end
  ) from imposter.players p where p.room = r.code;
$$;

-- One transaction per command. Serialize updates on the room before inspecting its roster.
create function imposter.apply_game(command jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  caller uuid := auth.uid();
  action text := command->>'action';
  key_code text := command->>'code';
  nickname text := btrim(command->>'name');
  candidate text;
  suffix integer := 1;
  r imposter.rooms;
  me imposter.players;
  changed boolean := false;
  new_member boolean := false;
  cutoff timestamptz;
  size integer;
  target_id integer;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if caller is null then raise exception 'Sign in to play.'; end if;
  if action = 'create' then
    loop
      select string_agg(substr(alphabet,1+floor(random()*length(alphabet))::int,1),'')
        into key_code from generate_series(1,6);
      insert into imposter.rooms(code) values (key_code) on conflict do nothing;
      exit when found;
    end loop;
  end if;

  select * into r from imposter.rooms where code=key_code for update;
  if not found then raise exception 'Room not found. Check your code.'; end if;
  if r.created_at <= clock_timestamp()-interval '12 hours'
     or r.updated_at <= clock_timestamp()-interval '30 minutes' then
    delete from imposter.rooms where code=key_code;
    return jsonb_build_object('error','Room expired. Create a new room.');
  end if;
  select count(*) into size from imposter.players where room=key_code;
  select * into me from imposter.players where room=key_code and account=caller;

  if action in ('create','join') and me.id is null then
    if exists(select from imposter.removals where room=key_code and account=caller) then
      raise exception 'You were removed from this room.';
    end if;
    new_member := true;
    if r.phase <> 'lobby' then raise exception 'Game in progress. Wait for the lobby.'; end if;
    if size >= 12 then raise exception 'Room is full (12 players).'; end if;
    if nickname is null or char_length(nickname) not between 1 and 16
       or nickname ~ '[[:cntrl:]]' or nickname !~ '[^[:space:]]' then
      raise exception 'Enter a name with 1 to 16 characters.';
    end if;
    candidate := nickname;
    while exists (select from imposter.players where room=key_code and lower(name)=lower(candidate)) loop
      suffix := suffix+1;
      candidate := left(nickname,15-length(suffix::text)) || ' ' || suffix;
    end loop;
    insert into imposter.players (room,account,name) values (key_code,caller,candidate) returning * into me;
  elsif me.id is null then
    raise exception 'You are no longer in this room.';
  end if;

  cutoff := clock_timestamp()-interval '45 seconds';
  update imposter.players set online=false where room=key_code and online and last_seen<=cutoff;
  changed := found or new_member or not me.online;
  -- Prefer a continuously connected player over a returning host.
  r.host_id := imposter.elect_host(key_code,r.host_id);
  update imposter.players set online=true,last_seen=clock_timestamp() where id=me.id;
  r.host_id := coalesce(r.host_id,me.id);

  -- The deadline runs even when every browser sleeps. The next request advances the phase.
  if r.phase='discussion' and r.deadline <= clock_timestamp() then
    r.phase := 'voting';
    r.deadline := null;
    changed := true;
  elsif action not in ('sync','join','create') then
    changed := true;
    if (command->>'round')::int is distinct from r.round_no then
      raise exception 'Round changed. Please try again.';
    end if;
    if action not in ('leave','ready','vote') and me.id is distinct from r.host_id then
      raise exception 'Only the host can do that.';
    end if;
    target_id := (command->>'target')::int;

    if action in ('leave','kick') and r.phase='lobby' then
      if action='leave' then target_id := me.id;
      elsif target_id=me.id then raise exception 'Use Leave room instead.'; end if;
      if action='kick' then
        insert into imposter.removals select room,account from imposter.players where room=key_code and id=target_id;
      end if;
      delete from imposter.players where room=key_code and id=target_id;
      if not found then raise exception 'Player already left.'; end if;
      if size=1 then
        delete from imposter.rooms where code=key_code;
        return null;
      end if;
      r.host_id := imposter.elect_host(key_code,r.host_id);
      if size <= 6 then r.imposters := 1; end if;

    elsif action='settings' and r.phase='lobby' then
      r.minutes := coalesce((command->>'minutes')::int,r.minutes);
      r.imposters := coalesce((command->>'imposters')::int,r.imposters);
      r.category := coalesce(command->>'category',r.category);
      if r.minutes not in (2,3,5) or r.imposters not in (1,2)
        or not exists (select from imposter.categories where name=r.category) then
        raise exception 'Invalid settings.';
      end if;
      if r.imposters=2 and size<6 then raise exception 'Two imposters need six players.'; end if;

    elsif (action='start' and r.phase='lobby') or (action='again' and r.phase='results') then
      if size < 3*r.imposters then raise exception 'More players needed.'; end if;
      if exists(select from imposter.players where room=key_code and not online) then
        raise exception 'Wait for offline players or remove them in the lobby.';
      end if;
      r.round_no := r.round_no+1;
      r.phase := 'secret';
      select pairs -> floor(random()*jsonb_array_length(pairs))::int
        into r.pair from imposter.categories where name=r.category;
      -- Knowing the bank order must not identify the imposter.
      if random()<0.5 then r.pair := jsonb_build_array(r.pair->1,r.pair->0); end if;
      update imposter.players set spy=false,ready=false,vote=null,voted_at=null where room=key_code;
      update imposter.players set spy=true where id in
        (select id from imposter.players where room=key_code order by random() limit r.imposters);

    elsif action in ('ready','advance') and r.phase='secret' then
      if action='ready' then update imposter.players set ready=true where id=me.id; end if;
      if action='advance' or not exists (select from imposter.players where room=key_code and not ready) then
        r.phase := 'discussion';
        r.deadline := clock_timestamp()+make_interval(mins=>r.minutes);
      end if;

    elsif action='pause' and r.phase='discussion' and r.deadline is not null then
      r.held := greatest(r.deadline-clock_timestamp(), interval '0 seconds');
      r.deadline := null;
    elsif action='resume' and r.phase='discussion' and r.held is not null then
      r.deadline := clock_timestamp()+r.held;
      r.held := null;
    elsif action='extend' and r.phase='discussion' then
      r.deadline := r.deadline+interval '1 minute';
      r.held := r.held+interval '1 minute';
    elsif action='end' and r.phase='discussion' then
      r.phase := 'voting';
      r.deadline := null;
      r.held := null;

    elsif action='vote' and r.phase='voting' then
      if me.vote is not null then raise exception 'You already voted.'; end if;
      if target_id=me.id or not exists (select from imposter.players where room=key_code and id=target_id) then
        raise exception 'Select another player in your room.';
      end if;
      update imposter.players set vote=target_id,voted_at=clock_timestamp() where id=me.id;
      if not exists (select from imposter.players where room=key_code and vote is null) then
        r.phase := 'results';
      end if;
    elsif action='close' and r.phase='voting' then
      r.phase := 'results';
    elsif action='lobby' and r.phase='results' then
      r.phase := 'lobby';
      r.pair := null;
      update imposter.players set spy=false,ready=false,vote=null,voted_at=null where room=key_code;
    else
      raise exception 'That action is unavailable in this phase.';
    end if;
  end if;

  update imposter.rooms set host_id=r.host_id,phase=r.phase, round_no=r.round_no, minutes=r.minutes,
    category=r.category, imposters=r.imposters, pair=r.pair, deadline=r.deadline,
    held=r.held, updated_at=clock_timestamp() where code=key_code;
  if changed then
    insert into public.imposter_events as e(topic) values(r.topic)
      on conflict(topic) do update set revision=e.revision+1;
  end if;
  if action='leave' then return null; end if;
  select * into me from imposter.players where id=me.id;
  return imposter.snapshot(r,me);
end;
$$;

-- Commit quota consumption even when validation rejects a command. Never expose SQL errors.
create or replace function public.imposter_game(command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  action text := command->>'action';
begin
  if caller is null then raise exception 'Sign in to play.'; end if;
  if not imposter.take_quota(caller,'all',180)
    or (action='create' and not imposter.take_quota(caller,'create',5))
    or (action='join' and not imposter.take_quota(caller,'join',20))
    or (action <> 'sync' and not imposter.take_quota(caller,'actions',60)) then
    return jsonb_build_object('error','Too many requests. Try again in a minute.');
  end if;
  if action is null or action not in ('create','join','sync','leave','kick','settings','start',
       'again','ready','advance','pause','resume','extend','end','vote','close','lobby')
    or octet_length(command::text)>1024
    or (action<>'create' and coalesce(command->>'code','') !~ '^[A-Z2-9]{6}$') then
    return jsonb_build_object('error','Invalid game request.');
  end if;
  begin
    return imposter.apply_game(command);
  exception
    when raise_exception then return jsonb_build_object('error',sqlerrm);
    when data_exception or integrity_constraint_violation then
      return jsonb_build_object('error','Invalid game request.');
  end;
end;
$$;

revoke all on all functions in schema imposter from public, anon, authenticated;
grant execute on function imposter.is_member(uuid) to authenticated;
revoke all on function public.imposter_game(jsonb) from public, anon;
grant execute on function public.imposter_game(jsonb) to authenticated;
