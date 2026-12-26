create table imposter.rooms (
  code text primary key,
  phase text not null default 'lobby' check (phase in ('lobby','secret','discussion','voting','results')),
  round_no integer not null default 0,
  category text not null default 'Mixed' references imposter.categories,
  minutes integer not null default 3 check (minutes in (2,3,5)),
  imposters integer not null default 1 check (imposters in (1,2)),
  pair jsonb,
  deadline timestamptz,
  held interval,
  updated_at timestamptz not null default now()
);
create table imposter.players (
  id integer generated always as identity primary key,
  room text not null references imposter.rooms on delete cascade,
  account uuid not null,
  name text not null check (char_length(name) between 1 and 16),
  spy boolean not null default false,
  ready boolean not null default false,
  vote integer,
  voted_at timestamptz,
  unique (room,account)
);
create unique index player_names on imposter.players (room,lower(name));
alter table imposter.categories enable row level security;
alter table imposter.rooms enable row level security;
alter table imposter.players enable row level security;
revoke all on all tables in schema imposter from public, anon, authenticated;

-- The caller only receives a projection of the room. Auth IDs never leave the database.
create function imposter.snapshot(r imposter.rooms, me imposter.players)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'code', r.code, 'phase', r.phase, 'round', r.round_no, 'me', me.id,
    'category', r.category, 'minutes', r.minutes, 'imposters', r.imposters,
    'players', jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.id),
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
create function public.imposter_game(command jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  action text := command->>'action';
  key_code text := command->>'code';
  nickname text := btrim(command->>'name');
  candidate text;
  suffix integer := 1;
  r imposter.rooms;
  me imposter.players;
  host_id integer;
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
  select min(id), count(*) into host_id, size from imposter.players where room=key_code;
  select * into me from imposter.players where room=key_code and account=caller;

  if action in ('create','join') and me.id is null then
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

  -- The deadline runs even when every browser sleeps. The next request advances the phase.
  if r.phase='discussion' and r.deadline <= clock_timestamp() then
    r.phase := 'voting';
    r.deadline := null;
  elsif action in ('sync','join') then
    return imposter.snapshot(r,me);
  elsif action = 'create' then
    return imposter.snapshot(r,me);
  else
    if (command->>'round')::int is distinct from r.round_no then
      raise exception 'Round changed. Please try again.';
    end if;
    if action not in ('leave','ready','vote') and me.id <> host_id then
      raise exception 'Only the host can do that.';
    end if;
    target_id := (command->>'target')::int;

    if action in ('leave','kick') and r.phase='lobby' then
      if action='leave' then target_id := me.id;
      elsif target_id=me.id then raise exception 'Use Leave room instead.'; end if;
      delete from imposter.players where room=key_code and id=target_id;
      if not found then raise exception 'Player already left.'; end if;
      if size=1 then
        delete from imposter.rooms where code=key_code;
        return null;
      end if;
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
      r.round_no := r.round_no+1;
      r.phase := 'secret';
      select pairs -> floor(random()*jsonb_array_length(pairs))::int
        into r.pair from imposter.categories where name=r.category;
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

  update imposter.rooms set phase=r.phase, round_no=r.round_no, minutes=r.minutes,
    category=r.category, imposters=r.imposters, pair=r.pair, deadline=r.deadline,
    held=r.held, updated_at=clock_timestamp() where code=key_code;
  if action='leave' then return null; end if;
  select * into me from imposter.players where id=me.id;
  return imposter.snapshot(r,me);
end;
$$;
revoke all on function public.imposter_game(jsonb) from public, anon;
grant execute on function public.imposter_game(jsonb) to authenticated;
