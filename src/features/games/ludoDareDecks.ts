import type { Language } from '../../i18n';

export type DareMood = 'cozy' | 'playful' | 'bold';

export const DARE_MOOD_ORDER: ReadonlyArray<DareMood> = ['cozy', 'playful', 'bold'];

export const DARE_MOOD_STORAGE_KEY = 'aeorbound_ludo_dare_mood';

export interface DarePresetItem {
  id: string;
  en: string;
  bn: string;
}

/**
 * Lazy-loaded, tasteful couple dare decks grouped by intensity mood.
 * Zero explicit content; kept outside en.ts/bn.ts to protect main bundle size.
 */
export const LUDO_DARE_DECKS: Readonly<Record<DareMood, ReadonlyArray<DarePresetItem>>> = {
  cozy: [
    {
      id: 'c1',
      en: 'Make a warm cup of tea or coffee tonight',
      bn: 'আজ রাতে এক কাপ গরম চা বা কফি বানিয়ে দেওয়া',
    },
    {
      id: 'c2',
      en: 'Ten-minute phone-free walk together',
      bn: 'একসাথে ১০ মিনিট ফোন ছাড়া হাঁটা',
    },
    {
      id: 'c3',
      en: 'Leave a short sweet note in our chat',
      bn: 'আমাদের চ্যাটে একটি ছোট মিষ্টি নোট লেখা',
    },
    {
      id: 'c4',
      en: 'Pick tonight movie and set up the cozy pillows',
      bn: 'আজকের সিনেমা বেছে আরাম করে বালিশ সাজিয়ে দেওয়া',
    },
    {
      id: 'c5',
      en: 'Give a five-minute shoulder massage',
      bn: 'পাঁচ মিনিট কাঁধ মালিশ করে দেওয়া',
    },
    {
      id: 'c6',
      en: 'Queue a calm three-song playlist for tonight',
      bn: 'আজ রাতের জন্য তিনটি শান্ত গানের প্লেলিস্ট বানানো',
    },
  ],
  playful: [
    {
      id: 'p1',
      en: 'Send a dramatic ten-second voice note compliment',
      bn: 'মজার নাটকীয় ভঙ্গিতে ১০ সেকেন্ডের প্রশংসা ভয়েস নোট পাঠানো',
    },
    {
      id: 'p2',
      en: 'Sketch your partner portrait in under sixty seconds',
      bn: '৬০ সেকেন্ডের মধ্যে সঙ্গীর একটি মজার ছবি আঁকা',
    },
    {
      id: 'p3',
      en: 'Do your best impression of your partner morning voice',
      bn: 'সঙ্গীর সকালের ঘুমঘুম কণ্ঠের মজার অনুকরণ করা',
    },
    {
      id: 'p4',
      en: 'Make up a tiny three-line poem about our day',
      bn: 'আজকের দিনটা নিয়ে তিন লাইনের ছোট মজার ছড়া বলা',
    },
    {
      id: 'p5',
      en: 'Let your partner pick your snack on the next outing',
      bn: 'পরের বার বাইরে গেলে সঙ্গী যা বলবেন সেই নাস্তা নেওয়া',
    },
    {
      id: 'p6',
      en: 'Trade a silly selfie right after this turn',
      bn: 'এই চালের পরপরই একটি মজার সেলফি পাঠানো',
    },
  ],
  bold: [
    {
      id: 'b1',
      en: 'Hold quiet eye contact for thirty seconds without laughing',
      bn: 'না হেসে ৩০ সেকেন্ড নীরবে চোখে চোখ রাখা',
    },
    {
      id: 'b2',
      en: 'Slow dance together in the living room to one full song',
      bn: 'ঘরের মাঝে একটি পুরো গান জুড়ে ধীরে ধীরে নাচা',
    },
    {
      id: 'b3',
      en: 'Whisper one favorite memory and why it still sticks',
      bn: 'কানে কানে প্রিয় একটি স্মৃতি আর তার কারণ বলা',
    },
    {
      id: 'b4',
      en: 'Plan a surprise evening outing for us this week',
      bn: 'এই সপ্তাহে দুজনের জন্য একটি চমকপ্রদ সন্ধ্যার প্ল্যান করা',
    },
    {
      id: 'b5',
      en: 'Share three sincere things you admire about me right now',
      bn: 'এই মুহূর্তে আমার যে তিনটি দিক আপনার ভালো লাগে তা বলা',
    },
    {
      id: 'b6',
      en: 'Pick a brand-new cafe or spot for our next date',
      bn: 'আমাদের পরের ডেটের জন্য একদম নতুন একটি ক্যাফে বা জায়গা ঠিক করা',
    },
  ],
};

export function pickDarePresetText(item: DarePresetItem, language: Language): string {
  return language === 'bn' ? item.bn : item.en;
}

export function readSavedDareMood(): DareMood {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'cozy';
    const raw = window.localStorage.getItem(DARE_MOOD_STORAGE_KEY);
    if (raw === 'playful' || raw === 'bold' || raw === 'cozy') return raw;
    return 'cozy';
  } catch {
    return 'cozy';
  }
}

export function saveDareMood(mood: DareMood): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DARE_MOOD_STORAGE_KEY, mood);
    }
  } catch {
    // Ignore storage failures in private browsing contexts.
  }
}
