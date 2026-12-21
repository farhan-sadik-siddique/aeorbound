"""Builds the synthetic Stage 2.5 multilingual retrieval benchmark.

Outputs (all invented, zero real couple data):
  - ml/data/search_bench/corpus.jsonl (240 entries: 80 en, 80 bn, 80 banglish)
  - ml/data/search_bench/queries.jsonl (90 labelled queries: 30 en, 30 bn, 30 banglish)
  - ml/data/search_bench/unanswerable.jsonl (20 unanswerable queries)
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent

ALLOWLIST_TABLES = [
    "timeline_entries",
    "goodnight_notes",
    "weekly_reflections",
    "monthly_reviews",
    "agreements",
    "bucket_items",
    "love_jar_notes",
    "coupons",
    "milestones",
    "sealed_letters",
]

# 80 distinct invented everyday couple memory concepts:
# (concept_id, en_title, en_body, bn_title, bn_body, bg_title, bg_body)
CONCEPTS: list[tuple[str, str, str, str, str, str, str]] = [
    ("c001", "Rainy rooftop tea", "We drank ginger tea on the rooftop while monsoon rain cooled the street below.", "বৃষ্টির ছাদে চা", "বর্ষার বৃষ্টিতে রাস্তা ঠান্ডা হওয়ার সময় আমরা ছাদে বসে আদা চা খেয়েছিলাম।", "Brishtir chade cha", "Borshar brishtite rasta thanda howar shomoy amra chade boshe ada cha kheyechilam."),
    ("c002", "Bookstore afternoon", "Spent two quiet hours picking paperback novels and trading notes on favourite chapters.", "বইয়ের দোকানে দুপুর", "দুই ঘণ্টা চুপচাপ ঘুরে পেপারব্যাক উপন্যাস বেছে নিয়েছি আর পছন্দের অধ্যায় নিয়ে কথা বলেছি।", "Boiyer dokane dupur", "Dui ghonta chupchap ghure uponnash beche niyechi ar pochonder oddhay niye kotha bolechi."),
    ("c003", "Morning lake walk", "Walked around the lake at six before traffic started and bought toasted bread on the way home.", "সকালে লেকের পাড়ে হাঁটা", "গাড়ি বাড়ার আগে সকাল ছয়টায় লেকের পাড়ে হেঁটেছি আর ফেরার পথে টোস্ট কিনেছি।", "Shokale leker pare hata", "Gari barar age shokal choytay leker pare hetechi ar ferar pothe toast kinechi."),
    ("c004", "Homemade khichuri", "Cooked yellow khichuri with fried eggplant and watched the power return right as we sat down.", "ঘরে বানানো খিচুড়ি", "বেগুন ভাজা দিয়ে হলুদ খিচুড়ি রান্না করেছিলাম, খেতে বসার ঠিক আগে বিদ্যুৎ ফিরে এল।", "Ghore banano khichuri", "Begun bhaja diye holud khichuri ranna korechilam, khete boshar age current chole elo."),
    ("c005", "First train ride", "Shared window seats on the early train north and kept a paper ticket inside a notebook.", "প্রথম ট্রেন ভ্রমণ", "ভোরের ট্রেনে জানালার পাশে বসেছিলাম আর একটা কাগজের টিকিট খাতার ভেতর রেখে দিয়েছি।", "Prothom train bhromon", "Bhorer train e janalar pashe boshechilam ar ekta kagojer ticket khatar bhetor rekhe diyechi."),
    ("c006", "Balcony jasmine plant", "Repotted the small jasmine cutting on the balcony and agreed to water it every second evening.", "বারান্দার বেলি গাছ", "বারান্দার ছোট বেলি গাছটা নতুন টবে লাগিয়েছি আর একদিন পরপর সন্ধ্যায় পানি দেওয়ার কথা ঠিক করেছি।", "Barandar beli gach", "Barandar choto beli gachta notun tobe lagiyeche ar ekdin porpor shondhay pani dewar kotha."),
    ("c007", "Quiet phone agreement", "Agreed to put phones in another room during Friday dinners so neither of us scrolls mid-story.", "খাবারের সময় ফোন দূরে", "শুক্রবার রাতের খাবারের সময় ফোন অন্য ঘরে রাখার ব্যাপারে দুজনেই একমত হয়েছি।", "Khabarer shomoy phone dure", "Shukrobar rater khabarer shomoy phone onno ghore rakhar bepare dujonei ekmot hoyechi."),
    ("c008", "Winter shawl promise", "Promised to bring the spare grey wool shawl whenever an evening outing runs past eight.", "শীতের শালের কথা", "সন্ধ্যার পর আটটা পেরিয়ে গেলে অতিরিক্ত ধূসর পশমি শালটা সাথে নেওয়ার কথা দিয়েছি।", "Shiter shaler kotha", "Shondhar por at-ta periye gele dushhor wool shalta shathe newar kotha diyechi."),
    ("c009", "Power cut board game", "Played two slow rounds of chess by phone flashlight during a two-hour neighbourhood outage.", "বিদ্যুৎ ছাড়া দাবা খেলা", "এলাকায় দুই ঘণ্টা বিদ্যুৎ না থাকায় ফোনের আলোয় ধীরে ধীরে দুই রাউন্ড দাবা খেলেছি।", "Current chara daba khela", "Dui ghonta current na thakay phoner aloy dhire dhire dui round daba khelechi."),
    ("c010", "Bakery cardamom buns", "Discovered a corner bakery near the station that pulls warm cardamom buns out at four.", "স্টেশনের বেকারি", "স্টেশনের কাছে একটা কোণের বেকারি খুঁজে পেয়েছি যেখানে বিকেল চারটায় গরম এলাচ বান পাওয়া যায়।", "Stationer bakery", "Stationer kache ekta bakery khuje peyechi jekhane bikel chartay gorom elach bun pawa jay."),
    ("c011", "Sunday laundry routine", "Folded sheets together on Sunday morning while a long history podcast played from the desk.", "রোববারের কাপড় গোছানো", "রোববার সকালে ডেস্কে ইতিহাসের পডকাস্ট চালিয়ে একসাথে চাদর ভাঁজ করেছি।", "Robbarer kapor gochano", "Robbar shokale itihasher podcast chaliye ekshathe chador bhaj korechi."),
    ("c012", "Bridge sunset pause", "Stopped on the old pedestrian bridge to watch barges pass under the orange evening sky.", "সেতুর ওপর সূর্যাস্ত", "পুরনো হাঁটা সেতুর ওপর থেমে কমলা সন্ধ্যায় নৌকা যাওয়া দেখেছি।", "Shetur opor shurjasto", "Purono shetur opor theme komola shondhay nouka jawa dekhechi."),
    ("c013", "Lemon mint lemonade", "Made chilled lemon mint drinks after a long errand run across the crowded market.", "লেবু পুদিনার শরবত", "ভিড় বাজারে অনেক কাজ সেরে ফিরে ঠান্ডা লেবু পুদিনার শরবত বানিয়েছি।", "Lebu pudinar shorbot", "Bhir bajare kaj shere fire thanda lebu pudinar shorbot baniyechi."),
    ("c014", "First year date", "Marked our first calendar anniversary with handwritten notes and home-cooked pasta.", "প্রথম বর্ষপূর্তি", "হাতে লেখা চিরকুট আর ঘরে বানানো পাস্তা দিয়ে আমাদের প্রথম বর্ষপূর্তি কাটিয়েছি।", "Prothom borshopurti", "Hate lekha note ar ghore banano pasta diye amader prothom anniversary katiyechi."),
    ("c015", "Pharmacy errand help", "Picked up throat lozenges and warm soup after you came home tired from the clinic shift.", "ওষুধ আর স্যুপ আনা", "ক্লিনিক থেকে ক্লান্ত হয়ে ফেরার পর গলার লজেন্স আর গরম স্যুপ এনে দিয়েছিলাম।", "Oshudh ar soup ana", "Clinic theke klanto hoye ferar por golar lozenge ar gorom soup ene diyechilam."),
    ("c016", "Library study table", "Sat across the long wooden table reading separate essays without interrupting for three hours.", "লাইব্রেরির পড়ার টেবিল", "কাঠের লম্বা টেবিলের দুই পাশে বসে তিন ঘণ্টা চুপচাপ আলাদা প্রবন্ধ পড়েছি।", "Library porar table", "Kather lomba tabile boshe tin ghonta chupchap alada article porechi."),
    ("c017", "Ferry deck breeze", "Stood near the ferry railing watching river lanterns drift behind us into the dusk.", "ফেরির ডেকে বাতাস", "ফেরির রেলিংয়ের পাশে দাঁড়িয়ে সন্ধ্যার আঁধারে নদীর আলো পেছনে সরে যেতে দেখেছি।", "Ferry deck e batas", "Ferryr railing er pashe dariye nodir alo dekhechi shondha belay."),
    ("c018", "Late night rice bowl", "Shared a simple bowl of rice, lentils, and mango pickle after returning late from the bus terminal.", "রাতে সাধারণ ভাত ডাল", "বাস টার্মিনাল থেকে দেরি করে ফিরে ভাত, ডাল আর আমের আচার ভাগ করে খেয়েছি।", "Rate bhat ar dal", "Bus terminal theke deri kore fire bhat dal ar amer achar bhag kore kheyechi."),
    ("c019", "Rickshaw rain cover", "Got caught in a sudden shower and laughed through the crooked plastic hood on the rickshaw.", "রিকশার ত্রিপলে বৃষ্টি", "হঠাৎ বৃষ্টিতে আটকে গিয়ে রিকশার বাঁকা ত্রিপলের নিচে বসে দুজনেই হেসেছি।", "Rickshaw tripod e brishti", "Hothat brishtite atke giye rickshawr plastic coverer niche boshe heshechi."),
    ("c020", "Coffee grinder gift", "Tested the small hand grinder on dark roast beans and filled the whole kitchen with aroma.", "কফি গ্রাইন্ডার পরীক্ষা", "হাতে ঘোরানো ছোট গ্রাইন্ডারে গাঢ় রোস্ট কফি গুঁড়া করেছি, পুরো রান্নাঘর গন্ধে ভরে গেল।", "Coffee grinder porikkha", "Choto hand grinder diye coffee gura korechi, puro rannaghor gondhe bhore gelo."),
    ("c021", "Weekly check-in note", "Noted that short afternoon walks helped both of us sleep more steadily this week.", "সাপ্তাহিক পর্যালোচনা", "লিখে রাখলাম যে বিকেলের ছোট হাঁটা এই সপ্তাহে দুজনের ঘুম ভালো করতে সাহায্য করেছে।", "Shaptahik check-in", "Likhe rakhlam je bikeler choto hata ei shoptah e dujoner ghum bhalo koreche."),
    ("c022", "Sylhet tea garden plan", "Added a winter weekend trip to the tea gardens in Sylhet onto our shared bucket list.", "সিলেট চা বাগানের পরিকল্পনা", "শীতে এক ছুটির দিনে সিলেটের চা বাগানে যাওয়ার ইচ্ছাটা আমাদের তালিকায় যোগ করেছি।", "Sylhet cha bagan plan", "Shite ek weekend e Sylhet er cha bagane jawar kotha list e jog korechi."),
    ("c023", "Borrowed umbrella return", "Walked two blocks back to return the navy umbrella we borrowed from the corner grocer.", "ধার নেওয়া ছাতা ফেরত", "দোকান থেকে ধার নেওয়া নীল ছাতাটা ফেরত দিতে দুই গলি হেঁটে ফিরে গিয়েছিলাম।", "Dhar newa chata ferot", "Dokan theke dhar newa nil chatata ferot dite dui goli hete giyechilam."),
    ("c024", "Sunday pancake stack", "Tried a smaller batch of banana oat pancakes with toasted walnuts instead of heavy syrup.", "রোববারের প্যানকেক", "কলা আর ওটস দিয়ে হালকা প্যানকেক বানিয়েছি, সাথে ভাজা আখরোট দিয়েছি।", "Robbarer pancake", "Kola ar oats diye halka pancake baniyechi, shathe bhaja akhrot diyechi."),
    ("c025", "Quiet museum gallery", "Spent an hour looking at old black-and-white river photographs in the second-floor room.", "জাদুঘরের ছবিঘর", "দোতলার ঘরে বসে এক ঘণ্টা পুরনো সাদা-কালো নদীর আলোকচিত্র দেখেছি।", "Museum chobighor", "Dotalar ghore boshe ek ghonta purono shada kalo nodir chobi dekhechi."),
    ("c026", "Grocery list system", "Set up one shared paper list on the fridge door so staples never run out on Thursday night.", "বাজারের তালিকা", "বৃহস্পতিবার রাতে দরকারি জিনিস শেষ না হয় সেজন্য ফ্রিজের দরজায় একটা তালিকা টাঙালাম।", "Bajarer talika", "Fridge er dorjay ekta shadharon list lagalam jate dorkari jinish shesh na hoy."),
    ("c027", "Midnight roof stars", "Went up to the terrace past eleven when the haze cleared and spotted Orion above the tower.", "রাতের ছাদে তারা", "কুয়াশা কেটে যাওয়ায় রাত এগারোটার পর ছাদে উঠে টাওয়ারের ওপরে কালপুরুষ দেখলাম।", "Rater chade tara", "Rat egarotar por chade uthe akash porishkar dekhe tara gunlam."),
    ("c028", "Patience after long commute", "You waited calmly with water at the door when the highway bus ran ninety minutes late.", "দেরি হওয়ার পর ধৈর্য", "হাইওয়ে বাস দেড় ঘণ্টা দেরি করায় তুমি দরজায় পানি নিয়ে শান্ত হয়ে অপেক্ষা করছিলে।", "Deri howar por dhoirjo", "Bus der ghonta deri koray tumi dorjay pani niye shanto hoye opeksha korchile."),
    ("c029", "Ceramic mug repair", "Glued the chipped blue ceramic mug handle and kept it on the desk for pens.", "নীল মগ সারানো", "হাতল ভেঙে যাওয়া নীল সিরামিক মগটা আঠা দিয়ে জোড়া লাগিয়ে কলম রাখার জন্য রেখেছি।", "Nil mug sharano", "Nil ceramic mug ta jora lagiye desk e kolom rakhar jonno rekhe diyechi."),
    ("c030", "Evening radio jazz", "Left the small desk radio playing soft instrumental tracks while sorting monthly receipts.", "সন্ধ্যার রেডিও সংগীত", "মাসের হিসাব গোছানোর সময় ছোট রেডিওতে হালকা বাদ্যযন্ত্র চালিয়ে রেখেছিলাম।", "Shondhar radio gaan", "Masher hishab gochanor shomoy choto radio te halka instrumental chaliyechilam."),
    ("c031", "First mango of season", "Sliced the first sweet mango from Rajshahi after dinner and shared it on the balcony.", "মৌসুমের প্রথম আম", "রাতের খাবারের পর রাজশাহীর প্রথম মিষ্টি আম কেটে বারান্দায় বসে খেয়েছি।", "Prothom Rajshahi aam", "Rater khabarer por Rajshahir prothom mishti aam kete baranday kheyechi."),
    ("c032", "Laundry detergent swap", "Switched to an unscented detergent because the strong floral soap gave you headaches.", "সুগন্ধহীন সাবান ব্যবহার", "কড়া গন্ধে মাথাব্যথা হচ্ছিল বলে আমরা সুগন্ধহীন কাপড়ের সাবানে বদলে নিলাম।", "Unscented detergent", "Kora gondhe mathabyatha hocchilo bole amra unscented soap use kora shuru korlam."),
    ("c033", "Letter about patience", "Wrote an unlocked letter recalling how steadily we got through the tight exam month.", "ধৈর্য নিয়ে চিঠি", "পরীক্ষার চাপের মাসটা কীভাবে দুজনে স্থির থেকে পার করলাম তা নিয়ে খোলা চিঠি লিখেছি।", "Dhoirjo niye chithi", "Exam mash ta kibhabe dujone shanto theke par korlam ta niye chithi likhechi."),
    ("c034", "Park bench sketch", "Brought a small pencil pad to the park and drew clumsy outlines of the banyan roots.", "পার্কের বেঞ্চে আঁকা", "পার্কে ছোট খাতা আর পেন্সিল নিয়ে গিয়ে বটগাছের শিকড় আঁকার চেষ্টা করেছি।", "Park bench e anka", "Park e choto khata niye giye botgacher shikor ankar cheshta korechi."),
    ("c035", "Early flight check-in", "Set two staggered alarms and packed extra socks in the carry bag before the dawn flight.", "ভোরের ফ্লাইটের প্রস্তুতি", "ভোরের ফ্লাইটের আগে দুটি আলাদা অ্যালার্ম দিয়েছি আর হাতে রাখার ব্যাগে বাড়তি মোজা নিলাম।", "Bhorer flight prostuti", "Bhorer flight er age duti alarm dilam ar carry bag e barti moja rakhlam."),
    ("c036", "Kitchen herb pots", "Trimmed mint and coriander leaves on the windowsill to keep the stems growing fuller.", "জানালার ভেষজ টব", "জানালার কার্নিশে পুদিনা আর ধনেপাতার আগা ছেঁটে দিলাম যাতে গাছ আরও ভালো বাড়ে।", "Janalar pudina gach", "Janalar pashe pudina ar dhonepatar gach chhete dilam jate bhalo bare."),
    ("c037", "Quiet hospital waiting", "Brought a thermos of tea and a paperback during the long morning wait outside the lab.", "ল্যাবের বাইরে অপেক্ষা", "ল্যাবের বাইরে দীর্ঘ সকালের অপেক্ষায় ফ্লাস্কে চা আর একটা বই নিয়ে গিয়েছিলাম।", "Lab er baire opeksha", "Lab er baire shokalbelar opekshay flask e cha ar ekta boi niye giyechilam."),
    ("c038", "Post-storm breeze", "Opened every shutter after the evening storm passed and smelled wet soil from the garden.", "ঝড়ের পর খোলা জানালা", "সন্ধ্যার ঝড় থামার পর সব জানালা খুলে দিলাম, বাগান থেকে ভেজা মাটির গন্ধ এল।", "Jhorer por batas", "Shondhar jhor thamar por shob janala khule dilam, bheja matir gondho elo."),
    ("c039", "Monthly budget check", "Reviewed shared rent and grocery totals calmly on the first Sunday of the month.", "মাসিক হিসাব আলোচনা", "মাসের প্রথম রোববার বাসা ভাড়া আর বাজারের হিসাব শান্তভাবে মিলিয়ে নিলাম।", "Mashik budget check", "Masher prothom robbar basha bhara ar bajarer hishab shanto bhabe miliye nilam."),
    ("c040", "Borrowing dad's camera", "Cleaned the dust off the old film body and talked about shooting one quiet roll this winter.", "পুরনো ফিল্ম ক্যামেরা", "পুরনো ফিল্ম ক্যামেরার ধুলো ঝেড়ে শীতে এক রোল ছবি তোলার কথা ভাবলাম।", "Purono film camera", "Purono film camera r dhulo jhere shite ek roll chobi tolar kotha bhablam."),
    ("c041", "Spice rack labeling", "Wrote clear Bengali and English labels on the six glass containers along the kitchen shelf.", "মসলার বয়ামে লেবেল", "রান্নাঘরের ছয়টা কাঁচের বয়ামে বাংলা ও ইংরেজি দুটোতেই স্পষ্ট লেবেল লাগিয়েছি।", "Moshlar boyame label", "Rannaghorer choyta boyame Bangla ar English label lagiye diyechi."),
    ("c042", "First bike puncture", "Pushed the bicycle together for twenty minutes until the roadside repair stall opened.", "সাইকেলের পাংচার", "রাস্তার ধারের দোকান খোলা পর্যন্ত বিশ মিনিট একসাথে সাইকেল ঠেলে নিয়ে গেলাম।", "Cycle puncture", "Dokan khola porjonto bish minute ekshathe cycle thele niye gelam."),
    ("c043", "Evening veranda silence", "Sat outside for half an hour without speaking while crickets started in the damp grass.", "বারান্দায় নীরব সন্ধ্যা", "ভেজা ঘাসে ঝিঁঝিঁ ডাকার সময় আধা ঘণ্টা বারান্দায় চুপচাপ বসে কাটালাম।", "Baranday nirob shondha", "Adha ghonta baranday chupchap boshe katano jokhon jhijhi dakchilo."),
    ("c044", "Recipe notebook swap", "Copied your grandmother's lentil soup notes into the clothbound kitchen book.", "রান্নার খাতা হালনাগাদ", "তোমার দাদির মসুর ডালের প্রণালি কাপড় বাঁধানো রান্নার খাতায় তুলে রাখলাম।", "Recipe khata update", "Tomar dadir moshur daler recipe rannar khatay tule rakhlam."),
    ("c045", "Late afternoon swim", "Booked two quiet lanes at the pool on Tuesday evening to unwind after deadlines.", "মঙ্গলবার বিকেলে সাঁতার", "কাজের চাপ শেষে মঙ্গলবার সন্ধ্যায় পুলে গিয়ে কিছুক্ষণ সাঁতার কেটেছি।", "Bikeler shatar", "Kajer chap sheshe mongolbar shondhay pool e giye shatar keteichi."),
    ("c046", "Winter fog walk", "Walked past the school field in thick January fog with warm mittens tucked in our pockets.", "জানুয়ারির কুয়াশায় হাঁটা", "জানুয়ারির ঘন কুয়াশায় পকেটে হাত গুঁজে স্কুল মাঠের পাশ দিয়ে হেঁটেছি।", "Januarir kuyashay hata", "Ghono kuyashay pocket e hat guje school mather pash diye hetechi."),
    ("c047", "Shared reading hour", "Agreed to keep Tuesday nine to ten as an hour for reading books in the same room.", "মঙ্গলবারের পড়ার ঘণ্টা", "মঙ্গলবার রাত নয়টা থেকে দশটা একই ঘরে বসে বই পড়ার সময় ঠিক করেছি।", "Mongolbarer porar ghonta", "Mongolbar rat noyta theke doshta ekshathe boi porar shomoy thik korechi."),
    ("c048", "Fresh flowers on desk", "Put three white tuberose stems in a tall glass near the window to brighten the work week.", "টেবিলে রজনীগন্ধা", "কাজের সপ্তাহে মন ভালো রাখতে জানালার পাশে কাঁচের গ্লাসে তিনটি রজনীগন্ধা রাখলাম।", "Table e rojonigondha", "Janalar pashe glass e tin-ti rojonigondha phool rakhlam."),
    ("c049", "Promise to pack lunch", "Promised to pack a simple egg sandwich before your early Wednesday seminar.", "বুধবারের টিফিন কথা", "বুধবারের সকালের সেমিনারের আগে সহজ ডিমের স্যান্ডউইচ গুছিয়ে দেওয়ার কথা দিলাম।", "Budhbarer lunch promise", "Budhbarer shokaler seminar er age dim er sandwich baniye dewar kotha dilam."),
    ("c050", "Secondhand lamp find", "Found a brass reading lamp at the weekend flea stall and replaced the loose plug at home.", "পুরনো টেবিল ল্যাম্প", "ছুটির দিনের বাজারে পিতলের একটা পড়ার ল্যাম্প পেয়ে বাসায় এনে প্লাগ বদলে নিলাম।", "Purono table lamp", "Chutir diner bajare pitoler ekta lamp peye bashay ene plug bodle nilam."),
    ("c051", "Evening tea at aunt's", "Visited your aunt for two hours, ate puffed rice snacks, and caught up on family stories.", "খালার বাড়িতে চা", "খালার বাসায় দুই ঘণ্টা বসে মুড়ি মাখা খেলাম আর পুরনো গল্প শুনলাম।", "Khalar bashay cha", "Khalar bashay dui ghonta boshe muri makha khelam ar purono golpo shunlam."),
    ("c052", "Desk lamp bedtime rule", "Agreed to dim the bright overhead bulb after ten so winding down feels easier.", "রাত দশটার পর হালকা আলো", "রাত দশটার পর ওপরের উজ্জ্বল বাতি নিভিয়ে হালকা আলো জ্বালানোর সিদ্ধান্ত নিলাম।", "Rat doshtar por dim light", "Rat doshtar por boro light nibhiye halka alo jalabar shiddhanto nilam."),
    ("c053", "Unexpected rainbow", "Noticed a faint double rainbow over the bus depot right after the afternoon drizzle.", "বিকেলের রংধনু", "বিকেলের হালকা বৃষ্টির ঠিক পর বাস ডিপোর ওপরে হালকা জোড়া রংধনু দেখলাম।", "Bikeler rongdhonu", "Bikeler halka brishtir por bus depot er opore rongdhonu dekhechi."),
    ("c054", "Homemade yogurt batch", "Wrapped the clay pot in a folded towel overnight and checked the set curd at breakfast.", "ঘরে পাতা দই", "মাটির হাঁড়িটা তোয়ালে দিয়ে জড়িয়ে রেখেছিলাম, সকালে নাশতায় দারুণ দই জমেছে।", "Ghore pata doi", "Matir hari towale diye dhaka chilo, shokale dekhi doi jome geche."),
    ("c055", "Clearing out old papers", "Sorted two drawers of expired warranties and old bills together in one calm hour.", "পুরনো কাগজ গোছানো", "এক ঘণ্টা বসে মেয়াদোত্তীর্ণ ওয়ারেন্টি আর পুরনো বিলের দুটি ড্রয়ার পরিষ্কার করেছি।", "Purono kagoj gochano", "Ek ghonta boshe purono bill ar kagojer duti drawer porishkar korechi."),
    ("c056", "Street-corner orange juice", "Stopped for two glasses of fresh pressed orange juice after walking up the hill road.", "মোড়ের কমলার রস", "ঢালু রাস্তা হেঁটে উঠে মোড়ের দোকান থেকে দুই গ্লাস তাজা কমলার রস খেয়েছি।", "Morer komolar rosh", "Hete uthe morer dokan theke dui glass fresh komolar rosh kheyechi."),
    ("c057", "Anniversary birthday overlap", "Saved your mother's birthday reminder alongside our shared autumn plans on the calendar.", "পরিবারের জন্মদিন তালিকা", "শরতের পরিকল্পনার পাশাপাশি তোমার মায়ের জন্মদিনটা ক্যালেন্ডারে লিখে রাখলাম।", "Poribarer jonmodin", "Tomar mayer jonmodiner tarikhta amader calendar e save kore rakhlam."),
    ("c058", "Fixing the squeaky hinge", "Put two drops of machine oil on the bedroom door hinge so late nights stay quiet.", "দরজার কবজায় তেল", "রাতের বেলা শব্দ না হয় এজন্য ঘরের দরজার কবজায় দুই ফোঁটা তেল দিয়ে দিলাম।", "Dorjar kobja thik", "Rate shobdo na hoy tai dorjar kobjay dui fota tel diye dilam."),
    ("c059", "Quiet morning balcony birds", "Two sparrows hopped onto the balcony rail while we waited for the kettle to boil.", "বারান্দার চড়ুই পাখি", "কেতলিতে পানি ফোটার অপেক্ষায় থাকতে দুটি চড়ুই পাখি বারান্দার রেলে এসে বসেছিল।", "Barandar chorui pakhi", "Kettle e pani fotar shomoy duti chorui pakhi baranday eshe boshechilo."),
    ("c060", "Weekend hill drive goal", "Added a sunrise drive out to the hills to the bucket list for after the monsoon clears.", "বর্ষার পর পাহাড়ি পথ", "বর্ষা শেষ হলে সূর্যোদয়ের সময় পাহাড়ি রাস্তায় যাওয়ার পরিকল্পনা তালিকায় রাখলাম।", "Borshar por pahar drive", "Borsha shesh hole shurjodoyer shomoy pahare jawar plan list e rakhlam."),
    ("c061", "Extra coat on cold bus", "You lent me your scarf on the drafty intercity bus when the AC vent would not close.", "ঠান্ডা বাসে স্কার্ফ", "আন্তঃজেলা বাসের এসি বন্ধ না হওয়ায় তুমি নিজের স্কার্ফটা আমাকে দিয়েছিলে।", "Thanda bus e scarf", "Bus er AC bondho na howay tumi nijer scarf ta amake diyechile."),
    ("c062", "Sorting music playlists", "Curated a calm instrumental list for long train rides and late coding sessions.", "গানের তালিকা সাজানো", "লম্বা ট্রেন ভ্রমণ আর রাতের কাজের জন্য হালকা যন্ত্রসংগীতের একটা তালিকা বানালাম।", "Gaaner playlist", "Lomba train bhromon ar rater kajer jonno halka music playlist banalam."),
    ("c063", "Broken umbrella laugh", "Flipped inside out by the river gust, yet we still made it to the cafe dry enough.", "উল্টে যাওয়া ছাতা", "নদীর হাওয়ায় ছাতা উল্টে গেলেও কোনোমতে ক্যাফেতে পৌঁছে গিয়েছিলাম।", "Ulte jawa chata", "Nodir haway chata ulte geleo kono mote cafe te pouche giyechilam."),
    ("c064", "Evening lentil soup", "Simmered red lentils with garlic and roasted cumin when both of us wanted something light.", "রসুন জিরার ডাল", "দুজনেই হালকা কিছু খেতে চাওয়ায় রসুন আর ভাজা জিরা দিয়ে মসুর ডাল বানালাম।", "Roshun jirar dal", "Halka kichu khete chaway roshun ar bhaja jira diye moshur dal banalam."),
    ("c065", "Checking the old map", "Spread a folded paper map of Bangladesh across the carpet to plan three winter stops.", "পুরনো মানচিত্র দেখা", "মেঝেতে পুরনো বাংলাদেশের মানচিত্র বিছিয়ে শীতের তিনটি গন্তব্য বেছে নিয়েছি।", "Purono map dekha", "Mejhete purono map bichiye shiter tinta gontobbo beche niyechi."),
    ("c066", "Morning stretched back", "Started doing ten minutes of slow stretches beside the open door before checking messages.", "সকালের হালকা ব্যায়াম", "বার্তা দেখার আগে খোলা দরজার পাশে দশ মিনিট ধীরে ধীরে শরীর টানটান করার অভ্যাস শুরু করলাম।", "Shokaler stretch", "Message dekhar age dosh minute dhire dhire stretch korar obbhash shuru korlam."),
    ("c067", "Replacing burnt bulbs", "Bought warm low-glare bulbs for the study desk and kitchen counter on the walk back.", "নরম আলোর বাল্ব", "ফেরার পথে পড়ার টেবিল আর রান্নাঘরের জন্য চোখের আরামদায়ক নরম আলোর বাল্ব কিনলাম।", "Norom alor bulb", "Ferar pothe porar table ar rannaghorer jonno warm light bulb kine anlam."),
    ("c068", "First winter quilt", "Pulled the cotton quilt out of the top cupboard and aired it on the sunny roof rail.", "শীতের লেপ রোদে দেওয়া", "ওপরের আলমারি থেকে তুলার লেপ নামিয়ে রোদে ছাদের রেলে দিয়ে রাখলাম।", "Shiter lep rode dewa", "Almari theke lep namiye rode chader rel e melte dilam."),
    ("c069", "Shared baking experiment", "Baked cinnamon oat biscuits that turned slightly crisp on the edges but tasted good warm.", "দারুচিনি ওটস বিস্কুট", "দারুচিনি ও ওটস দিয়ে বিস্কুট বানালাম, ধারগুলো একটু কড়া হলেও গরম খেতে ভালো ছিল।", "Oats biscuit baking", "Daruchini oats biscuit banalam, dhar kora holeo gorom khete bhalo chilo."),
    ("c070", "Checking in without advice", "Agreed that when either of us vents after work we ask first whether to listen or solve.", "আগে শোনা নাকি সমাধান", "কাজ শেষে কেউ মন খারাপ করলে আগে শুনব নাকি সমাধান খুঁজব তা জিজ্ঞেস করে নেব।", "Age shona naki shomadhan", "Kaj sheshe kotha bolar shomoy age shonbo naki solution dibo ta jiggesh korbo."),
    ("c071", "Old notebook margins", "Found notes from three years ago predicting we would move near the park eventually.", "পুরনো খাতার লেখা", "তিন বছর আগের খাতায় লেখা পেলাম যে একদিন আমরা পার্কের কাছাকাছি থাকব।", "Purono khatar note", "Tin bochor ager khatay lekha pelam je amra parker kache thakbo."),
    ("c072", "Evening ferry snack", "Bought roasted peanuts in folded newspaper cones while waiting for the evening crossing.", "ফেরিঘাটের চিনা বাদাম", "সন্ধ্যার ফেরির অপেক্ষায় খবরের কাগজের ঠোঙায় ভাজা চিনা বাদাম কিনে খেয়েছি।", "Ferryghater badam", "Shondhar ferryr opekshay kagojer thongay bhaja badam kine kheyechi."),
    ("c073", "Quiet dentist support", "Waited outside the dental room and drove home slowly after your filling appointment.", "দাঁতের চিকিৎসকের পর", "দাঁতের চিকিৎসার পর বাইরে অপেক্ষা করেছি আর ফেরার পথে ধীরে ধীরে বাড়ি এনেছি।", "Dentist er por shathe", "Dentist chamber er baire opeksha korechi ar dhire dhire bashay firechi."),
    ("c074", "Replacing loose shoelace", "Stopped at the cobbler under the footbridge for new cotton laces before the rain hit.", "জুতার ফিতা বদল", "বৃষ্টি নামার আগেই ওভারব্রিজের নিচের মুচির কাছ থেকে নতুন জুতার ফিতা কিনলাম।", "Jutar fita bodol", "Brishtir agei bridge er niche theke notun shoe lace kine nilam."),
    ("c075", "Saturday morning market", "Carried canvas totes through the morning vegetable stalls for spinach, gourds, and lime.", "শনিবারের কাঁচাবাজার", "সকালে কাপড়ের ব্যাগ নিয়ে পালং শাক, লাউ আর লেবু কিনতে বাজারে গিয়েছিলাম।", "Shonibarer kachabajar", "Shokale bag niye palong shak, lau ar lebu kinte bajar e giyechilam."),
    ("c076", "Small ceramic teapot", "Bought a plain stoneware teapot for two cups so afternoon tea stays warm longer.", "ছোট পাথরের কেতলি", "বিকেলের চা বেশিক্ষণ গরম রাখার জন্য দুই কাপের একটা সাধারণ কেতলি কিনলাম।", "Choto ceramic teapot", "Bikeler cha gorom rakhar jonno dui cup er ekta teapot kinlam."),
    ("c077", "Goodnight grateful note", "Wrote a short note saying thank you for checking the locked door and turning off the stove.", "শুভরাত্রি কৃতজ্ঞতা", "দরজা বন্ধ আর চুলা নিভিয়ে রাখার কথা মনে রাখার জন্য ছোট ধন্যবাদ লিখে রাখলাম।", "Goodnight thank you note", "Dorja lock ar chula bondho rakhar jonno choto thank you note likhlam."),
    ("c078", "Afternoon roof cloud watch", "Counted slow grey clouds drifting west before the first distant thunder rolled in.", "ছাদে মেঘ দেখা", "দূরে বজ্রপাতের শব্দ আসার আগে ছাদে বসে পশ্চিমের ধূসর মেঘের সরে যাওয়া দেখলাম।", "Chade megh dekha", "Dure megher dak shonar age chade boshe dhushor megh dekhechi."),
    ("c079", "Setting shared spare keys", "Had an extra apartment key copied and left it in the labelled hook inside the hallway cabinet.", "বাড়তি চাবির ব্যবস্থা", "একটা বাড়তি ফ্ল্যাটের চাবি বানিয়ে করিডোরের আলমারির ভেতর লেবেল লাগিয়ে রাখলাম।", "Barti chabir bebostha", "Ekta extra chabi baniye almari r bhetor label diye rakhlam."),
    ("c080", "Unlocked autumn letter", "Remembered the cool October walk past the university gate and left a note for next autumn.", "শরতের খোলা চিঠি", "অক্টোবরের ঠান্ডা বিকেলে বিশ্ববিদ্যালয়ের ফটক দিয়ে হাঁটার কথা মনে করে পরের শরতের জন্য চিঠি রাখলাম।", "Shoroter khola chithi", "October er thanda bikele campus gate diye hatar kotha niye chithi rakhlam."),
]

# 30 query templates mapped cleanly to concept indices (0-based):
# (concept_idx, en_query, bn_query, bg_query)
QUERY_SPECS: list[tuple[int, str, str, str]] = [
    (0, "ginger tea rooftop rain", "ছাদে আদা চা বৃষ্টি", "chade ada cha brishti"),
    (1, "quiet bookstore paperback novels", "বইয়ের দোকানে উপন্যাস", "boiyer dokane uponnash"),
    (2, "morning lake walk toast", "সকালে লেকের পাড়ে হাঁটা", "shokale leker pare hata"),
    (3, "khichuri fried eggplant", "খিচুড়ি বেগুন ভাজা", "khichuri begun bhaja"),
    (4, "early train window ticket", "ভোরের ট্রেনের টিকিট", "bhorer train er ticket"),
    (5, "balcony jasmine plant water", "বারান্দার বেলি গাছ পানি", "barandar beli gach pani"),
    (6, "Friday dinner phones away", "শুক্রবার খাবারের সময় ফোন", "shukrobar khabarer shomoy phone"),
    (7, "grey wool shawl evening", "ধূসর পশমি শাল সন্ধ্যা", "dushhor wool shal shondha"),
    (8, "chess flashlight power outage", "ফোনের আলোয় দাবা খেলা", "current chara daba khela"),
    (9, "station bakery cardamom buns", "স্টেশনের বেকারি এলাচ বান", "stationer bakery elach bun"),
    (10, "Sunday sheets history podcast", "রোববার চাদর পডকাস্ট", "robbar chador podcast"),
    (11, "pedestrian bridge sunset barges", "সেতুর ওপর সূর্যাস্ত নৌকা", "shetur opor shurjasto nouka"),
    (12, "lemon mint drink market", "লেবু পুদিনার শরবত", "lebu pudinar shorbot"),
    (13, "first anniversary pasta notes", "প্রথম বর্ষপূর্তি পাস্তা", "prothom anniversary pasta"),
    (14, "clinic shift soup lozenges", "ক্লিনিক গরম স্যুপ লজেন্স", "clinic gorom soup lozenge"),
    (15, "library wooden table essays", "লাইব্রেরি কাঠের টেবিল প্রবন্ধ", "library kather table article"),
    (16, "ferry railing river lanterns", "ফেরির রেলিং নদীর আলো", "ferryr railing nodir alo"),
    (17, "bus terminal rice mango pickle", "ভাত ডাল আমের আচার", "bhat dal amer achar"),
    (18, "rickshaw plastic cover rain", "রিকশার ত্রিপলে বৃষ্টি", "rickshawr cover brishti"),
    (19, "hand grinder dark roast coffee", "কফি গ্রাইন্ডার রোস্ট", "hand grinder coffee gura"),
    (20, "afternoon walks sleep week", "বিকেলের হাঁটা ঘুম", "bikeler hata ghum"),
    (21, "Sylhet tea garden winter trip", "সিলেট চা বাগান শীত", "Sylhet cha bagan shit"),
    (22, "return navy umbrella grocer", "নীল ছাতা ফেরত", "nil chata ferot"),
    (23, "banana oat pancakes walnuts", "কলা ওটস প্যানকেক আখরোট", "kola oats pancake akhrot"),
    (24, "museum black-and-white river photos", "জাদুঘর সাদা-কালো নদীর ছবি", "museum shada kalo nodir chobi"),
    (25, "fridge door grocery list", "ফ্রিজের দরজায় তালিকা", "fridge er dorjay list"),
    (26, "roof stars Orion tower", "রাতের ছাদে কালপুরুষ তারা", "rater chade tara"),
    (27, "late highway bus water door", "বাস দেরি দরজায় পানি", "bus deri dorjay pani"),
    (28, "chipped blue ceramic mug pens", "নীল মগ কলম রাখা", "nil mug desk kolom"),
    (30, "Rajshahi first sweet mango", "রাজশাহীর প্রথম মিষ্টি আম", "Rajshahir prothom mishti aam"),
]

UNANSWERABLE: list[tuple[str, str]] = [
    ("en", "scuba diving license fee in Norway"),
    ("en", "passport renewal appointment at embassy"),
    ("en", "violin recital tickets in Vienna"),
    ("en", "tax return accountant phone number"),
    ("en", "broken laptop motherboard warranty claim"),
    ("en", "snowboarding boots rental in Hokkaido"),
    ("en", "car radiator coolant flush receipt"),
    ("bn", "নরওয়েতে স্কুবা ডাইভিং প্রশিক্ষণ"),
    ("bn", "পাসপোর্ট নবায়নের সরকারি ফি"),
    ("bn", "ভিয়েনায় বেহালা অনুষ্ঠানের টিকিট"),
    ("bn", "আয়কর রিটার্ন জমা দেওয়ার শেষ তারিখ"),
    ("bn", "ল্যাপটপ মাদারবোর্ড ওয়ারেন্টি দাবি"),
    ("bn", "জাপানে স্কিইং জুতা ভাড়া"),
    ("bn", "গাড়ির রেডিয়েটর মেরামতের রসিদ"),
    ("banglish", "norway scuba diving ticket koto"),
    ("banglish", "passport renew korar fees"),
    ("banglish", "violin concert ticket vienna"),
    ("banglish", "income tax return file date"),
    ("banglish", "laptop motherboard warranty claim"),
    ("banglish", "garir radiator repair receipt"),
]


def main() -> None:
    assert len(CONCEPTS) == 80, f"Expected 80 concepts, got {len(CONCEPTS)}"
    assert len(QUERY_SPECS) == 30, f"Expected 30 query specs, got {len(QUERY_SPECS)}"
    assert len(UNANSWERABLE) == 20, f"Expected 20 unanswerable queries, got {len(UNANSWERABLE)}"

    base_date = date(2025, 3, 1)
    corpus: list[dict[str, str]] = []

    for i, (cid, en_t, en_b, bn_t, bn_b, bg_t, bg_b) in enumerate(CONCEPTS):
        table = ALLOWLIST_TABLES[i % len(ALLOWLIST_TABLES)]
        entry_date = (base_date + timedelta(days=i * 4)).isoformat()
        author = "partner_a" if i % 2 == 0 else "partner_b"

        for lang, title, body in [
            ("en", en_t, en_b),
            ("bn", bn_t, bn_b),
            ("banglish", bg_t, bg_b),
        ]:
            corpus.append(
                {
                    "id": f"{cid}_{lang}",
                    "concept_id": cid,
                    "lang": lang,
                    "source_table": table,
                    "author": author,
                    "date": entry_date,
                    "title": title,
                    "body": body,
                }
            )

    queries: list[dict[str, object]] = []
    for q_idx, (c_idx, en_q, bn_q, bg_q) in enumerate(QUERY_SPECS):
        cid = CONCEPTS[c_idx][0]
        rel = [f"{cid}_en", f"{cid}_bn", f"{cid}_banglish"]
        split = "val" if q_idx < 10 else "test"
        for lang, text in [("en", en_q), ("bn", bn_q), ("banglish", bg_q)]:
            queries.append(
                {
                    "id": f"q{q_idx + 1:02d}_{lang}",
                    "lang": lang,
                    "split": split,
                    "text": text,
                    "relevant_ids": rel,
                    "same_lang_id": f"{cid}_{lang}",
                }
            )

    unanswerable_rows: list[dict[str, str]] = []
    for idx, (lang, text) in enumerate(UNANSWERABLE):
        split = "val" if idx % 3 == 0 else "test"
        unanswerable_rows.append(
            {
                "id": f"u{idx + 1:02d}_{lang}",
                "lang": lang,
                "split": split,
                "text": text,
            }
        )

    def write_jsonl(path: Path, rows: list[dict[str, object]] | list[dict[str, str]]) -> None:
        text = "\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n"
        path.write_text(text, encoding="utf-8", newline="\n")

    write_jsonl(OUT_DIR / "corpus.jsonl", corpus)
    write_jsonl(OUT_DIR / "queries.jsonl", queries)
    write_jsonl(OUT_DIR / "unanswerable.jsonl", unanswerable_rows)

    print(
        f"Wrote {len(corpus)} corpus entries, {len(queries)} queries, "
        f"{len(unanswerable_rows)} unanswerable queries to {OUT_DIR}."
    )


if __name__ == "__main__":
    main()
