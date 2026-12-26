-- Keep the original category table and every original pair; the normalized
-- bank provides category, difficulty, and room-level deal history.
create table imposter.word_pairs (
  id bigint generated always as identity primary key,
  category text not null references imposter.categories(name),
  difficulty text not null check (difficulty in ('Easy','Medium','Hard')),
  word_a text not null check (btrim(word_a) <> ''),
  word_b text not null check (btrim(word_b) <> ''),
  check (lower(btrim(word_a)) <> lower(btrim(word_b)))
);
create unique index word_pairs_unordered_unique
  on imposter.word_pairs (
    least(lower(btrim(word_a)),lower(btrim(word_b))),
    greatest(lower(btrim(word_a)),lower(btrim(word_b)))
  );
create index word_pairs_filter on imposter.word_pairs(category,difficulty);
alter table imposter.word_pairs enable row level security;
revoke all on imposter.word_pairs from public, anon, authenticated;

insert into imposter.categories(name,pairs) values
  ('Indian Culture & Festivals','[]'::jsonb),
  ('Indian Food','[]'::jsonb),
  ('College Life','[]'::jsonb),
  ('Technology','[]'::jsonb),
  ('Sports','[]'::jsonb),
  ('Nature & Weather','[]'::jsonb),
  ('Travel & Transport','[]'::jsonb),
  ('Science & Space','[]'::jsonb),
  ('Arts & Music','[]'::jsonb),
  ('International Topics','[]'::jsonb),
  ('Work & Professions','[]'::jsonb),
  ('Money & Business','[]'::jsonb)
on conflict(name) do nothing;

-- Import every previous category entry, including the Mixed-only entries.
-- Repeated pairs from the old arrays are intentionally stored only once.
insert into imposter.word_pairs(category,difficulty,word_a,word_b)
select case
    when c.name <> 'Mixed' then c.name
    when lower(x.pair->>0) in ('coffee','tea','pizza') then 'Food & Drink'
    when lower(x.pair->>0) in ('dog') then 'Animals'
    when lower(x.pair->>0) in ('beach') then 'Places'
    when lower(x.pair->>0) in ('guitar') then 'Arts & Music'
    when lower(x.pair->>0) in ('winter','rain') then 'Nature & Weather'
    when lower(x.pair->>0) in ('phone') then 'Technology'
    when lower(x.pair->>0) in ('school') then 'College Life'
    when lower(x.pair->>0) in ('book') then 'Movies & Fun'
    else 'Everyday Objects'
  end,
  'Easy', x.pair->>0, x.pair->>1
from imposter.categories c
cross join lateral jsonb_array_elements(c.pairs) as x(pair)
on conflict do nothing;

with curated(category,difficulty,pairs) as (values
('Indian Culture & Festivals','Easy','Diwali~Holi;Onam~Pongal;Raksha Bandhan~Bhai Dooj;Eid al-Fitr~Eid al-Adha;Navratri~Durga Puja;Ganesh Chaturthi~Krishna Janmashtami;Independence Day~Republic Day;wedding~sangeet;rangoli~kolam;diya~lantern;sari~lehenga;mehndi~henna;dandiya~garba;kite festival~harvest festival'),
('Indian Culture & Festivals','Medium','puja~aarti;prasad~bhog;iftar~sehri;diyas~fairy lights;procession~parade;temple fair~village fair;fasting~charity;bonfire~folk dance;folk song~group dance;flower carpet~decorated doorway;family gathering~community feast;flag hoisting~marching band;fireworks~sparklers;festival market~craft bazaar'),
('Indian Culture & Festivals','Hard','Gudi Padwa~Ugadi;Baisakhi~Bihu;Vishu~Puthandu;Lohri~Makar Sankranti;Chhath Puja~Kartik Purnima;Hornbill Festival~Surajkund Mela;Rath Yatra~Ganesh procession;Onam boat race~dahi handi;Eid prayer~Christmas service;Ramadan~Lent;Navratri fast~Ekadashi fast;garba circle~dandiya sticks;rangoli pattern~pookalam pattern;turban tying~sari draping'),
('Indian Food','Easy','samosa~pakora;roti~naan;gulab jamun~jalebi;lassi~chaas;poha~upma;chole~rajma;paneer tikka~tandoori chicken;masala dosa~uttapam;vada pav~pav bhaji;paratha~puri;rasam~sambar;lemon rice~curd rice;modak~karanji;dahi vada~papdi chaat'),
('Indian Food','Medium','makki roti~sarson saag;appam~puttu;dhokla~khandvi;thepla~khakhra;misal pav~usal pav;fish curry~prawn curry;kokum sherbet~nimbu pani;malpua~rabri;kulfi~falooda;idiyappam~pathiri;baati~litti;shrikhand~basundi;payasam~kheer;thalipeeth~sabudana khichdi'),
('Indian Food','Hard','bisi bele bath~vangi bath;avial~olan;dal baati churma~gatte ki sabzi;appam stew~puttu kadala;neer dosa~ragi rotti;Hyderabadi haleem~Lucknow nihari;dhansak~patra ni machhi;Goan xacuti~Malvani curry;Kashmiri dum aloo~haak saag;mishti doi~sandesh;undhiyu~handvo;pitha~thekua;chettinad chicken~Andhra chicken curry;filter coffee~Kashmiri kahwa'),
('College Life','Easy','lecture~tutorial;classroom~lecture hall;notebook~textbook;exam~quiz;student ID~library card;hostel~dorm room;canteen~cafeteria;professor~lecturer;assignment~project;semester~term;graduation~convocation;lab coat~safety goggles;study group~project team;campus map~class timetable'),
('College Life','Medium','office hours~tutoring session;midterm~final exam;course credit~grade point;club fair~career fair;lab report~research poster;roommate~classmate;scholarship~student loan;internship~campus job;lecture notes~flash cards;academic adviser~career counselor;dining hall~food court;campus shuttle~bike rack;registration~orientation;deadline~extension'),
('College Life','Hard','thesis defense~capstone presentation;major~minor;elective~core course;study abroad~exchange semester;resident adviser~student mentor;waitlist~course add-drop;office hour~peer review;research assistant~teaching assistant;lab partner~project partner;campus newspaper~literary magazine;commencement~alumni reunion;transcript~diploma;plagiarism~citation;internship fair~graduate school fair'),
('Technology','Easy','keyboard~mouse;smartphone~tablet;website~mobile app;headphones~speakers;charger~power bank;camera~webcam;printer~scanner;password~PIN;email~text message;screen~touchpad;Wi-Fi~mobile data;USB drive~memory card;video call~voice call;search engine~web browser'),
('Technology','Medium','cloud storage~external drive;operating system~mobile platform;download~upload;spreadsheet~database;QR code~barcode;GPS~digital map;router~modem;firewall~antivirus;two-factor login~passkey;voice assistant~chatbot;video streaming~music streaming;smartwatch~fitness tracker;open-source app~licensed app;backup~sync'),
('Technology','Hard','machine learning~pattern recognition;virtual reality~augmented reality;encryption~digital signature;source code~compiled program;private key~public key;API~software library;cache~database index;robotics~automation;pixel~vector graphic;fiber internet~satellite internet;biometric login~security key;data center~server farm;version control~cloud backup;digital wallet~contactless payment'),
('Sports','Easy','cricket~baseball;football~basketball;tennis~badminton;volleyball~handball;swimming~diving;cycling~running;boxing~wrestling;golf~mini golf;hockey~ice hockey;relay race~sprint;goalkeeper~striker;referee~umpire;stadium~sports arena;medal~trophy'),
('Sports','Medium','test match~one-day match;penalty kick~free throw;marathon~half marathon;table tennis~squash;high jump~pole vault;shot put~discus;surfing~sailing;archery~fencing;warm-up~cool-down;team captain~coach;league~tournament;home game~away game;lap~heat;scoreboard~timer'),
('Sports','Hard','offside~foul;wicket~home run;birdie~eagle;serve~volley;deuce~match point;grand slam~championship final;baton~relay exchange;crease~pitching mound;scrum~lineout;penalty corner~short corner;qualifier~playoff;personal best~record time;substitution~timeout;photo finish~tie-break'),
('Nature & Weather','Easy','rain~snow;thunder~lightning;spring~autumn;forest~jungle;river~stream;mountain~hill;sunrise~sunset;cloud~fog;desert~grassland;lake~pond;flower~leaf;beach~cliff;wind~breeze;rainbow~sunshine'),
('Nature & Weather','Medium','hurricane~cyclone;drought~flood;hail~sleet;meadow~prairie;waterfall~rapids;volcano~geyser;coral reef~kelp forest;valley~canyon;monsoon~trade winds;dew~frost;tidal wave~storm surge;wildfire~controlled burn;glacier~iceberg;cave~cavern'),
('Nature & Weather','Hard','solar eclipse~lunar eclipse;wetland~mangrove;delta~estuary;avalanche~landslide;blizzard~whiteout;plateau~mesa;stalactite~stalagmite;sea breeze~land breeze;watershed~river basin;spring tide~neap tide;migration~hibernation;erosion~weathering;geyser~hot spring;aurora~airglow'),
('Travel & Transport','Easy','train~bus;taxi~rideshare;airplane~helicopter;ferry~cruise ship;bicycle~scooter;map~compass;passport~boarding pass;suitcase~backpack;hotel~guesthouse;subway~tram;road trip~train trip;ticket~reservation;departure~arrival;bridge~tunnel'),
('Travel & Transport','Medium','commuter rail~bullet train;layover~connection;check-in~boarding;highway~expressway;carpool~shuttle;campground~cabin;guided tour~audio tour;visa~travel permit;carry-on~checked bag;fishing boat~sailboat;car rental~bike rental;platform~bus bay;roundabout~four-way stop;scenic route~toll road'),
('Travel & Transport','Hard','sleeper train~overnight bus;fjord cruise~river cruise;customs~immigration;hostel bunk~capsule hotel;ferry terminal~rail terminal;island hopping~coastal drive;time zone~local time;travel adapter~voltage converter;red-eye flight~early flight;urban transit~regional transit;guided hike~self-guided trail;layover~stopover;open-jaw ticket~round-trip ticket;departure lounge~arrivals hall'),
('Science & Space','Easy','sun~moon;Earth~Mars;star~planet;atom~molecule;magnet~compass;microscope~telescope;gravity~friction;fossil~shell;electricity~battery;seed~sprout;doctor~scientist;laboratory~observatory;solar panel~wind turbine;heat~temperature'),
('Science & Space','Medium','comet~asteroid;solar system~galaxy;evaporation~condensation;acid~base;DNA~gene;predator~prey;ecosystem~food chain;renewable energy~fossil fuel;orbit~rotation;mass~weight;vaccine~antibody;mammal~reptile;voltage~current;crust~mantle'),
('Science & Space','Hard','meteor~meteorite;black hole~neutron star;photosynthesis~cellular respiration;neutron~proton;hypothesis~theory;tectonic plate~fault line;inertia~momentum;exoplanet~dwarf planet;fission~fusion;adaptation~natural selection;wavelength~frequency;antibiotic~antiviral;pressure~density;comet tail~solar wind'),
('Arts & Music','Easy','guitar~ukulele;violin~cello;drums~tambourine;painting~drawing;sculpture~pottery;poem~song;choir~band;actor~dancer;costume~makeup;stage~curtain;camera~tripod;novel~comic book;melody~rhythm;rehearsal~performance'),
('Arts & Music','Medium','saxophone~clarinet;trumpet~trombone;ballet~modern dance;watercolor~acrylic paint;portrait~landscape;opera~musical;screenplay~stage play;gallery~museum;chorus~verse;folk music~classical music;woodcut~linocut;director~choreographer;lyricist~composer;fiction~memoir'),
('Arts & Music','Hard','tempo~time signature;sonnet~haiku;fresco~mural;string quartet~jazz trio;improvisation~composition;screenwriter~playwright;metaphor~simile;bass clef~treble clef;collage~mosaic;puppetry~shadow theater;set design~lighting design;refrain~bridge;engraving~etching;documentary~short film'),
('International Topics','Easy','Canada~Australia;Japan~South Korea;France~Italy;Kenya~Tanzania;Norway~Sweden;Mexico~Brazil;Egypt~Morocco;Spain~Portugal;India~Sri Lanka;Thailand~Vietnam;Greece~Turkey;Argentina~Chile;Germany~Austria;Ireland~Scotland'),
('International Topics','Medium','United Nations~World Health Organization;Olympic Games~Paralympic Games;World Cup~continental championship;national flag~coat of arms;currency~exchange rate;embassy~consulate;international flight~domestic flight;time zone~date line;language~dialect;border~customs post;capital city~largest city;public holiday~national day;trade agreement~peace treaty;world map~globe'),
('International Topics','Hard','European Union~African Union;Arctic Circle~Antarctic Circle;monarchy~republic;parliament~congress;island nation~landlocked country;federal system~unitary system;common market~free trade area;humanitarian aid~disaster relief;diplomat~ambassador;national anthem~ceremonial song;refugee~immigrant;global summit~regional forum;solar calendar~lunar calendar;heritage site~national park'),
('Work & Professions','Easy','teacher~tutor;nurse~doctor;chef~baker;farmer~gardener;pilot~flight attendant;plumber~electrician;artist~photographer;cashier~shopkeeper;firefighter~paramedic;mechanic~engineer;mail carrier~delivery driver;lawyer~judge;reporter~news anchor;hairdresser~barber'),
('Work & Professions','Medium','architect~interior designer;dentist~orthodontist;vet~zookeeper;carpenter~cabinetmaker;editor~proofreader;accountant~bookkeeper;translator~interpreter;researcher~librarian;coach~sports trainer;tailor~fashion designer;receptionist~office manager;electrician~solar installer;geologist~meteorologist;photographer~videographer'),
('Work & Professions','Hard','surgeon~anesthesiologist;urban planner~civil engineer;sommelier~barista;cartographer~survey technician;conservator~museum curator;data analyst~systems analyst;mediator~arbitrator;actuary~economist;hydrologist~oceanographer;sound engineer~audio technician;forensic scientist~crime scene investigator;technical writer~instructional designer;occupational therapist~physical therapist;ship captain~harbor pilot'),
('Money & Business','Easy','cash~card;coin~banknote;wallet~purse;price~discount;shop~market;buyer~seller;salary~wage;bank~credit union;receipt~invoice;save~spend;rent~mortgage;profit~loss;business~company;budget~savings'),
('Money & Business','Medium','debit card~credit card;interest~principal;wholesale~retail;loan~grant;income~expense;brand~logo;customer~client;stock~bond;subscription~membership;online checkout~cash register;refund~exchange;startup~small business;trade~barter;forecast~business plan'),
('Money & Business','Hard','revenue~cash flow;inflation~recession;dividend~capital gain;fixed cost~variable cost;invoice~purchase order;franchise~independent shop;market share~customer base;break-even~profit margin;interest rate~exchange rate;crowdfunding~venture capital;merger~acquisition;insurance premium~deductible;asset~liability;tax return~pay slip')
), expanded as (
  select category,difficulty,
    split_part(pair,'~',1) as word_a,
    split_part(pair,'~',2) as word_b
  from curated
  cross join lateral regexp_split_to_table(pairs,';') as pair
)
insert into imposter.word_pairs(category,difficulty,word_a,word_b)
select category,difficulty,word_a,word_b from expanded
on conflict do nothing;

with additional(category,difficulty,pairs) as (values
('Food & Drink','Medium','spaghetti~lasagna;taco~quesadilla;sushi~sashimi;croissant~danish;pancake~waffle;latte~cappuccino;lemonade~iced tea;pretzel~bagel;yogurt~custard;muffin~scone'),
('Food & Drink','Hard','chutney~relish;dumpling~wonton;espresso~macchiato;broth~stock;marinade~glaze;ceviche~carpaccio;sorbet~granita;couscous~bulgur;gnocchi~ravioli;miso~soy sauce'),
('Animals','Medium','zebra~giraffe;fox~wolf;seal~sea lion;frog~toad;camel~llama;bee~wasp;penguin~puffin;deer~antelope;crocodile~alligator;bat~flying squirrel'),
('Animals','Hard','cheetah~leopard;raven~crow;mule~donkey;hornet~yellowjacket;otter~beaver;hedgehog~porcupine;falcon~hawk;moth~butterfly;crane~heron;manatee~dugong'),
('Places','Medium','airport~train station;bakery~butcher shop;museum~art gallery;farm~ranch;stadium~arena;diner~cafe;harbor~marina;courthouse~town hall;water park~amusement park;botanical garden~arboretum'),
('Places','Hard','lighthouse~watchtower;monastery~abbey;amphitheater~auditorium;quarry~mine;orchard~vineyard;conservatory~greenhouse;fortress~castle;fountain~monument;bazaar~souq;boardwalk~promenade'),
('Everyday Objects','Medium','stapler~hole punch;ladle~spatula;thermos~travel mug;flashlight~lantern;toaster~kettle;scissors~shears;measuring cup~kitchen scale;shampoo~conditioner;doormat~welcome mat;remote control~game controller'),
('Everyday Objects','Hard','caliper~ruler;colander~strainer;whisk~beater;hinge~latch;needle~pin;wrench~socket;thermostat~timer;funnel~pipette;clamp~vise;compass~protractor'),
('Movies & Fun','Medium','animation~live action;documentary~biopic;board game~card game;puppet show~magic show;theme park~water park;podcast~radio show;talent show~game show;musical~comedy;sequel~prequel;trailer~teaser'),
('Movies & Fun','Hard','stop motion~clay animation;stunt double~stand-in;matinee~premiere;director~producer;foley~soundtrack;screen test~audition;plot twist~cliffhanger;improv comedy~sketch comedy;voice-over~subtitles;film festival~award ceremony')
), expanded as (
  select category,difficulty,split_part(pair,'~',1) word_a,split_part(pair,'~',2) word_b
  from additional cross join lateral regexp_split_to_table(pairs,';') as pair
)
insert into imposter.word_pairs(category,difficulty,word_a,word_b)
select category,difficulty,word_a,word_b from expanded
on conflict do nothing;

update imposter.categories set pairs='[]'::jsonb;
alter table imposter.rooms
  add column difficulty text not null default 'Medium'
    check (difficulty in ('Easy','Medium','Hard'));

create table imposter.room_pair_history (
  room text not null references imposter.rooms(code) on delete cascade,
  pair_id bigint not null references imposter.word_pairs(id),
  primary key(room,pair_id)
);
alter table imposter.room_pair_history enable row level security;
revoke all on imposter.room_pair_history from public, anon, authenticated;
