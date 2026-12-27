import type { Language } from '../../i18n';

export interface LocalizedText {
  en: string;
  bn: string;
}

export interface EmpireTileCopy {
  name: LocalizedText;
  short: LocalizedText;
}

export interface EmpireCardCopy {
  title: LocalizedText;
  body: LocalizedText;
}

/**
 * Lazy-loaded bilingual copy for Our Little Empire tiles, cards, and UI labels.
 * Kept outside en.ts/bn.ts so the main entry chunk stays safely below 200 KiB.
 */
export const EMPIRE_TILE_COPY: Readonly<Record<number, EmpireTileCopy>> = {
  0: {
    name: { en: 'Payday Corner', bn: 'বেতন কোণ' },
    short: { en: 'Start', bn: 'শুরু' },
  },
  1: {
    name: { en: 'Chai Corner', bn: 'চায়ের কোণ' },
    short: { en: 'Chai', bn: 'চা' },
  },
  2: {
    name: { en: 'Bakery Nook', bn: 'বেকারি কোণ' },
    short: { en: 'Bake', bn: 'বেকারি' },
  },
  3: {
    name: { en: 'Match Card', bn: 'ম্যাচ কার্ড' },
    short: { en: 'Match', bn: 'ম্যাচ' },
  },
  4: {
    name: { en: 'Rainy Bookshop', bn: 'বৃষ্টির বইঘর' },
    short: { en: 'Books', bn: 'বই' },
  },
  5: {
    name: { en: 'Lantern Alley', bn: 'লণ্ঠন গলি' },
    short: { en: 'Alley', bn: 'গলি' },
  },
  6: {
    name: { en: 'Surprise Card', bn: 'চমক কার্ড' },
    short: { en: 'Surprise', bn: 'চমক' },
  },
  7: {
    name: { en: 'Tea House', bn: 'চা ঘর' },
    short: { en: 'Tea', bn: 'চা ঘর' },
  },
  8: {
    name: { en: 'Pause Garden', bn: 'বিরতি বাগান' },
    short: { en: 'Rest', bn: 'বিরতি' },
  },
  9: {
    name: { en: 'Terrace Cafe', bn: 'বারান্দা ক্যাফে' },
    short: { en: 'Cafe', bn: 'ক্যাফে' },
  },
  10: {
    name: { en: 'Match Card', bn: 'ম্যাচ কার্ড' },
    short: { en: 'Match', bn: 'ম্যাচ' },
  },
  11: {
    name: { en: 'Cinema Loft', bn: 'সিনেমা ঘর' },
    short: { en: 'Film', bn: 'সিনেমা' },
  },
  12: {
    name: { en: 'Music Room', bn: 'গানের ঘর' },
    short: { en: 'Music', bn: 'গান' },
  },
  13: {
    name: { en: 'Surprise Card', bn: 'চমক কার্ড' },
    short: { en: 'Surprise', bn: 'চমক' },
  },
  14: {
    name: { en: 'Rooftop Garden', bn: 'ছাদ বাগান' },
    short: { en: 'Roof', bn: 'ছাদ' },
  },
  15: {
    name: { en: 'Harbor Walk', bn: 'বন্দর পথ' },
    short: { en: 'Harbor', bn: 'বন্দর' },
  },
};

export const EMPIRE_CARD_COPY: Readonly<Record<string, EmpireCardCopy>> = {
  m1: {
    title: { en: 'Shared Coffee Date', bn: 'একসাথে কফির সময়' },
    body: { en: 'Both players collect 90 coins.', bn: 'দুজনেই ৯০ কয়েন পাবেন।' },
  },
  m2: {
    title: { en: 'Playlist Swap', bn: 'প্লেলিস্ট বদল' },
    body: { en: 'Collect 120 coins.', bn: '১২০ কয়েন পাবেন।' },
  },
  m3: {
    title: { en: 'Two-Person Errand', bn: 'দুজনের ছোট কাজ' },
    body: {
      en: 'Collect 100 coins and your partner collects 50.',
      bn: 'আপনি ১০০ এবং সঙ্গী ৫০ কয়েন পাবেন।',
    },
  },
  m4: {
    title: { en: 'Rainy Day Savings', bn: 'বৃষ্টির দিনের সঞ্চয়' },
    body: { en: 'Collect 140 coins.', bn: '১৪০ কয়েন পাবেন।' },
  },
  m5: {
    title: { en: 'Home-Cooked Dinner', bn: 'ঘরের রান্না করা খাবার' },
    body: { en: 'Both players collect 110 coins.', bn: 'দুজনেই ১১০ কয়েন পাবেন।' },
  },
  m6: {
    title: { en: 'Photo Walk', bn: 'ছবি তোলার হাঁটা' },
    body: {
      en: 'Move to Payday Corner and collect 200 coins.',
      bn: 'বেতন কোণে যান এবং ২০০ কয়েন নিন।',
    },
  },
  m7: {
    title: { en: 'Fresh Paint', bn: 'নতুন রঙের ছোঁয়া' },
    body: {
      en: 'Upgrade your lowest property free, or collect 100 coins.',
      bn: 'সবচেয়ে নিচু স্তরের জায়গা বিনামূল্যে উন্নত করুন, নইলে ১০০ কয়েন নিন।',
    },
  },
  m8: {
    title: { en: 'Evening Tea', bn: 'সন্ধ্যার চা' },
    body: {
      en: 'Collect 80 coins and your partner collects 40.',
      bn: 'আপনি ৮০ এবং সঙ্গী ৪০ কয়েন পাবেন।',
    },
  },
  s1: {
    title: { en: 'Coat Pocket Find', bn: 'কোটের পকেটে টাকা' },
    body: { en: 'Collect 150 coins.', bn: '১৫০ কয়েন পাবেন।' },
  },
  s2: {
    title: { en: 'Roof Leak Fix', bn: 'ছাদের ফুটো মেরামত' },
    body: { en: 'Pay 100 coins for repairs.', bn: 'মেরামতের জন্য ১০০ কয়েন দিন।' },
  },
  s3: {
    title: { en: 'Treat Your Partner', bn: 'সঙ্গীকে উপহার' },
    body: { en: 'Pay 80 coins to your partner.', bn: 'সঙ্গীকে ৮০ কয়েন দিন।' },
  },
  s4: {
    title: { en: 'Late-Night Snack Run', bn: 'রাতের নাস্তার পালা' },
    body: {
      en: 'Collect up to 80 coins from your partner.',
      bn: 'সঙ্গীর কাছ থেকে সর্বোচ্চ ৮০ কয়েন নিন।',
    },
  },
  s5: {
    title: { en: 'Shortcut to Pause Garden', bn: 'বিরতি বাগানে সংক্ষিপ্ত পথ' },
    body: {
      en: 'Move to Pause Garden and collect the tea stipend.',
      bn: 'বিরতি বাগানে যান এবং চায়ের বোনাস নিন।',
    },
  },
  s6: {
    title: { en: 'Quick Errand Pass', bn: 'দ্রুত ঘুরে আসা' },
    body: {
      en: 'Move to Payday Corner and collect 200 coins.',
      bn: 'বেতন কোণে যান এবং ২০০ কয়েন নিন।',
    },
  },
  s7: {
    title: { en: 'Market Surge', bn: 'বাজারের ভালো দিন' },
    body: {
      en: 'Collect 40 coins per owned spot, at least 60.',
      bn: 'প্রতিটি জায়গার জন্য ৪০ কয়েন নিন, কমপক্ষে ৬০।',
    },
  },
  s8: {
    title: { en: 'Maintenance Check', bn: 'রক্ষণাবেক্ষণ খরচ' },
    body: {
      en: 'Pay 30 coins per owned spot, capped at 120.',
      bn: 'প্রতিটি জায়গার জন্য ৩০ কয়েন দিন, সর্বোচ্চ ১২০।',
    },
  },
};

export const EMPIRE_COPY = {
  you: { en: 'You', bn: 'আপনি' },
  coinsLabel: { en: 'Coins', bn: 'কয়েন' },
  netWorthLabel: { en: 'Net worth', bn: 'মোট মূল্য' },
  propsLabel: { en: 'Spots', bn: 'জায়গা' },
  goalLine: {
    en: 'Goal {goal} net worth or turn {turn}/{cap}',
    bn: 'লক্ষ্য {goal} মূল্য অথবা পালা {turn}/{cap}',
  },
  rollButton: { en: 'Roll die', bn: 'ছক্কা চালুন' },
  rolling: { en: 'Rolling', bn: 'চলছে' },
  buyButton: { en: 'Buy for {amount}', bn: '{amount} কয়েনে কিনুন' },
  upgradeButton: { en: 'Upgrade to L{level} for {amount}', bn: '{amount} কয়েনে স্তর {level} করুন' },
  skipButton: { en: 'Skip', bn: 'এড়িয়ে যান' },
  decisionBuyHint: {
    en: 'You landed on {tile}. Buy it or skip.',
    bn: 'আপনি {tile}-এ থেমেছেন। কিনুন বা এড়িয়ে যান।',
  },
  decisionUpgradeHint: {
    en: 'You own {tile}. Upgrade to raise rent or skip.',
    bn: '{tile} আপনার। ভাড়া বাড়াতে উন্নত করুন বা এড়িয়ে যান।',
  },
  waitingPartnerDecision: {
    en: 'Waiting for {partner} to choose on {tile}.',
    bn: '{tile} নিয়ে {partner}-এর সিদ্ধান্তের অপেক্ষায়।',
  },
  lastRollLine: {
    en: '{actor} rolled {die} to {tile}.',
    bn: '{actor} {die} ফেলে {tile}-এ গেছেন।',
  },
  passedStartNote: {
    en: 'Passed Start for +200.',
    bn: 'শুরু পেরিয়ে +২০০ পেয়েছেন।',
  },
  legendLine: {
    en: '{me} vs {partner} · Tap any tile to inspect its deed',
    bn: '{me} বনাম {partner} · দলিল দেখতে যেকোনো ঘরে ট্যাপ করুন',
  },
  deedsDrawerTitle: { en: 'Deeds', bn: 'দলিলপত্র' },
  deedsEmpty: { en: 'No spots owned yet.', bn: 'এখনো কোনো জায়গা কেনা হয়নি।' },
  currentRentLabel: { en: 'Rent', bn: 'ভাড়া' },
  cardTapHint: { en: 'Tap to see card', bn: 'কার্ড দেখতে ট্যাপ করুন' },
  cardBackLabel: { en: 'Drawn card', bn: 'তোলা কার্ড' },
  closeCard: { en: 'Continue', bn: 'চালিয়ে যান' },
  tileBuyLine: { en: 'Price {price}', bn: 'দাম {price}' },
  tileRentLine: { en: 'Rent by tier: {r1} / {r2} / {r3}', bn: 'স্তর অনুযায়ী ভাড়া: {r1} / {r2} / {r3}' },
  tileOwnedBy: { en: 'Owned by {owner} · Tier {level}', bn: 'মালিক: {owner} · স্তর {level}' },
  tileUnowned: { en: 'Available spot', bn: 'কেনার জন্য ফাঁকা' },
  winReasonGoal: { en: 'Reached target net worth.', bn: 'লক্ষ্য মোট মূল্যে পৌঁছেছেন।' },
  winReasonBankruptcy: { en: 'Opponent ran out of coins.', bn: 'প্রতিপক্ষের কয়েন শেষ হয়েছে।' },
  winReasonTurnCap: {
    en: 'Final round reached, winner decided by net worth.',
    bn: 'শেষ পালা সম্পন্ন হয়েছে, মোট মূল্যে বিজয়ী নির্ধারিত।',
  },
  matchDeckLabel: { en: 'Match card', bn: 'ম্যাচ কার্ড' },
  surpriseDeckLabel: { en: 'Surprise card', bn: 'চমক কার্ড' },
  logTitle: { en: 'Recent turns', bn: 'সাম্প্রতিক চাল' },
  logEmpty: { en: 'Roll the die to open the board.', bn: 'বোর্ড শুরু করতে ছক্কা চালুন।' },
  logBuy: { en: '{actor} bought {tile} (-{amount}).', bn: '{actor} {tile} কিনেছেন (-{amount})।' },
  logUpgrade: {
    en: '{actor} upgraded {tile} to tier {level} (-{amount}).',
    bn: '{actor} {tile} স্তর {level} করেছেন (-{amount})।',
  },
  logRent: {
    en: '{actor} paid {amount} rent at {tile}.',
    bn: '{actor} {tile}-এ {amount} ভাড়া দিয়েছেন।',
  },
  logBankrupt: {
    en: '{actor} could not pay rent at {tile}.',
    bn: '{actor} {tile}-এর ভাড়া দিতে পারেননি।',
  },
  logStart: { en: '{actor} reached Start.', bn: '{actor} শুরু ঘরে পৌঁছেছেন।' },
  logRest: {
    en: '{actor} paused at Pause Garden (+{amount}).',
    bn: '{actor} বিরতি বাগানে থেমেছেন (+{amount})।',
  },
  logSkip: { en: '{actor} passed on {tile}.', bn: '{actor} {tile} এড়িয়ে গেছেন।' },
  logCannotAfford: {
    en: '{actor} passed {tile} (low coins).',
    bn: '{actor} কম কয়েনের জন্য {tile} ছেড়েছেন।',
  },
  logOwn: { en: '{actor} visited own {tile}.', bn: '{actor} নিজের {tile}-এ থেমেছেন।' },
  logCard: { en: '{actor} drew {card}.', bn: '{actor} {card} তুলেছেন।' },
  cancelConfirm: {
    en: 'Cancel this Our Little Empire match?',
    bn: 'আওয়ার লিটল এম্পায়ার ম্যাচটি বাতিল করবেন?',
  },
  tileAria: {
    en: '{name}',
    bn: '{name}',
  },
  districtMorning: { en: 'Morning Corner', bn: 'সকালের কোণ' },
  districtLantern: { en: 'Lantern Row', bn: 'লণ্ঠন সারি' },
  districtTerrace: { en: 'Tea & Terrace', bn: 'চা ও বারান্দা' },
  districtLoft: { en: 'Evening Loft', bn: 'সন্ধ্যার ঘর' },
  districtHarbor: { en: 'Waterfront', bn: 'বন্দর পাড়' },
  districtSpecial: { en: 'Board Corner', bn: 'বিশেষ ঘর' },
  bonusPromptLabel: { en: 'Couple prompt', bn: 'দুজনের প্রশ্ন' },
  shufflePrompt: { en: 'Next prompt', bn: 'পরের প্রশ্ন' },
} as const satisfies Record<string, LocalizedText>;

export interface EmpireCouplePrompt {
  id: string;
  deck: 'match' | 'surprise';
  kind: 'would_you_rather' | 'guess' | 'playful';
  text: LocalizedText;
}

export const EMPIRE_MATCH_PROMPTS: ReadonlyArray<EmpireCouplePrompt> = [
  {
    id: 'mp1',
    deck: 'match',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather wake up to a quiet rainy morning or a warm golden sunset walk?',
      bn: 'কোনটি বেশি পছন্দ করবেন: শান্ত বৃষ্টির সকাল, নাকি সোনালি বিকেলের হাঁটা?',
    },
  },
  {
    id: 'mp2',
    deck: 'match',
    kind: 'guess',
    text: {
      en: 'Guess which street snack your partner would pick first if we stopped right now.',
      bn: 'অনুমান করুন, এখনই থামলে আপনার সঙ্গী কোন নাস্তাটি আগে বেছে নেবেন।',
    },
  },
  {
    id: 'mp3',
    deck: 'match',
    kind: 'playful',
    text: {
      en: 'Name one tiny habit of your partner that quietly makes your whole day lighter.',
      bn: 'সঙ্গীর এমন একটি ছোট অভ্যাস বলুন যা আপনার দিনটাকে নীরবে সহজ করে দেয়।',
    },
  },
  {
    id: 'mp4',
    deck: 'match',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather cook something messy together at home or try a tiny corner cafe neither of us knows?',
      bn: 'দুজনে মিলে বাসায় রান্না করবেন, নাকি অচেনা কোনো ছোট ক্যাফেতে যাবেন?',
    },
  },
  {
    id: 'mp5',
    deck: 'match',
    kind: 'guess',
    text: {
      en: 'Guess the song your partner would play on repeat for a long evening drive.',
      bn: 'অনুমান করুন, দীর্ঘ সন্ধ্যার ভ্রমণে সঙ্গী কোন গানটি বারবার চালাবেন।',
    },
  },
  {
    id: 'mp6',
    deck: 'match',
    kind: 'playful',
    text: {
      en: 'If our week had a cozy movie title, what would you name it right now?',
      bn: 'আমাদের এই সপ্তাহের ওপর একটি মিষ্টি সিনেমার নাম দিতে হলে কী নাম দেবেন?',
    },
  },
  {
    id: 'mp7',
    deck: 'match',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather spend Sunday reading side by side or wandering through a weekend market?',
      bn: 'রবিবার পাশাপাশি বসে বই পড়বেন, নাকি কোনো সাপ্তাহিক বাজারে ঘুরে বেড়াবেন?',
    },
  },
  {
    id: 'mp8',
    deck: 'match',
    kind: 'guess',
    text: {
      en: 'Guess what your partner secretly looks forward to most every single weekend.',
      bn: 'অনুমান করুন, প্রতি সপ্তাহান্তে আপনার সঙ্গী মনে মনে কোন জিনিসটির অপেক্ষা করেন।',
    },
  },
  {
    id: 'mp9',
    deck: 'match',
    kind: 'playful',
    text: {
      en: 'Share one moment from this month that you want to replay like a favorite scene.',
      bn: 'এই মাসের এমন একটি মুহূর্ত বলুন যা পছন্দের দৃশ্যের মতো আবার দেখতে ইচ্ছে করে।',
    },
  },
  {
    id: 'mp10',
    deck: 'match',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather receive a handwritten postcard from me or a rambling late-night voice note?',
      bn: 'আমার হাতে লেখা একটি পোস্টকার্ড বেশি পছন্দ করবেন, নাকি রাতের লম্বা ভয়েস নোট?',
    },
  },
  {
    id: 'mp11',
    deck: 'match',
    kind: 'guess',
    text: {
      en: 'Guess which dessert your partner would split with you and which one they would guard.',
      bn: 'অনুমান করুন, কোন মিষ্টিটি সঙ্গী ভাগ করে নেবেন আর কোনটি একা খেতে চাইবেন।',
    },
  },
  {
    id: 'mp12',
    deck: 'match',
    kind: 'playful',
    text: {
      en: 'Pick one photo spot in our city where we still need to take a proper picture together.',
      bn: 'আমাদের শহরের এমন একটি জায়গার নাম বলুন যেখানে এখনো দুজনের ভালো ছবি তোলা বাকি।',
    },
  },
];

export const EMPIRE_SURPRISE_PROMPTS: ReadonlyArray<EmpireCouplePrompt> = [
  {
    id: 'sp1',
    deck: 'surprise',
    kind: 'playful',
    text: {
      en: 'Give your partner a three-word compliment about the way they smile or laugh.',
      bn: 'সঙ্গীর হাসি নিয়ে মাত্র তিনটি শব্দে একটি সুন্দর প্রশংসা করুন।',
    },
  },
  {
    id: 'sp2',
    deck: 'surprise',
    kind: 'guess',
    text: {
      en: 'Guess what drink order your partner is secretly craving right this minute.',
      bn: 'অনুমান করুন, ঠিক এই মুহূর্তে আপনার সঙ্গীর কোন পানীয় খেতে ইচ্ছে করছে।',
    },
  },
  {
    id: 'sp3',
    deck: 'surprise',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather take a surprise rooftop tea break or a spontaneous midnight ice cream run?',
      bn: 'হঠাৎ ছাদে চায়ের আড্ডা বেশি ভালো লাগবে, নাকি মাঝরাতে আইসক্রিম আনতে যাওয়া?',
    },
  },
  {
    id: 'sp4',
    deck: 'surprise',
    kind: 'playful',
    text: {
      en: 'Pick a tiny errand you can gladly take off your partner plate before tomorrow evening.',
      bn: 'কাল সন্ধ্যার আগে সঙ্গীর কোন ছোট কাজটি আপনি খুশি মনে নিজে করে দেবেন বলুন।',
    },
  },
  {
    id: 'sp5',
    deck: 'surprise',
    kind: 'guess',
    text: {
      en: 'Guess which outfit color makes your partner feel the most confident.',
      bn: 'অনুমান করুন, কোন রঙের পোশাকে আপনার সঙ্গী সবচেয়ে আত্মবিশ্বাসী বোধ করেন।',
    },
  },
  {
    id: 'sp6',
    deck: 'surprise',
    kind: 'playful',
    text: {
      en: 'Trade one funny childhood story neither of you has told in a long time.',
      bn: 'ছোটবেলার এমন একটি মজার গল্প বলুন যা অনেকদিন বলা হয়নি।',
    },
  },
  {
    id: 'sp7',
    deck: 'surprise',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather plan a calm coastal weekend or a busy food-crawl weekend?',
      bn: 'শান্ত সমুদ্রতীরের ছুটি বেশি পছন্দ করবেন, নাকি নানা খাবারের খোঁজে ঘুরে বেড়ানো?',
    },
  },
  {
    id: 'sp8',
    deck: 'surprise',
    kind: 'playful',
    text: {
      en: 'Whisper one playful wish for our next date night before continuing your turn.',
      bn: 'পরের চালের আগে আমাদের পরের ডেট নাইটের জন্য একটি মজার ইচ্ছার কথা বলুন।',
    },
  },
  {
    id: 'sp9',
    deck: 'surprise',
    kind: 'guess',
    text: {
      en: 'Guess which movie genre your partner would actually choose on a sleepy Friday night.',
      bn: 'অনুমান করুন, ঘুম ঘুম শুক্রবারের রাতে সঙ্গী আসলেই কোন ধরনের সিনেমা বেছে নেবেন।',
    },
  },
  {
    id: 'sp10',
    deck: 'surprise',
    kind: 'playful',
    text: {
      en: 'Tell your partner the very first small detail you noticed about them when you met.',
      bn: 'প্রথম দেখায় সঙ্গীর কোন ছোট বিষয়টি আপনার চোখে পড়েছিল তা বলুন।',
    },
  },
  {
    id: 'sp11',
    deck: 'surprise',
    kind: 'would_you_rather',
    text: {
      en: 'Would you rather get a slow ten-minute back rub or ten uninterrupted minutes of phone-free talking?',
      bn: 'দশ মিনিটের আরামদায়ক পিঠ মালিশ নেবেন, নাকি ফোন ছাড়া দশ মিনিট মন খুলে গল্প?',
    },
  },
  {
    id: 'sp12',
    deck: 'surprise',
    kind: 'playful',
    text: {
      en: 'Name one new cozy ritual we should start doing together next week.',
      bn: 'আগামী সপ্তাহ থেকে একসাথে শুরু করার মতো একটি নতুন ছোট অভ্যাস বলুন।',
    },
  },
];

export function pickEmpireBonusPrompt(
  deck: 'match' | 'surprise',
  seedKey: string,
  offset = 0
): EmpireCouplePrompt {
  const pool = deck === 'match' ? EMPIRE_MATCH_PROMPTS : EMPIRE_SURPRISE_PROMPTS;
  let hash = 0;
  for (let i = 0; i < seedKey.length; i += 1) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  const index = (hash + Math.max(0, offset)) % pool.length;
  return pool[index];
}

export function pickEmpireText(
  entry: LocalizedText,
  language: Language,
  params?: Record<string, string | number>
): string {
  const raw = language === 'bn' ? entry.bn : entry.en;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match
  );
}
