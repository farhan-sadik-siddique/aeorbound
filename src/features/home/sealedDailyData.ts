import type { Language } from '../../i18n';

export interface SealedDailyPrompt {
  id: string;
  en: string;
  bn: string;
}

/**
 * Lazy-loaded bilingual EN/BN daily couple prompt deck.
 * Kept outside en.ts/bn.ts so the main entry chunk stays safely below 200 KiB.
 */
export const SEALED_DAILY_PROMPTS: ReadonlyArray<SealedDailyPrompt> = [
  { id: 'sdq01', en: 'What tiny moment from today reminded you of us?', bn: 'আজকের কোন ছোট্ট মুহূর্তে আমাদের কথা মনে পড়েছে?' },
  { id: 'sdq02', en: 'Which song would score our evening walk right now?', bn: 'এখন একসাথে হাঁটলে কোন গানটি মানাবে?' },
  { id: 'sdq03', en: 'What is one thing I do that quietly lowers your stress?', bn: 'আমার কোন কাজটি নিঃশব্দে তোমার মানসিক চাপ কমিয়ে দেয়?' },
  { id: 'sdq04', en: 'If we could share one dessert tonight, which one?', bn: 'আজ রাতে একসাথে একটি মিষ্টি খাবার বেছে নিলে কোনটা?' },
  { id: 'sdq05', en: 'What memory of us still surprises you with a smile?', bn: 'আমাদের কোন স্মৃতিটা মনে পড়লে এখনো হঠাৎ হাসি পায়?' },
  { id: 'sdq06', en: 'What is one small routine you want us to protect this month?', bn: 'এই মাসে আমাদের কোন ছোট্ট অভ্যাসটা ধরে রাখতে চাও?' },
  { id: 'sdq07', en: 'What honest compliment have you been meaning to tell me?', bn: 'আমাকে বলতে চেয়েছ কিন্তু এখনো বলোনি এমন কোন প্রশংসা আছে?' },
  { id: 'sdq08', en: 'Where would you spend two quiet phone-free hours with me?', bn: 'ফোন ছাড়া দুই ঘণ্টা শান্ত সময় কাটাতে কোথায় যেতে চাও?' },
  { id: 'sdq09', en: 'What flavor or smell immediately feels like home to you?', bn: 'কোন ঘ্রাণ বা স্বাদ পেলেই তোমার ঘরের মতো অনুভূতি হয়?' },
  { id: 'sdq10', en: 'What is something you felt proud of recently?', bn: 'সম্প্রতি নিজের কোন কাজ নিয়ে তোমার গর্ব হয়েছে?' },
  { id: 'sdq11', en: 'When do you feel most heard during our conversations?', bn: 'আমাদের কথাবার্তার সময় কখন মনে হয় আমি সত্যিই শুনছি?' },
  { id: 'sdq12', en: 'What rainy afternoon plan sounds perfect for us?', bn: 'একটি বৃষ্টির বিকেলের জন্য আমাদের সেরা পরিকল্পনা কী হবে?' },
  { id: 'sdq13', en: 'What habit of mine secretly makes you laugh?', bn: 'আমার কোন অভ্যাসটা দেখে তোমার গোপনে হাসি পায়?' },
  { id: 'sdq14', en: 'What is one worry I can help carry this week?', bn: 'এই সপ্তাহে তোমার কোন চিন্তাটা একটু ভাগ করে নিতে পারি?' },
  { id: 'sdq15', en: 'Which trip or place should stay on our bucket list?', bn: 'কোন জায়গাটা আমাদের ভ্রমণের তালিকায় সবার আগে থাকবে?' },
  { id: 'sdq16', en: 'What kind of hello makes a hard day feel softer?', bn: 'কঠিন দিনের পর কেমন করে কথা বললে মনটা হালকা হয়?' },
  { id: 'sdq17', en: 'If we cooked dinner from scratch together, what dish?', bn: 'একসাথে রান্না করলে কোন পদটি বানাতে চাইবে?' },
  { id: 'sdq18', en: 'What ordinary evening with me would you replay?', bn: 'আমার সাথে কাটানো কোন সাধারণ সন্ধ্যাটা আবার কাটাতে চাও?' },
  { id: 'sdq19', en: 'What new hobby or skill would be fun to try together?', bn: 'একসাথে নতুন কোন শখ বা দক্ষতা শেখা মজার হবে?' },
  { id: 'sdq20', en: 'What movie or show do we still need to finish together?', bn: 'কোন সিনেমা বা সিরিজটা আমাদের এখনো একসাথে শেষ করা বাকি?' },
  { id: 'sdq21', en: 'What word best describes our pace lately?', bn: 'সম্প্রতি আমাদের সময় কাটানোর ছন্দকে কোন শব্দে বোঝাবে?' },
  { id: 'sdq22', en: 'What small kindness from someone else warmed your week?', bn: 'এই সপ্তাহে অন্য কারও কোন ছোট্ট ভালো কাজ তোমার মন ছুঁয়েছে?' },
  { id: 'sdq23', en: 'What is one comfort drink you never get tired of?', bn: 'কোন পানীয়টি খেলে তোমার কখনোই একঘেয়ে লাগে না?' },
  { id: 'sdq24', en: 'When did we last handle something hard really well as a team?', bn: 'শেষ কবে আমরা একসাথে কোনো কঠিন পরিস্থিতি খুব ভালোভাবে সামলেছি?' },
  { id: 'sdq25', en: 'What detail about our first days together do you still remember?', bn: 'আমাদের শুরুর দিকের কোন ছোট্ট কথাটা এখনো মনে আছে?' },
  { id: 'sdq26', en: 'What helps you reset when your social battery hits zero?', bn: 'একেবারে ক্লান্ত লাগলে কীভাবে মনটা আবার সতেজ হয়?' },
  { id: 'sdq27', en: 'What promise should we make for the coming weekend?', bn: 'আগামী ছুটির দিনের জন্য আমরা কোন ছোট্ট প্রতিজ্ঞা করতে পারি?' },
  { id: 'sdq28', en: 'What do you think we are best at as a pair?', bn: 'জুটি হিসেবে আমাদের সবচেয়ে ভালো দিক কী বলে মনে হয়?' },
  { id: 'sdq29', en: 'What question do you wish I asked you more often?', bn: 'কোন প্রশ্নটা আমি তোমাকে আরেকটু বেশি জিজ্ঞাসা করলে ভালো লাগবে?' },
  { id: 'sdq30', en: 'What is one simple joy waiting for us tomorrow?', bn: 'আগামীকালের জন্য কোন ছোট্ট আনন্দের অপেক্ষা করছ?' },
];

export const SEALED_DAILY_COPY = {
  cardTitle: { en: 'Daily Mutual Reveal', bn: 'দৈনিক যৌথ প্রকাশ' },
  badgeLocked: { en: 'Hidden until both reply', bn: 'দুজনেই উত্তর না দেওয়া পর্যন্ত গোপন' },
  badgeRevealed: { en: 'Unlocked together', bn: 'একসাথে উন্মুক্ত হয়েছে' },
  partnerReady: {
    en: '{partner} already submitted. Send yours to unlock both answers together.',
    bn: '{partner} উত্তর জমা দিয়েছেন। দুজনের উত্তর একসাথে খুলতে আপনারটি পাঠান।',
  },
  placeholder: {
    en: 'Write your private answer (locked on the server until both submit)...',
    bn: 'আপনার উত্তর লিখুন (দুজনেই জমা না দেওয়া পর্যন্ত সার্ভারে লক থাকবে)...',
  },
  submit: { en: 'Submit & lock answer', bn: 'উত্তর জমা দিন ও লক করুন' },
  updateBeforeReveal: { en: 'Update before reveal', bn: 'প্রকাশের আগে পরিবর্তন করুন' },
  saving: { en: 'Saving...', bn: 'সংরক্ষণ হচ্ছে...' },
  waiting: {
    en: 'Saved and hidden. Waiting for {partner} to reply so both unlock together.',
    bn: 'সংরক্ষিত ও গোপন আছে। {partner}-এর উত্তরের পর একসাথে প্রকাশ হবে।',
  },
  youLabel: { en: 'You', bn: 'আপনি' },
  needPartner: { en: 'Pair with a partner to unlock daily mutual reveals.', bn: 'দৈনিক যৌথ প্রকাশের জন্য সঙ্গীর সাথে যুক্ত হোন।' },
  charLimit: { en: '{count}/600', bn: '{count}/৬০০' },
  refreshAria: { en: 'Refresh daily reveal', bn: 'দৈনিক প্রশ্ন রিফ্রেশ করুন' },
} as const;

export function getSealedDailyPromptForDate(dateIso: string): SealedDailyPrompt {
  let hash = 0;
  for (let i = 0; i < dateIso.length; i += 1) {
    hash = (hash * 31 + dateIso.charCodeAt(i)) % 100000;
  }
  return SEALED_DAILY_PROMPTS[Math.abs(hash) % SEALED_DAILY_PROMPTS.length];
}

export function pickSealedDailyText(
  entry: { en: string; bn: string },
  lang: Language,
  params?: Record<string, string | number>
): string {
  let out = entry[lang] ?? entry.en;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}
