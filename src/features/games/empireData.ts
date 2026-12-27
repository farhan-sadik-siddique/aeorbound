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
} as const satisfies Record<string, LocalizedText>;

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
