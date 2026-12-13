import type { PhaseKey, PhasePlaybookItem } from '../types';

export interface SparkPreset {
  key: string;
  title: string;
  subtitle: string;
  emoji: string;
  accent: string;
  showCareManual?: boolean;
}

export const SPARK_PRESETS: SparkPreset[] = [
  {
    key: 'hug',
    title: 'I need a hug',
    subtitle: 'Wrap me up, even from miles away',
    emoji: '🤍',
    accent: 'from-amber-400/30 to-rose-400/20',
  },
  {
    key: 'overwhelmed',
    title: 'Overwhelmed',
    subtitle: 'Everything feels loud — check my care guide',
    emoji: '🌙',
    accent: 'from-indigo-500/30 to-purple-500/20',
    showCareManual: true,
  },
  {
    key: 'low_battery',
    title: 'Low battery',
    subtitle: 'Quiet presence, zero pressure tonight',
    emoji: '🕯️',
    accent: 'from-violet-500/30 to-amber-500/15',
    showCareManual: true,
  },
  {
    key: 'miss_you',
    title: 'Thinking of you',
    subtitle: 'Just wanted you to feel me right now',
    emoji: '✨',
    accent: 'from-amber-300/30 to-yellow-500/20',
  },
  {
    key: 'craving',
    title: 'Craving something',
    subtitle: 'Snack emergency or comfort food alert',
    emoji: '🍫',
    accent: 'from-rose-400/25 to-amber-400/20',
  },
  {
    key: 'talk',
    title: 'Want your voice',
    subtitle: 'Call me or stay close when you are free',
    emoji: '👑',
    accent: 'from-fuchsia-500/25 to-amber-400/20',
  },
];

export const DAILY_QUESTIONS: string[] = [
  'What tiny thing did I do recently that stayed in your mind longer than I probably realize?',
  'If we could teleport anywhere together for just 4 hours tonight, where are we going?',
  'What is one way I make you feel genuinely safe?',
  'Which memory of us still makes you smile out of nowhere?',
  'When you are having a heavy week, what is the sweetest low-effort thing I can do?',
  'What song instantly reminds you of me right now?',
  'What is one dream about our future you quietly get excited about?',
  'What is something you have wanted to tell me or ask me lately, big or small?',
  'If our relationship were a late-night café, what would be on the menu?',
  'What is one habit or quirk of mine you secretly adore?',
  'When did you last feel super proud of yourself, and how can I celebrate you?',
  'What kind of date sounds heavenly to you this month?',
  'What is a compliment you love hearing from me?',
  'If we had a completely phone-free Sunday together, how would you design it?',
  'What part of our story so far feels like a movie scene to you?',
  'What is something comforting I can say when your mind is racing?',
  'What food should we hunt down together next time we go out?',
  'What is one thing you have learned about love from being with me?',
  'What small ritual should we make officially ours?',
  'If you could freeze one ordinary moment with me forever, which one would you pick?',
  'What do you notice first when you see me after being apart?',
  'What is one stress you are carrying right now that I can help lighten?',
  'What makes a regular evening feel magical to you?',
  'Which inside joke of ours deserves a spot in a museum?',
  'How do you know, deep down, that I am really listening to you?',
  'What is one new experience you want us to try together this year?',
  'What is the coziest place you imagine us curled up together?',
  'What do you love most about how the two of us talk?',
  'If you wrote a one-sentence dedication for our vault, what would it say?',
  'What is one little promise you want us to keep to each other?',
];

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyQuestionForDate(isoDate: string): string {
  let hash = 0;
  for (let i = 0; i < isoDate.length; i++) {
    hash = (hash * 31 + isoDate.charCodeAt(i)) % 100000;
  }
  return DAILY_QUESTIONS[Math.abs(hash) % DAILY_QUESTIONS.length];
}

export const DEFAULT_PHASE_PLAYBOOKS: Record<PhaseKey, PhasePlaybookItem & { label: string; daysHint: string; color: string }> = {
  menstrual: {
    label: 'Menstrual Phase',
    daysHint: 'Usually Days 1–5',
    color: 'from-rose-950/70 to-purple-950/50 border-rose-400/30',
    vibe: 'Rest, warmth, and extra softness. Starting hypothesis — edit to match her real rhythm.',
    cravings: 'Warm drinks, chocolate, cozy comfort food, heating pad',
    helps: 'Take decisions off her plate, gentle reassurance, quiet cuddles or calm check-ins',
    avoid: 'High-pressure plans, rushing, or minimizing discomfort',
  },
  follicular: {
    label: 'Follicular Phase',
    daysHint: 'Usually Days 6–13',
    color: 'from-emerald-950/50 to-purple-950/50 border-emerald-400/25',
    vibe: 'Often a lighter, fresher window — great for new ideas if her energy feels up.',
    cravings: 'Fresh cafés, fun snacks, iced coffee or trying somewhere new',
    helps: 'Playful banter, planning fun outings, daydreaming together',
    avoid: 'Assuming high energy automatically — always check her real mood first',
  },
  ovulatory: {
    label: 'Ovulatory Phase',
    daysHint: 'Usually Days 14–16',
    color: 'from-amber-950/55 to-purple-950/50 border-amber-400/35',
    vibe: 'Mid-cycle window — can be expressive, social, or romantic depending on the month.',
    cravings: 'Dressing up, special dinner spots, sweet treats',
    helps: 'Compliments, quality time, deep late-night talks, romantic effort',
    avoid: 'Over-scheduling if she is tired from work or classes',
  },
  luteal: {
    label: 'Luteal Phase',
    daysHint: 'Usually Days 17–28+',
    color: 'from-indigo-950/70 to-purple-950/60 border-violet-400/35',
    vibe: 'Winding down; some people feel more sensitive, tired, or craving reassurance in the final days.',
    cravings: 'Salty + sweet comfort snacks, tea, cozy blankets',
    helps: 'Extra patience, listening before fixing, reminding her she is deeply loved',
    avoid: 'Picking unnecessary debates, dry replies, or last-minute stressful surprises',
  },
};

export const SYMPTOM_TAGS: string[] = [
  'Cramps',
  'Low Energy',
  'Headache',
  'Bloating',
  'Tender',
  'Cravings',
  'Anxious',
  'Sensitive',
  'Poor Sleep',
  'Calm',
  'Glowing',
];

export const DEFAULT_WHEEL_OPTIONS: string[] = [
  'Cozy Café Date',
  'Late-Night Street Food',
  'Movie Marathon + Snacks',
  'Long Evening Walk',
  'Dessert Hunt',
  'Cook / Order Favorite Meal',
];
