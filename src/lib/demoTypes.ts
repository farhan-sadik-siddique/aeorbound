export interface DemoPulsePoint {
  date: string;
  mood: number;
  energy: number;
  battery: number;
}

export interface DemoPartner {
  id: string;
  name: string;
  pulses: DemoPulsePoint[];
}

export interface DemoFixture {
  synthetic_only: boolean;
  source_seed: number;
  couple_id: string;
  timezone: string;
  anniversary_date: string;
  partners: [DemoPartner, DemoPartner];
  cycle_starts: string[];
  signal_dates: string[];
  choices: Array<{ options: string[]; chosen: string }>;
  cards: Array<{ date: string; card_id: string; liked: boolean }>;
  attunement: Array<{ date: string; correct: boolean; elapsed_days: number }>;
  timeline: Array<{ id: string; date: string; title: string; body: string }>;
  cards_deck: Array<{ id: string; title: string; prompt: string }>;
  accord_prompts: Array<{
    id: string;
    prompt: string;
    options: string[];
    partner_pick: string;
  }>;
  archive_docs: Array<{
    id: string;
    sourceTable: string;
    title: string;
    body: string;
    dateIso: string;
  }>;
}

export interface DemoInsightsSummary {
  elapsedMs: number;
  cycleForecast: {
    enoughData: boolean;
    cyclesCount: number;
    lowIso: string | null;
    highIso: string | null;
    disclaimer: string;
  };
  cardPicker: {
    observations: number;
    topReasons: string[];
    activePolicy: 'thompson' | 'random';
  };
  preferenceRanking: {
    totalChoices: number;
    leader: string | null;
    status: string;
    ranked: Array<{ id: string; score: number }>;
  };
  attunementSchedule: {
    observations: number;
    posteriorMeanDays: number;
    nextIntervalDays: number;
  };
  patternFindings: Array<{
    id: string;
    label: string;
    status: string;
    effectText: string;
  }>;
  changeDetection: {
    observations: number;
    latestRunLength: number;
    flaggedCount: number;
    summary: string;
  };
}
