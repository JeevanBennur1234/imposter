create schema if not exists imposter;
revoke all on schema imposter from public, anon, authenticated;
create table imposter.categories (name text primary key, pairs jsonb not null);
insert into imposter.categories select * from jsonb_each('{
"Mixed":[["Coffee","Tea"],["Beach","Swimming Pool"],["Dog","Cat"],["Pizza","Burger"],["Guitar","Piano"],["Winter","Summer"],["Phone","Laptop"],["School","College"],["Rain","Snow"],["Book","Movie"]],
"Food & Drink":[["Coffee","Tea"],["Pizza","Burger"],["Mango","Banana"],["Idli","Dosa"],["Coke","Pepsi"],["Cake","Brownie"],["Milk","Juice"],["Chips","Popcorn"],["Ice Cream","Milkshake"],["Biryani","Fried Rice"]],
"Animals":[["Dog","Cat"],["Lion","Tiger"],["Elephant","Horse"],["Monkey","Gorilla"],["Snake","Lizard"],["Eagle","Owl"],["Shark","Dolphin"],["Cow","Goat"],["Rabbit","Squirrel"],["Parrot","Pigeon"]],
"Places":[["Beach","Lake"],["School","College"],["Hospital","Clinic"],["Park","Garden"],["Cinema","Theatre"],["Temple","Church"],["Market","Mall"],["Village","City"],["Library","Bookshop"],["Hotel","Hostel"]],
"Everyday Objects":[["Phone","Tablet"],["Chair","Sofa"],["Pen","Pencil"],["Watch","Clock"],["Bag","Wallet"],["Umbrella","Raincoat"],["Key","Lock"],["Mirror","Camera"],["Bottle","Glass"],["Fan","AC"]],
"Movies & Fun":[["Cricket","Football"],["Dance","Singing"],["PUBG","Free Fire"],["Netflix","YouTube"],["Chess","Ludo"],["Magic","Circus"],["Birthday","Wedding"],["Picnic","Camping"],["Gaming","Reading"],["Comedy","Horror"]]
}'::jsonb);
