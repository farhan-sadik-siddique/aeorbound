import type { Language } from '../../i18n';

export interface LocalizedPair {
  en: string;
  bn: string;
}

export interface SpectrumCard {
  id: string;
  left: LocalizedPair;
  right: LocalizedPair;
}

/**
 * Lazy-loaded bilingual EN/BN spectrum card deck for Mind-Sync Spectrum.
 * Kept outside en.ts/bn.ts so the main entry chunk stays safely below 200 KiB.
 */
export const MIND_SYNC_CARDS: ReadonlyArray<SpectrumCard> = [
  { id: 'ms01', left: { en: 'Quiet morning', bn: 'নীরব সকাল' }, right: { en: 'Lively night out', bn: 'প্রাণবন্ত রাতের আড্ডা' } },
  { id: 'ms02', left: { en: 'Comfort rewatch', bn: 'পরিচিত প্রিয় সিনেমা' }, right: { en: 'Brand new risk', bn: 'একদম নতুন ঝুঁকি' } },
  { id: 'ms03', left: { en: 'Subtle hint', bn: 'সূক্ষ্ম ইঙ্গিত' }, right: { en: 'Direct confession', bn: 'সরাসরি স্বীকারোক্তি' } },
  { id: 'ms04', left: { en: 'Underrated snack', bn: 'অবহেলিত নাস্তা' }, right: { en: 'Overhyped snack', bn: 'অতি প্রশংসিত নাস্তা' } },
  { id: 'ms05', left: { en: 'Sweet gesture', bn: 'মিষ্টি ছোট যত্ন' }, right: { en: 'Grand surprise', bn: 'বড় চমক' } },
  { id: 'ms06', left: { en: 'Rainy day indoor', bn: 'বৃষ্টির দিনে ঘরে' }, right: { en: 'Sunny day adventure', bn: 'রোদেলা দিনে ঘোরাঘুরি' } },
  { id: 'ms07', left: { en: 'Mildly awkward', bn: 'হালকা অপ্রস্তুত' }, right: { en: 'Deeply romantic', bn: 'গভীর রোমান্টিক' } },
  { id: 'ms08', left: { en: 'Easy weekend task', bn: 'সহজ ছুটির কাজ' }, right: { en: 'Avoided all week', bn: 'সারা সপ্তাহ এড়িয়ে যাওয়া কাজ' } },
  { id: 'ms09', left: { en: 'Lighthearted joke', bn: 'হালকা মজার কথা' }, right: { en: 'Heart-to-heart talk', bn: 'মন খোলা গভীর কথা' } },
  { id: 'ms10', left: { en: 'Early bird habit', bn: 'ভোরে ওঠার অভ্যাস' }, right: { en: 'Late night habit', bn: 'রাত জাগার অভ্যাস' } },
  { id: 'ms11', left: { en: 'Minimalist gift', bn: 'সাদামাটা উপহার' }, right: { en: 'Sentimental keepsake', bn: 'আবেগঘন স্মৃতিচিহ্ন' } },
  { id: 'ms12', left: { en: 'Soft melody', bn: 'কোমল সুর' }, right: { en: 'Road trip anthem', bn: 'ভ্রমণের উচ্ছ্বসিত গান' } },
  { id: 'ms13', left: { en: 'Careful planner', bn: 'সাবধানী পরিকল্পনাকারী' }, right: { en: 'Spontaneous leap', bn: 'হঠাৎ নেওয়া সিদ্ধান্ত' } },
  { id: 'ms14', left: { en: 'Cozy street food', bn: 'প্রিয় রাস্তার খাবার' }, right: { en: 'Fancy dinner table', bn: 'সাজানো ডিনার টেবিল' } },
  { id: 'ms15', left: { en: 'Tiny daily joy', bn: 'ছোট্ট দৈনন্দিন আনন্দ' }, right: { en: 'Milestone celebration', bn: 'বড় মাইলফলক উদযাপন' } },
  { id: 'ms16', left: { en: 'Calm reassurance', bn: 'শান্ত আশ্বাস' }, right: { en: 'Playful teasing', bn: 'দুষ্টুমি ভরা খুনসুটি' } },
  { id: 'ms17', left: { en: 'Forgotten memory', bn: 'প্রায় ভুলে যাওয়া স্মৃতি' }, right: { en: 'Story we retell', bn: 'বারবার বলা গল্প' } },
  { id: 'ms18', left: { en: 'Cool breeze', bn: 'শীতল বাতাস' }, right: { en: 'Warm blanket', bn: 'গরম কম্বল' } },
  { id: 'ms19', left: { en: 'Quick check-in text', bn: 'ছোট্ট খোঁজখবর মেসেজ' }, right: { en: 'Long voice call', bn: 'দীর্ঘ ভয়েস কল' } },
  { id: 'ms20', left: { en: 'Familiar café', bn: 'চেনা ক্যাফে' }, right: { en: 'Unexplored spot', bn: 'অচেনা নতুন জায়গা' } },
  { id: 'ms21', left: { en: 'Guilty pleasure', bn: 'গোপন পছন্দের অভ্যাস' }, right: { en: 'Proud favorite', bn: 'গর্বের সাথে প্রিয়' } },
  { id: 'ms22', left: { en: 'Slow Sunday', bn: 'ধীর শান্ত ছুটি' }, right: { en: 'Packed itinerary', bn: 'ব্যস্ত ভ্রমণসূচি' } },
  { id: 'ms23', left: { en: 'Head decision', bn: 'মাথা দিয়ে ভাবা সিদ্ধান্ত' }, right: { en: 'Heart decision', bn: 'মন দিয়ে নেওয়া সিদ্ধান্ত' } },
  { id: 'ms24', left: { en: 'First impression', bn: 'প্রথম ধারণা' }, right: { en: 'Who we really are', bn: 'আমাদের আসল রূপ' } },
];

export const MIND_SYNC_CARD_MAP: Readonly<Record<string, SpectrumCard>> = Object.fromEntries(
  MIND_SYNC_CARDS.map((card) => [card.id, card])
);

export const MIND_SYNC_COPY = {
  title: { en: 'Mind-Sync Spectrum', bn: 'মাইন্ড-সিঙ্ক স্পেকট্রাম' },
  roundLabel: { en: 'Round {round} of {total}', bn: 'রাউন্ড {round} / {total}' },
  teamSync: { en: 'Team sync: {score}/20', bn: 'যৌথ সিঙ্ক: {score}/২০' },
  youLabel: { en: 'You', bn: 'আপনি' },
  roleClueGiver: { en: 'You give the clue', bn: 'আপনি ইঙ্গিত দেবেন' },
  roleGuesser: { en: 'You move the dial', bn: 'আপনি ডায়াল ঘোরাবেন' },
  waitClueGiver: { en: 'Waiting for {partner} to share a clue.', bn: '{partner}-এর ইঙ্গিতের অপেক্ষায়।' },
  waitGuesser: { en: 'Waiting for {partner} to lock in the dial.', bn: '{partner}-এর ডায়াল লক করার অপেক্ষায়।' },
  targetReadout: { en: 'Hidden target: {value}', bn: 'গোপন অবস্থান: {value}' },
  guessReadout: { en: 'Your dial: {value}', bn: 'আপনার ডায়াল: {value}' },
  clueLabel: { en: 'Your clue (no numbers)', bn: 'আপনার ইঙ্গিত (সংখ্যা ছাড়াই)' },
  cluePlaceholder: { en: 'Write a short phrase matching the target spot', bn: 'লক্ষ্যটির সাথে মানানসই ছোট একটি ইঙ্গিত লিখুন' },
  sendClue: { en: 'Send clue', bn: 'ইঙ্গিত পাঠান' },
  clueFrom: { en: '{partner} clue', bn: '{partner}-এর ইঙ্গিত' },
  yourClueSent: { en: 'Your clue sent', bn: 'আপনার পাঠানো ইঙ্গিত' },
  lockGuess: { en: 'Lock in dial ({value})', bn: 'ডায়াল লক করুন ({value})' },
  dialAria: { en: 'Spectrum dial position from 0 to 100', bn: '০ থেকে ১০০ পর্যন্ত স্পেকট্রাম ডায়াল' },
  revealTitle: { en: 'Round {round} reveal', bn: 'রাউন্ড {round}-এর ফলাফল' },
  revealPoints: { en: '+{points} pts', bn: '+{points} পয়েন্ট' },
  revealTargetGuess: { en: 'Target {target} · Dial {guess} · Off by {diff}', bn: 'লক্ষ্য {target} · ডায়াল {guess} · পার্থক্য {diff}' },
  bandBullseye: { en: 'Bullseye sync (4 pts)', bn: 'একদম নিখুঁত সিঙ্ক (৪ পয়েন্ট)' },
  bandClose: { en: 'Right on wave (3 pts)', bn: 'দারুণ কাছাকাছি (৩ পয়েন্ট)' },
  bandWarm: { en: 'Warm read (2 pts)', bn: 'ভালো অনুমান (২ পয়েন্ট)' },
  bandDrift: { en: 'Close drift (1 pt)', bn: 'সামান্য দূরে (১ পয়েন্ট)' },
  bandMiss: { en: 'Missed wave (0 pts)', bn: 'এবার মিস হয়েছে (০ পয়েন্ট)' },
  historyTitle: { en: 'Round history', bn: 'রাউন্ডের ইতিহাস' },
  historyEmpty: { en: 'Completed rounds will appear here.', bn: 'শেষ হওয়া রাউন্ডগুলো এখানে দেখা যাবে।' },
  cancelConfirm: { en: 'Cancel this Mind-Sync match? Active hidden targets stay private.', bn: 'ম্যাচটি বাতিল করবেন? গোপন লক্ষ্য প্রকাশ হবে না।' },
  loadingTarget: { en: 'Loading hidden target...', bn: 'গোপন লক্ষ্য লোড হচ্ছে...' },
  targetHint: { en: 'Aim for the bright center wedge without using numbers or direction words.', bn: 'সংখ্যা বা দিকনির্দেশক শব্দ ছাড়া মাঝের উজ্জ্বল অংশটিকে বোঝানোর ইঙ্গিত দিন।' },
} as const;

export function pickMindSyncText(
  entry: LocalizedPair,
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
