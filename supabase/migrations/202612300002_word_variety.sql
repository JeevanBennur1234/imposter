-- Curated related-word groups, expanded offline into eligible pairs.
-- No runtime model, API key, or third-party service is required.
-- A group shares a recognisable theme; combinations within that group are related.
with related(category,difficulty,terms) as (values
  ('Food & Drink','Easy','Orange|Apple|Pear|Peach|Plum|Guava|Papaya|Cherry|Grapes'),
  ('Food & Drink','Easy','Toast|Sandwich|Burger|Pizza|Wrap|Hot dog|Bagel|Roll|Pita'),
  ('Food & Drink','Medium','Cappuccino|Latte|Americano|Mocha|Macchiato|Espresso|Flat white|Cold brew|Frappé'),
  ('Food & Drink','Medium','Ravioli|Gnocchi|Penne|Fusilli|Linguine|Tagliatelle|Rigatoni|Farfalle|Orzo'),
  ('Food & Drink','Hard','Aioli|Rémoulade|Pesto|Tapenade|Chimichurri|Harissa|Salsa verde|Tzatziki|Hummus'),
  ('Food & Drink','Hard','Mascarpone|Ricotta|Burrata|Mozzarella|Feta|Halloumi|Provolone|Gorgonzola|Pecorino'),
  ('Animals','Easy','Rabbit|Squirrel|Hamster|Guinea pig|Mouse|Rat|Chinchilla|Gerbil|Ferret'),
  ('Animals','Easy','Chicken|Duck|Goose|Turkey|Swan|Quail|Pigeon|Dove|Peacock'),
  ('Animals','Medium','Walrus|Seal|Sea lion|Manatee|Dugong|Dolphin|Porpoise|Orca|Narwhal'),
  ('Animals','Medium','Jaguar|Leopard|Cheetah|Lynx|Bobcat|Cougar|Ocelot|Serval|Puma'),
  ('Animals','Hard','Albatross|Petrel|Gannet|Cormorant|Puffin|Tern|Skua|Gull|Frigatebird'),
  ('Animals','Hard','Axolotl|Newt|Salamander|Tree frog|Toad|Caecilian|Mudpuppy|Siren|Hellbender'),
  ('Places','Easy','Hospital|Clinic|Pharmacy|Dental office|Health center|Emergency room|Medical lab|Nursing home|Veterinary clinic'),
  ('Places','Easy','Playground|Park|Garden|Zoo|Aquarium|Theme park|Water park|Adventure park|Picnic area'),
  ('Places','Medium','Courthouse|Town hall|City hall|Police station|Fire station|Post office|Embassy|Consulate|Registry office'),
  ('Places','Medium','Guesthouse|Hostel|Motel|Resort|Inn|Homestay|Lodge|Bed and breakfast|Cabin'),
  ('Places','Hard','Citadel|Fortress|Keep|Rampart|Bastion|Watchtower|Gatehouse|Palace|Castle'),
  ('Places','Hard','Conservatory|Arboretum|Botanical garden|Glasshouse|Fernery|Orchard|Vineyard|Nursery|Herb garden'),
  ('Everyday Objects','Easy','Plate|Bowl|Cup|Mug|Spoon|Fork|Chopsticks|Glass|Saucer'),
  ('Everyday Objects','Easy','Pencil|Pen|Marker|Crayon|Eraser|Highlighter|Ruler|Sharpener|Notebook'),
  ('Everyday Objects','Medium','Strainer|Colander|Sieve|Grater|Whisk|Spatula|Ladle|Tongs|Peeler'),
  ('Everyday Objects','Medium','Torch|Headlamp|Lantern|Desk lamp|Nightlight|Candle|Light bulb|Reading light|Flashlight'),
  ('Everyday Objects','Hard','Caliper|Micrometer|Tape measure|Try square|Spirit level|Plumb bob|Angle gauge|Protractor|Depth gauge'),
  ('Everyday Objects','Hard','Allen key|Socket wrench|Spanner|Torque wrench|Ratchet|Pliers|Screwdriver|Pipe wrench|Adjustable wrench'),
  ('Movies & Fun','Easy','Cinema|Theatre|Movie night|Film premiere|Film festival|Drive-in|Matinee|Screening|Open-air cinema'),
  ('Movies & Fun','Easy','Musical chairs|Hide and seek|Tag|Charades|Simon says|Treasure hunt|Pass the parcel|Pictionary|Dumb charades'),
  ('Movies & Fun','Medium','Sitcom|Drama|Sketch show|Talk show|Game show|Reality show|Documentary|Mockumentary|Soap opera'),
  ('Movies & Fun','Medium','Storybook|Comic strip|Graphic novel|Manga|Cartoon|Animation|Stop motion|Motion comic|Illustrated novel'),
  ('Movies & Fun','Hard','Storyboard|Shot list|Screenplay|Shooting script|Treatment|Script outline|Scene breakdown|Call sheet|Continuity notes'),
  ('Movies & Fun','Hard','Crossfade|Match cut|Montage|Jump cut|Dissolve|Wipe transition|Cutaway|Flashback|Parallel editing'),
  ('Indian Culture & Festivals','Easy','Diwali|Holi|Dussehra|Navratri|Onam|Pongal|Baisakhi|Ganesh Chaturthi|Makar Sankranti'),
  ('Indian Culture & Festivals','Easy','Rangoli|Diya|Garland|Torana|Kalash|Festival lights|Flower petals|Incense|Decorative lantern'),
  ('Indian Culture & Festivals','Medium','Dandiya|Garba|Bhangra|Giddha|Lavani|Kathak|Bharatanatyam|Kuchipudi|Mohiniyattam'),
  ('Indian Culture & Festivals','Medium','Sari|Lehenga|Kurta|Sherwani|Dhoti|Salwar kameez|Dupatta|Nehru jacket|Bandhgala'),
  ('Indian Culture & Festivals','Hard','Kalamkari|Madhubani|Warli|Gond art|Pattachitra|Phad painting|Pichwai|Tanjore painting|Cheriyal scroll'),
  ('Indian Culture & Festivals','Hard','Bihu|Lohri|Ugadi|Gudi Padwa|Vishu|Puthandu|Pohela Boishakh|Nuakhai|Bohag Bihu'),
  ('Indian Food','Easy','Idli|Dosa|Uttapam|Vada|Poha|Upma|Puttu|Appam|Pesarattu'),
  ('Indian Food','Easy','Jalebi|Gulab jamun|Rasgulla|Laddu|Barfi|Kaju katli|Mysore pak|Peda|Halwa'),
  ('Indian Food','Medium','Kadhi|Sambar|Rasam|Dal tadka|Dal fry|Dal makhani|Kootu|Mor kuzhambu|Amti'),
  ('Indian Food','Medium','Bhatura|Kulcha|Paratha|Puri|Naan|Roti|Roomali roti|Missi roti|Tandoori roti'),
  ('Indian Food','Hard','Patrode|Patholi|Panki|Dhokla|Khandvi|Muthiya|Handvo|Kozhukattai|Idiyappam'),
  ('Indian Food','Hard','Neer dosa|Rava dosa|Set dosa|Benne dosa|Adai|Akki rotti|Ragi rotti|Thalipeeth|Amboli'),
  ('College Life','Easy','Lecture|Tutorial|Seminar|Workshop|Lab session|Class test|Guest lecture|Practical|Revision class'),
  ('College Life','Easy','Classroom|Library|Canteen|Hostel|Auditorium|Computer lab|Sports ground|Study room|Lecture hall'),
  ('College Life','Medium','Internship|Apprenticeship|Campus placement|Career fair|Job shadowing|Industrial visit|Training program|Research fellowship|Mentorship'),
  ('College Life','Medium','Assignment|Case study|Lab report|Project proposal|Research poster|Presentation|Term paper|Coursework|Portfolio'),
  ('College Life','Hard','Credit transfer|Grade appeal|Transcript request|Course withdrawal|Add-drop period|Elective registration|Prerequisite waiver|Audit course|Academic probation'),
  ('College Life','Hard','Peer review|Thesis defense|Viva voce|Capstone assessment|Oral examination|Research colloquium|Poster session|Dissertation proposal|External evaluation'),
  ('Technology','Easy','Laptop|Desktop|Tablet|Smartphone|Smartwatch|E-reader|Chromebook|Mini PC|Game console'),
  ('Technology','Easy','Router|Switch|Access point|Repeater|Modem|Gateway|Hub|Bridge|Range extender'),
  ('Technology','Medium','JSON|XML|YAML|TOML|CSV|Protocol buffers|MessagePack|CBOR|INI'),
  ('Technology','Medium','Compiler|Interpreter|Assembler|Transpiler|Linker|Debugger|Profiler|Code formatter|Linter'),
  ('Technology','Hard','Mutex|Semaphore|Spinlock|Read-write lock|Monitor lock|Condition variable|Barrier|Latch|Atomic operation'),
  ('Technology','Hard','BGP|OSPF|IS-IS|RIP|EIGRP|Route reflector|Routing policy|Route redistribution|Static route'),
  ('Sports','Easy','Cricket|Baseball|Softball|Rounders|Stickball|Wiffle ball|Kickball|Tennis ball cricket|Indoor cricket'),
  ('Sports','Easy','Football|Basketball|Volleyball|Handball|Netball|Futsal|Dodgeball|Rugby|Sepak takraw'),
  ('Sports','Medium','Marathon|Half marathon|Sprint|Relay race|Cross-country|Obstacle race|Hurdles|Race walking|Trail running'),
  ('Sports','Medium','Badminton|Tennis|Squash|Table tennis|Pickleball|Padel|Racquetball|Platform tennis|Beach tennis'),
  ('Sports','Hard','Slalom|Giant slalom|Super-G|Downhill skiing|Ski cross|Moguls|Aerial skiing|Freestyle skiing|Nordic combined'),
  ('Sports','Hard','Offside|Free kick|Penalty kick|Corner kick|Goal kick|Throw-in|Drop ball|Kickoff|Advantage rule'),
  ('Nature & Weather','Easy','Drizzle|Rain|Shower|Downpour|Thunderstorm|Hailstorm|Snowfall|Sleet|Freezing rain'),
  ('Nature & Weather','Easy','Sunrise|Sunset|Morning mist|Rainbow|Moonlight|Starlight|Twilight|Dawn|Dusk'),
  ('Nature & Weather','Medium','Meadow|Prairie|Savanna|Steppe|Grassland|Heathland|Moorland|Tundra|Pasture'),
  ('Nature & Weather','Medium','Lake|Pond|Reservoir|Lagoon|Estuary|Wetland|Marsh|Swamp|Oxbow lake'),
  ('Nature & Weather','Hard','Cumulus|Stratus|Cirrus|Altocumulus|Altostratus|Cirrostratus|Cirrocumulus|Nimbostratus|Cumulonimbus'),
  ('Nature & Weather','Hard','El Niño|La Niña|Monsoon|Trade winds|Jet stream|Sea breeze|Land breeze|Polar vortex|Weather front'),
  ('Travel & Transport','Easy','Coach bus|City bus|Minibus|Shuttle bus|School bus|Double-decker bus|Tour bus|Airport bus|Tram'),
  ('Travel & Transport','Easy','Backpack|Suitcase|Duffel bag|Carry-on|Trolley bag|Travel pouch|Daypack|Travel trunk|Cabin bag'),
  ('Travel & Transport','Medium','Metro|Monorail|Light rail|Commuter train|Intercity train|High-speed rail|Sleeper train|Funicular|Cable car'),
  ('Travel & Transport','Medium','Boarding pass|Rail ticket|Bus ticket|Ferry ticket|Travel visa|Passport|Travel itinerary|Reservation slip|Luggage tag'),
  ('Travel & Transport','Hard','Catamaran|Trimaran|Sloop|Schooner|Ketch|Yawl|Ferry|Clipper|Cutter'),
  ('Travel & Transport','Hard','Roundabout|Interchange|Flyover|Underpass|Overpass|Slip road|Service road|Bypass|Viaduct'),
  ('Science & Space','Easy','Mercury|Venus|Earth|Mars|Jupiter|Saturn|Uranus|Neptune|Pluto'),
  ('Science & Space','Easy','Beaker|Flask|Test tube|Measuring cylinder|Dropper|Pipette|Funnel|Petri dish|Watch glass'),
  ('Science & Space','Medium','Proton|Neutron|Electron|Positron|Neutrino|Photon|Muon|Tau particle|Quark'),
  ('Science & Space','Medium','Asteroid|Comet|Meteoroid|Meteor|Meteorite|Dwarf planet|Natural satellite|Exoplanet|Minor planet'),
  ('Science & Space','Hard','Mitosis|Meiosis|Binary fission|Budding|Sporulation|Cytokinesis|DNA replication|Cell differentiation|Cell division'),
  ('Science & Space','Hard','White dwarf|Neutron star|Pulsar|Magnetar|Red giant|Red supergiant|Brown dwarf|Protostar|Wolf-Rayet star'),
  ('Arts & Music','Easy','Guitar|Ukulele|Mandolin|Banjo|Lute|Sitar|Veena|Bass guitar|Acoustic guitar'),
  ('Arts & Music','Easy','Sketch|Painting|Drawing|Doodle|Illustration|Collage|Watercolor|Portrait|Landscape painting'),
  ('Arts & Music','Medium','Violin|Viola|Cello|Double bass|Erhu|Sarangi|Fiddle|Rebab|Kamancheh'),
  ('Arts & Music','Medium','Acrylic paint|Oil paint|Gouache|Tempera|Watercolor paint|Pastel|Charcoal|Ink wash|Colored pencil'),
  ('Arts & Music','Hard','Sonata|Concerto|Symphony|Suite|Overture|Rhapsody|Fugue|Etude|Prelude'),
  ('Arts & Music','Hard','Sfumato|Chiaroscuro|Impasto|Glazing|Scumbling|Grisaille|Stippling|Hatching|Crosshatching'),
  ('International Topics','Easy','Canada|United States|Mexico|Brazil|Argentina|Chile|Peru|Colombia|Uruguay'),
  ('International Topics','Easy','France|Italy|Spain|Portugal|Germany|Belgium|Netherlands|Austria|Switzerland'),
  ('International Topics','Medium','Euro|Yen|Pound sterling|Swiss franc|Canadian dollar|Australian dollar|Singapore dollar|Dirham|Won'),
  ('International Topics','Medium','United Nations|World Bank|International Monetary Fund|WHO|UNESCO|UNICEF|World Trade Organization|International Labour Organization|Red Cross'),
  ('International Topics','Hard','Parliamentary republic|Presidential republic|Constitutional monarchy|Federal republic|Unitary state|Confederation|Semi-presidential system|Direct democracy|Representative democracy'),
  ('International Topics','Hard','Trade embargo|Economic sanction|Tariff|Import quota|Customs union|Free trade agreement|Currency union|Common market|Export restriction'),
  ('Work & Professions','Easy','Doctor|Nurse|Dentist|Pharmacist|Physiotherapist|Paramedic|Optometrist|Veterinarian|Surgeon'),
  ('Work & Professions','Easy','Carpenter|Plumber|Electrician|Painter|Mason|Welder|Mechanic|Tiler|Cabinetmaker'),
  ('Work & Professions','Medium','Network engineer|Systems administrator|Cloud engineer|DevOps engineer|Security analyst|Database administrator|Site reliability engineer|Software engineer|IT support specialist'),
  ('Work & Professions','Medium','Reporter|Editor|Copywriter|Journalist|Proofreader|Columnist|News anchor|Content writer|Correspondent'),
  ('Work & Professions','Hard','Actuary|Risk analyst|Underwriter|Claims assessor|Insurance broker|Loss adjuster|Compliance officer|Credit analyst|Auditor'),
  ('Work & Professions','Hard','Cartographer|Surveyor|Geospatial analyst|Urban planner|Geologist|Hydrologist|Meteorologist|Oceanographer|Remote sensing analyst'),
  ('Money & Business','Easy','Cash|Debit card|Credit card|Cheque|Gift card|Mobile wallet|Bank transfer|UPI payment|Prepaid card'),
  ('Money & Business','Easy','Salary|Wage|Bonus|Commission|Allowance|Stipend|Overtime pay|Incentive|Tips'),
  ('Money & Business','Medium','Invoice|Receipt|Purchase order|Delivery note|Credit note|Debit note|Quotation|Pro forma invoice|Packing slip'),
  ('Money & Business','Medium','Saving account|Current account|Fixed deposit|Recurring deposit|Term deposit|Money market account|Joint account|Payroll account|Business account'),
  ('Money & Business','Hard','Gross margin|Net margin|Operating margin|Contribution margin|Markup|Break-even point|Return on assets|Return on equity|Operating profit'),
  ('Money & Business','Hard','Equity share|Corporate bond|Treasury bill|Government bond|Exchange-traded fund|Mutual fund|Index fund|Preferred share|Commercial paper')
)
insert into imposter.word_pairs(category,difficulty,word_a,word_b)
select g.category,g.difficulty,a.word,b.word
from related g
cross join lateral unnest(string_to_array(g.terms,'|')) with ordinality as a(word,pos)
cross join lateral unnest(string_to_array(g.terms,'|')) with ordinality as b(word,pos)
where a.pos < b.pos and lower(trim(a.word)) <> lower(trim(b.word))
on conflict do nothing;

-- Keep the most recent 500 individual normalized words per room creator's
-- authenticated account, across rooms, categories, difficulties, and host handoffs.
-- A deal is permitted only when BOTH words are absent from that rolling window.
-- Existing rooms inherit their current host (or oldest member) at migration time.
alter table imposter.rooms add column history_owner uuid;
update imposter.rooms r set history_owner=(
  select p.account from imposter.players p where p.room=r.code
  order by (p.id is not distinct from r.host_id) desc,p.id limit 1
);

create table imposter.word_history_owners (
  account uuid primary key,
  deal_no bigint not null default 0,
  updated_at timestamptz not null default clock_timestamp()
);
create table imposter.recent_words (
  account uuid not null references imposter.word_history_owners(account) on delete cascade,
  word_key text not null check (word_key=lower(btrim(word_key)) and word_key <> ''),
  deal_no bigint not null,
  primary key(account,word_key)
);
create index recent_words_deal on imposter.recent_words(account,deal_no);
create index word_history_activity on imposter.word_history_owners(updated_at);
alter table imposter.word_history_owners enable row level security;
alter table imposter.recent_words enable row level security;
revoke all on imposter.word_history_owners,imposter.recent_words from public,anon,authenticated;

create function imposter.pick_fresh_pair(scope_account uuid,category_filter text,difficulty_filter text)
returns imposter.word_pairs language plpgsql set search_path='' as $$
declare
  chosen imposter.word_pairs%rowtype;
  next_deal bigint;
begin
  if scope_account is null then raise exception 'Missing word history identity.'; end if;

  -- Serialize simultaneous deals by the same creator, even in separate rooms.
  -- The RPC already holds the room lock; this account row is always locked second.
  insert into imposter.word_history_owners(account) values(scope_account)
  on conflict do nothing;
  update imposter.word_history_owners
  set deal_no=deal_no+1,updated_at=clock_timestamp()
  where account=scope_account returning deal_no into next_deal;

  select wp.* into chosen from imposter.word_pairs wp
  where (category_filter='Mixed' or wp.category=category_filter)
    and wp.difficulty=difficulty_filter
    and not exists (
      select 1 from imposter.recent_words w
      where w.account=scope_account and w.word_key=lower(btrim(wp.word_a))
    )
    and not exists (
      select 1 from imposter.recent_words w
      where w.account=scope_account and w.word_key=lower(btrim(wp.word_b))
    )
  order by random() limit 1;

  -- Never silently repeat words or ignore the chosen settings.
  if not found then
    raise exception 'No fresh word pairs remain for these settings. Return to the lobby and choose Mixed or another difficulty.';
  end if;

  insert into imposter.recent_words(account,word_key,deal_no) values
    (scope_account,lower(btrim(chosen.word_a)),next_deal),
    (scope_account,lower(btrim(chosen.word_b)),next_deal);
  -- Exclude the previous 250 complete deals BEFORE trimming. Thus a word
  -- is eligible again only after 500 intervening individual word assignments.
  delete from imposter.recent_words
  where account=scope_account and deal_no<=next_deal-250;
  return chosen;
end;
$$;
revoke all on function imposter.pick_fresh_pair(uuid,text,text) from public,anon,authenticated;

-- Cap retained history at 500 entries per creator and expire inactive histories
-- alongside the existing scheduled room and rate-limit maintenance.
create or replace function imposter.cleanup() returns void language plpgsql set search_path='' as $$
begin
  delete from imposter.rooms where code in (
    select code from imposter.rooms
    where updated_at <= now()-interval '30 minutes' or created_at <= now()-interval '12 hours'
    order by updated_at limit 500 for update skip locked
  );
  delete from imposter.limits where opened < now()-interval '10 minutes';
  delete from imposter.word_history_owners where account in (
    select account from imposter.word_history_owners
    where updated_at <= now()-interval '30 days'
    order by updated_at limit 500 for update skip locked
  );
end;
$$;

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
      insert into imposter.rooms(code,history_owner) values (key_code,caller) on conflict do nothing;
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

  -- A room keeps its original owner's history even when its host changes.
  r.history_owner := coalesce(r.history_owner,me.account);

  cutoff := clock_timestamp()-interval '45 seconds';
  update imposter.players set online=false where room=key_code and online and last_seen<=cutoff;
  changed := found or new_member or not me.online;
  r.host_id := imposter.elect_host(key_code,r.host_id);
  update imposter.players set online=true,last_seen=clock_timestamp() where id=me.id;
  r.host_id := coalesce(r.host_id,me.id);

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
      r.round_no := r.round_no+1;
      r.phase := 'secret';
      selected := imposter.pick_fresh_pair(r.history_owner,r.category,r.difficulty);
      r.pair := jsonb_build_array(selected.word_a,selected.word_b);
      if random()<0.5 then r.pair := jsonb_build_array(r.pair->1,r.pair->0); end if;
      insert into imposter.room_pair_history(room,pair_id) values(key_code,selected.id) on conflict do nothing;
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
    difficulty=r.difficulty,category=r.category,imposters=r.imposters,pair=r.pair,deadline=r.deadline,
    held=r.held,history_owner=r.history_owner,updated_at=clock_timestamp() where code=key_code;
  if changed then
    insert into public.imposter_events as e(topic) values(r.topic)
      on conflict(topic) do update set revision=e.revision+1;
  end if;
  if action='leave' then return null; end if;
  select * into me from imposter.players where id=me.id;
  return imposter.snapshot(r,me);
end;
$$;

revoke all on function imposter.apply_game(jsonb) from public,anon,authenticated;
