import type { SpicyDeckLevel } from '../../types';

export interface SpicyDeckCard {
  id: string;
  level: SpicyDeckLevel;
  en: string;
  bn: string;
}

export const SPICY_LEVEL_ORDER: ReadonlyArray<SpicyDeckLevel> = ['warm', 'bold', 'deep'];

/**
 * Original, tasteful, consent-first bilingual couple prompt deck.
 * Strictly gated behind dual opt-in RLS in Postgres.
 */
export const SPICY_DECK_CARDS: ReadonlyArray<SpicyDeckCard> = [
  // Warm (6)
  {
    id: 'sp_w_01',
    level: 'warm',
    en: 'Describe one small gesture from your partner that instantly softens your mood.',
    bn: 'তোমার সঙ্গীর এমন একটি ছোট ভঙ্গি বলো যা মুহূর্তেই তোমার মন নরম করে দেয়।',
  },
  {
    id: 'sp_w_02',
    level: 'warm',
    en: 'Share your favorite unhurried evening ritual you want more of this month.',
    bn: 'এই মাসে আরও বেশি করতে চাও এমন একটি শান্ত সন্ধ্যার অভ্যাসের কথা বলো।',
  },
  {
    id: 'sp_w_03',
    level: 'warm',
    en: 'Give your partner a sincere compliment about something you noticed today.',
    bn: 'আজ খেয়াল করেছ এমন কোনো বিষয়ে তোমার সঙ্গীকে একটি আন্তরিক প্রশংসা করো।',
  },
  {
    id: 'sp_w_04',
    level: 'warm',
    en: 'Choose a song that reminds you of being close, and play twenty seconds of it.',
    bn: 'কাছাকাছি থাকার কথা মনে করিয়ে দেয় এমন একটি গান বেছে বিশ সেকেন্ড বাজাও।',
  },
  {
    id: 'sp_w_05',
    level: 'warm',
    en: 'What is one touch or hug style that feels most grounding after a long day.',
    bn: 'দীর্ঘ দিনের পর কোন ধরনের স্পর্শ বা আলিঙ্গন সবচেয়ে আরামদায়ক লাগে।',
  },
  {
    id: 'sp_w_06',
    level: 'warm',
    en: 'Recall the moment you first felt completely at ease sitting quietly together.',
    bn: 'একসাথে চুপচাপ বসে প্রথম কখন পুরোপুরি স্বস্তি লেগেছিল সেই মুহূর্তটি বলো।',
  },

  // Bold (6)
  {
    id: 'sp_b_01',
    level: 'bold',
    en: 'Share one playful date idea you have been shy to suggest out loud.',
    bn: 'মুখ ফুটে বলতে একটু লজ্জা পেয়েছ এমন একটি দুষ্টু-মিষ্টি ডেটের ধারণা বলো।',
  },
  {
    id: 'sp_b_02',
    level: 'bold',
    en: 'Tell your partner which look, outfit, or scent catches your attention fastest.',
    bn: 'তোমার সঙ্গীর কোন সাজ, পোশাক বা সুগন্ধি সবচেয়ে দ্রুত তোমার নজর কাড়ে বলো।',
  },
  {
    id: 'sp_b_03',
    level: 'bold',
    en: 'Name one new way you would love to flirt with each other over messages this week.',
    bn: 'এই সপ্তাহে মেসেজে একে অপরের সাথে খুনসুটি করার একটি নতুন উপায় বলো।',
  },
  {
    id: 'sp_b_04',
    level: 'bold',
    en: 'Whisper one appreciation or wish into your partner’s ear without interrupting the silence.',
    bn: 'নীরবতা না ভেঙে তোমার সঙ্গীর কানে ফিসফিস করে একটি ভালোলাগা বা ইচ্ছা বলো।',
  },
  {
    id: 'sp_b_05',
    level: 'bold',
    en: 'Pick a slow-dance track for the living room and hold eye contact through the chorus.',
    bn: 'ঘরের জন্য একটি ধীর গতির গান বেছে নাও এবং গানের মূল অংশে চোখে চোখ রাখো।',
  },
  {
    id: 'sp_b_06',
    level: 'bold',
    en: 'If tonight had zero chores and zero screens, how would you spend the first hour.',
    bn: 'আজ রাতে কোনো কাজ বা ফোন না থাকলে প্রথম ঘণ্টাটি কীভাবে কাটাতে চাও।',
  },

  // Deep (6)
  {
    id: 'sp_d_01',
    level: 'deep',
    en: 'What helps you feel safest when asking for closeness or saying no for the night.',
    bn: 'কাছাকাছি আসতে চাওয়ার সময় বা আজ না বলার সময় কী করলে সবচেয়ে নিরাপদ লাগে।',
  },
  {
    id: 'sp_d_02',
    level: 'deep',
    en: 'Name one desire for how we stay connected emotionally during busy seasons.',
    bn: 'ব্যস্ত সময়েও মানসিকভাবে যুক্ত থাকার জন্য তোমার একটি চাওয়ার কথা বলো।',
  },
  {
    id: 'sp_d_03',
    level: 'deep',
    en: 'Share one boundary that protects warmth and trust between you two.',
    bn: 'তোমাদের মাঝে উষ্ণতা ও আস্থা রক্ষা করে এমন একটি সীমারেখার কথা বলো।',
  },
  {
    id: 'sp_d_04',
    level: 'deep',
    en: 'When do you feel most truly seen and desired as your full self.',
    bn: 'কখন তোমার মনে হয় তোমার সঙ্গী তোমাকে পুরোপুরি দেখে এবং ভালোবাসে।',
  },
  {
    id: 'sp_d_05',
    level: 'deep',
    en: 'What unspoken tension would feel lighter if we gently named it tonight.',
    bn: 'কোন না-বলা কথাটি আজ নরমভাবে বললে দুজনেরই মন হালকা লাগবে।',
  },
  {
    id: 'sp_d_06',
    level: 'deep',
    en: 'Describe one hope for how your intimacy and friendship grow over the next year.',
    bn: 'আগামী বছরে তোমাদের ঘনিষ্ঠতা ও বন্ধুত্ব কীভাবে বাড়ুক তার একটি আশা বলো।',
  },
];

export function getSpicyCardsByLevel(level: SpicyDeckLevel): ReadonlyArray<SpicyDeckCard> {
  return SPICY_DECK_CARDS.filter((c) => c.level === level);
}

export function findSpicyCardById(cardId: string | null | undefined): SpicyDeckCard | null {
  if (!cardId) return null;
  return SPICY_DECK_CARDS.find((c) => c.id === cardId) ?? null;
}

export function pickNextSpicyCard(
  level: SpicyDeckLevel,
  drawnIds: ReadonlyArray<string>,
  seed = Math.random()
): SpicyDeckCard {
  const pool = getSpicyCardsByLevel(level);
  const drawnSet = new Set(drawnIds);
  const fresh = pool.filter((c) => !drawnSet.has(c.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, seed)) * candidates.length);
  return candidates[idx];
}
