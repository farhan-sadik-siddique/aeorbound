import type { PhaseKey, PhasePlaybookItem } from '../types';

export type SignalIconName =
  | 'hand-helping'
  | 'cloud-rain'
  | 'battery-low'
  | 'message-circle'
  | 'coffee'
  | 'phone';

export interface SignalPreset {
  key: string;
  title: string;
  subtitle: string;
  icon: SignalIconName;
  accent: string;
  showCareManual?: boolean;
}

export const SIGNAL_PRESETS: SignalPreset[] = [
  {
    key: 'hug',
    title: 'I need a hug',
    subtitle: 'Send me a hug from wherever you are',
    icon: 'hand-helping',
    accent: 'bg-raised border-line',
  },
  {
    key: 'overwhelmed',
    title: 'Overwhelmed',
    subtitle: 'Everything feels loud: check my care notes',
    icon: 'cloud-rain',
    accent: 'bg-raised border-accent-alt',
    showCareManual: true,
  },
  {
    key: 'low_battery',
    title: 'Low battery',
    subtitle: 'Quiet presence, zero pressure tonight',
    icon: 'battery-low',
    accent: 'bg-raised border-line',
    showCareManual: true,
  },
  {
    key: 'miss_you',
    title: 'Thinking of you',
    subtitle: 'Thinking of you right now',
    icon: 'message-circle',
    accent: 'bg-raised border-accent',
  },
  {
    key: 'craving',
    title: 'Craving something',
    subtitle: "I'm craving something comforting",
    icon: 'coffee',
    accent: 'bg-raised border-line',
  },
  {
    key: 'talk',
    title: 'Want your voice',
    subtitle: 'Call me or stay close when you are free',
    icon: 'phone',
    accent: 'bg-raised border-line',
  },
];

export const DAILY_QUESTIONS: string[] = [
  'What small thing did I do recently that stayed in your mind longer than I probably realize?',
  'If we had four free hours tonight and could go anywhere, where would you want to be?',
  'What is one way I make you feel genuinely safe?',
  'Which memory of us still makes you smile out of nowhere?',
  'When you are having a heavy week, what is one low-effort thing I can do that helps?',
  'What song instantly reminds you of me right now?',
  'What is one plan about our future you quietly look forward to?',
  'What is something you have wanted to tell me or ask me lately, big or small?',
  'What is a small routine of ours that you would miss if it stopped?',
  'What is one habit of mine that you have come to like?',
  'When did you last feel proud of yourself, and how can I mark it with you?',
  'What kind of date would you enjoy this month?',
  'What is a compliment you love hearing from me?',
  'If we had a completely phone-free Sunday together, how would you spend it?',
  'Which moment of ours so far do you remember most clearly?',
  'What is something comforting I can say when your mind is racing?',
  'What should we eat next time we go somewhere new?',
  'What is one thing you have learned about love from being with me?',
  'What small ritual should we make ours?',
  'Which ordinary moment with me would you keep if you could?',
  'What do you notice first when you see me after being apart?',
  'What is one stress you are carrying right now that I can help lighten?',
  'What makes an ordinary evening feel good to you?',
  'Which inside joke of ours still makes you laugh?',
  'How do you know, deep down, that I am really listening to you?',
  'What is one new experience you want us to try together this year?',
  'Where do you picture us spending a quiet weekend?',
  'What do you appreciate most about how the two of us talk?',
  'If you had to describe what we are building in one sentence, what would it be?',
  'What is one promise you want us to keep to each other?',
];

export function getDailyQuestionForDate(isoDate: string): string {
  let hash = 0;
  for (let i = 0; i < isoDate.length; i++) {
    hash = (hash * 31 + isoDate.charCodeAt(i)) % 100000;
  }
  return DAILY_QUESTIONS[Math.abs(hash) % DAILY_QUESTIONS.length];
}

export const DEFAULT_PHASE_PLAYBOOKS: Record<
  PhaseKey,
  PhasePlaybookItem & { label: string; daysHint: string; color: string }
> = {
  menstrual: {
    label: 'Menstrual phase',
    daysHint: 'Usually days 1 to 5',
    color: 'border-accent-alt',
    vibe: 'Rest and warmth. This is a starting guess. Edit it to match their actual rhythm.',
    cravings: 'Warm drinks, chocolate, comfort food, a heating pad',
    helps: 'Take decisions off their plate, give calm reassurance, offer quiet company or a short check-in',
    avoid: 'High-pressure plans, rushing, or minimizing discomfort',
  },
  follicular: {
    label: 'Follicular phase',
    daysHint: 'Usually days 6 to 13',
    color: 'border-line',
    vibe: 'Often a lighter window. Good for new ideas if their energy feels up.',
    cravings: 'New cafes, iced coffee, or trying somewhere different',
    helps: 'Light conversation, planning outings, making plans together',
    avoid: 'Assuming high energy automatically. Always check how the person actually feels first.',
  },
  ovulatory: {
    label: 'Ovulatory phase',
    daysHint: 'Usually days 14 to 16',
    color: 'border-accent',
    vibe: 'Mid-cycle window. Can be expressive, social, or relaxed depending on the month.',
    cravings: 'Dressing up, a good dinner out, dessert',
    helps: 'Compliments, time together, long conversations, making an effort',
    avoid: 'Over-scheduling if they are tired from work or classes',
  },
  luteal: {
    label: 'Luteal phase',
    daysHint: 'Usually days 17 to 28+',
    color: 'border-line',
    vibe: 'Winding down. Some people feel more sensitive, tired, or in need of reassurance in the final days.',
    cravings: 'Comfort snacks, tea, blankets',
    helps: 'Extra patience, listening before trying to fix things, saying clearly that you care',
    avoid: 'Picking unnecessary debates, dry replies, or last-minute stressful surprises',
  },
};

export const SYMPTOM_TAGS: string[] = [
  'Cramps',
  'Low energy',
  'Headache',
  'Bloating',
  'Tender',
  'Cravings',
  'Anxious',
  'Sensitive',
  'Poor sleep',
  'Calm',
  'Clear skin',
];

export const DEFAULT_WHEEL_OPTIONS: string[] = [
  'Cafe date',
  'Late-night street food',
  'Movie marathon and snacks',
  'Long evening walk',
  'Dessert out',
  'Cook or order a favorite meal',
];
