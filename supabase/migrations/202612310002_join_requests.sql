create table imposter.join_requests (
  id integer generated always as identity primary key,
  room text not null references imposter.rooms(code) on delete cascade,
  account uuid not null,
  name text not null check (char_length(name) between 1 and 16),
  status text not null default 'pending' check (status in ('pending','denied')),
  requested_at timestamptz not null default clock_timestamp(),
  last_seen timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  unique (room,account)
);
create index join_requests_room_status on imposter.join_requests(room,status,requested_at,id);
alter table imposter.join_requests enable row level security;
revoke all on imposter.join_requests from public, anon, authenticated;

create or replace function imposter.snapshot(r imposter.rooms, me imposter.players)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'topic', r.topic, 'hostId', r.host_id, 'code', r.code, 'phase', r.phase, 'round', r.round_no, 'me', me.id,
    'category', r.category, 'difficulty', r.difficulty, 'minutes', r.minutes, 'imposters', r.imposters,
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
    ) end,
    'joinRequests', case when me.id = r.host_id and r.phase = 'lobby' then
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', q.id,
            'name', q.name,
            'previouslyRemoved', exists(
              select from imposter.removals rm
              where rm.room = r.code and rm.account = q.account
            )
          ) order by q.requested_at, q.id
        )
        from imposter.join_requests q
        where q.room = r.code and q.status = 'pending'
      ), '[]'::jsonb)
    else '[]'::jsonb end
  ) from imposter.players p where p.room = r.code;
$$;

-- Everyone joining a room (including previously removed players) must request
-- approval from the current host every time.
create or replace function imposter.apply_game(command jsonb) returns jsonb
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
  req imposter.join_requests%rowtype;
  selected imposter.word_pairs%rowtype;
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

  if action = 'create' and me.id is null then
    new_member := true;
    if r.phase <> 'lobby' then raise exception 'Game in progress. Wait for the lobby.'; end if;
    if size >= 12 then raise exception 'Room is full (12 players).'; end if;
    if nickname is null or char_length(nickname) not between 1 and 16
       or nickname ~ '[[:cntrl:]]' or nickname !~ '[^[:space:]]' then
      raise exception 'Enter a name with 1 to 16 characters.';
    end if;
    insert into imposter.players (room,account,name) values (key_code,caller,nickname) returning * into me;
  elsif action = 'join' and me.id is null then
    if r.phase <> 'lobby' then raise exception 'Game in progress. Wait for the lobby.'; end if;
    if size >= 12 then raise exception 'Room is full (12 players).'; end if;
    if nickname is null or char_length(nickname) not between 1 and 16
       or nickname ~ '[[:cntrl:]]' or nickname !~ '[^[:space:]]' then
      raise exception 'Enter a name with 1 to 16 characters.';
    end if;
    insert into imposter.join_requests(room,account,name,status,requested_at,last_seen,decided_at)
    values (key_code,caller,nickname,'pending',clock_timestamp(),clock_timestamp(),null)
    on conflict (room,account) do update set
      name = excluded.name,
      status = 'pending',
      requested_at = clock_timestamp(),
      last_seen = clock_timestamp(),
      decided_at = null
    returning * into req;
    update imposter.rooms set updated_at = clock_timestamp() where code = key_code;
    insert into public.imposter_events as e(topic) values(r.topic)
      on conflict(topic) do update set revision=e.revision+1;
    return jsonb_build_object('status','pending','code',r.code,'name',req.name);
  elsif action = 'join_status' and me.id is null then
    select * into req from imposter.join_requests where room=key_code and account=caller;
    if not found then
      if r.phase <> 'lobby' then raise exception 'Game in progress. Wait for the lobby.'; end if;
      raise exception 'Join request expired. Try again.';
    end if;
    if req.status = 'denied' then
      return jsonb_build_object('status','denied','code',r.code,'name',req.name);
    end if;
    if r.phase <> 'lobby' then
      delete from imposter.join_requests where id=req.id;
      raise exception 'Game in progress. Wait for the lobby.';
    end if;
    update imposter.join_requests set last_seen=clock_timestamp() where id=req.id;
    return jsonb_build_object('status','pending','code',r.code,'name',req.name);
  elsif action = 'cancel_join' and me.id is null then
    delete from imposter.join_requests where room=key_code and account=caller and status='pending';
    if found then
      insert into public.imposter_events as e(topic) values(r.topic)
        on conflict(topic) do update set revision=e.revision+1;
    end if;
    return null;
  elsif me.id is null then
    raise exception 'You are no longer in this room.';
  end if;

  if action = 'cancel_join' then
    delete from imposter.join_requests where room=key_code and account=caller;
  end if;

  delete from imposter.join_requests
    where room=key_code and status='pending'
      and last_seen <= clock_timestamp()-interval '2 minutes';
  changed := found;

  cutoff := clock_timestamp()-interval '45 seconds';
  update imposter.players set online=false where room=key_code and online and last_seen<=cutoff;
  changed := changed or found or new_member or not me.online;
  r.host_id := imposter.elect_host(key_code,r.host_id);
  update imposter.players set online=true,last_seen=clock_timestamp() where id=me.id;
  r.host_id := coalesce(r.host_id,me.id);

  if r.phase='discussion' and r.deadline <= clock_timestamp() then
    r.phase := 'voting';
    r.deadline := null;
    changed := true;
  elsif action not in ('sync','join','join_status','cancel_join','create') then
    changed := true;
    if (command->>'round')::int is distinct from r.round_no then
      raise exception 'Round changed. Please try again.';
    end if;
    if action not in ('leave','ready','vote') and me.id is distinct from r.host_id then
      raise exception 'Only the host can do that.';
    end if;
    target_id := (command->>'target')::int;

    if action = 'approve' and r.phase = 'lobby' then
      if size >= 12 then raise exception 'Room is full (12 players).'; end if;
      select * into req from imposter.join_requests
        where room=key_code and id=target_id and status='pending';
      if not found then raise exception 'Join request is no longer pending.'; end if;
      candidate := req.name;
      while exists (select from imposter.players where room=key_code and lower(name)=lower(candidate)) loop
        suffix := suffix+1;
        candidate := left(req.name,15-length(suffix::text)) || ' ' || suffix;
      end loop;
      insert into imposter.players (room,account,name) values (key_code,req.account,candidate);
      delete from imposter.removals where room=key_code and account=req.account;
      delete from imposter.join_requests where id=req.id;

    elsif action = 'deny' and r.phase = 'lobby' then
      update imposter.join_requests
        set status='denied', decided_at=clock_timestamp()
        where room=key_code and id=target_id and status='pending';
      if not found then raise exception 'Join request is no longer pending.'; end if;

    elsif action in ('leave','kick') and r.phase='lobby' then
      if action='leave' then target_id := me.id;
      elsif target_id=me.id then raise exception 'Use Leave room instead.'; end if;
      if action='kick' then
        insert into imposter.removals select room,account from imposter.players where room=key_code and id=target_id
          on conflict do nothing;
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
      r.difficulty := coalesce(command->>'difficulty',r.difficulty);
      if r.minutes not in (2,3,5) or r.imposters not in (1,2)
        or r.difficulty not in ('Easy','Medium','Hard')
        or not exists (select from imposter.categories where name=r.category) then
        raise exception 'Invalid settings.';
      end if;
      if r.imposters=2 and size<6 then raise exception 'Two imposters need six players.'; end if;

    elsif (action='start' and r.phase='lobby') or (action='again' and r.phase='results') then
      if size < 3*r.imposters then raise exception 'More players needed.'; end if;
      if exists(select from imposter.players where room=key_code and not online) then
        raise exception 'Wait for offline players or remove them in the lobby.';
      end if;
      delete from imposter.join_requests where room=key_code and status='pending';
      r.round_no := r.round_no+1;
      r.phase := 'secret';
      select wp.* into selected
      from imposter.word_pairs wp
      where (r.category='Mixed' or wp.category=r.category)
        and wp.difficulty=r.difficulty
        and not exists (
          select from imposter.room_pair_history h
          where h.room=key_code and h.pair_id=wp.id
        )
      order by random() limit 1;
      if not found then
        delete from imposter.room_pair_history where room=key_code;
        select wp.* into selected
        from imposter.word_pairs wp
        where (r.category='Mixed' or wp.category=r.category)
          and wp.difficulty=r.difficulty
        order by random() limit 1;
      end if;
      if not found then raise exception 'No word pairs are available for these settings.'; end if;
      r.pair := jsonb_build_array(selected.word_a,selected.word_b);
      if random()<0.5 then r.pair := jsonb_build_array(r.pair->1,r.pair->0); end if;
      insert into imposter.room_pair_history(room,pair_id) values(key_code,selected.id);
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

  update imposter.rooms set host_id=r.host_id,phase=r.phase,round_no=r.round_no,minutes=r.minutes,
    category=r.category,difficulty=r.difficulty,imposters=r.imposters,pair=r.pair,deadline=r.deadline,
    held=r.held,updated_at=clock_timestamp() where code=key_code;
  if changed then
    insert into public.imposter_events as e(topic) values(r.topic)
      on conflict(topic) do update set revision=e.revision+1;
  end if;
  if action='leave' then return null; end if;
  select * into me from imposter.players where id=me.id;
  return imposter.snapshot(r,me);
end;
$$;

revoke all on function imposter.snapshot(imposter.rooms,imposter.players) from public, anon, authenticated;
revoke all on function imposter.apply_game(jsonb) from public, anon, authenticated;
grant execute on function imposter.is_member(uuid) to authenticated;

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
    or (action not in ('sync','join_status') and not imposter.take_quota(caller,'actions',60)) then
    return jsonb_build_object('error','Too many requests. Try again in a minute.');
  end if;
  if action is null or action not in ('create','join','join_status','cancel_join','sync',
       'approve','deny','leave','kick','settings','start',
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

revoke all on function public.imposter_game(jsonb) from public, anon;
grant execute on function public.imposter_game(jsonb) to authenticated;
