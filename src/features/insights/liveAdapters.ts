import type { ConversationCard } from '../../data/cards';
import { diffCalendarDays, getTodayIsoInTimezone } from '../../lib/dates';
import type { AttunementGuessRow, EventRow } from '../../types';
import { PCG32 } from './prng';
import { fitHalfLifePosterior } from './models/attunementSchedule';
import {
  CARD_PICKER_WARMUP,
  explainCardChoice,
  fitLaplaceLogistic,
  sampleThompsonWeights,
  sigmoid,
} from './models/cardPicker';
import { fitCycleForecast } from './models/cycleForecast';

export const TARGET_RETENTION_OPTIONS = [0.7, 0.75, 0.8, 0.85] as const;
export type TargetRetentionOption = (typeof TARGET_RETENTION_OPTIONS)[number];
export const DEFAULT_TARGET_RETENTION: TargetRetentionOption = 0.8;

const TARGET_RETENTION_STORAGE_KEY = 'aeorbound_attunement_target_retention';

export function readStoredTargetRetention(): TargetRetentionOption {
  try {
    const raw = window.localStorage.getItem(TARGET_RETENTION_STORAGE_KEY);
    if (!raw) return DEFAULT_TARGET_RETENTION;
    const parsed = Number(raw);
    const match = TARGET_RETENTION_OPTIONS.find((opt) => opt === parsed);
    return match ?? DEFAULT_TARGET_RETENTION;
  } catch {
    return DEFAULT_TARGET_RETENTION;
  }
}

export function writeStoredTargetRetention(value: TargetRetentionOption): void {
  try {
    window.localStorage.setItem(TARGET_RETENTION_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage errors in private browsing or test environments.
  }
}

export interface CycleForecastRange {
  startIso: string;
  endIso: string;
  observedCycles: number;
  low80Days: number;
  high80Days: number;
}

export function computeLiveCycleForecastRange(
  cycleStarts: ReadonlyArray<string>,
  irregular: boolean,
  consentOn: boolean
): CycleForecastRange | null {
  if (!consentOn || irregular || cycleStarts.length < 4) return null;
  const sorted = [...new Set(cycleStarts)].sort();
  const lengths: number[] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const len = diffCalendarDays(sorted[i], sorted[i + 1]);
    if (len >= 10 && len <= 90) lengths.push(len);
  }
  const fit = fitCycleForecast(lengths, sorted[sorted.length - 1]);
  if (!fit.enoughData || !fit.nextStartLowIso || !fit.nextStartHighIso) return null;
  return {
    startIso: fit.nextStartLowIso,
    endIso: fit.nextStartHighIso,
    observedCycles: fit.observedCycles,
    low80Days: fit.low80Days,
    high80Days: fit.high80Days,
  };
}

function cardToFeatures(
  card: ConversationCard,
  isWeekend: boolean,
  lowEnergy: boolean,
  daysSinceShown: number
): number[] {
  return [
    1,
    card.deck === 'depth' ? 1 : 0,
    card.deck === 'comfort' ? 1 : 0,
    card.deck === 'play' ? 1 : 0,
    card.intensity - 2,
    card.tags.length > 0 ? 1 : 0,
    isWeekend ? 1 : 0,
    lowEnergy ? 1 : 0,
    Math.min(Math.max(daysSinceShown, 0), 60) / 30,
  ];
}

export interface AdaptiveCardPickResult {
  card: ConversationCard;
  policy: 'thompson_v1' | 'random';
  reasons: string[];
}

export function selectAdaptiveCard(
  pool: ReadonlyArray<ConversationCard>,
  allCardsById: ReadonlyMap<string, ConversationCard>,
  events: ReadonlyArray<Pick<EventRow, 'event_type' | 'local_date' | 'payload'>>,
  todayIso: string,
  bothConsent: boolean,
  seedMs: number
): AdaptiveCardPickResult | null {
  if (pool.length === 0) return null;

  const shownDates = new Map<string, string>();
  const chosenSet = new Set<string>();
  const latestEnergyByDate = new Map<string, number>();

  for (const ev of events) {
    const payload =
      ev.payload && typeof ev.payload === 'object' && !Array.isArray(ev.payload)
        ? (ev.payload as Record<string, unknown>)
        : {};
    if (ev.event_type === 'pulse_logged' && typeof payload.energy === 'number') {
      const prev = latestEnergyByDate.get(ev.local_date);
      latestEnergyByDate.set(
        ev.local_date,
        prev === undefined ? payload.energy : Math.min(prev, payload.energy)
      );
    } else if (ev.event_type === 'recommendation_shown' && payload.surface === 'cards') {
      if (typeof payload.item_id === 'string') {
        shownDates.set(payload.item_id, ev.local_date);
      }
    } else if (ev.event_type === 'recommendation_chosen' && payload.surface === 'cards') {
      if (typeof payload.item_id === 'string') {
        chosenSet.add(`${payload.item_id}:${ev.local_date}`);
      }
    }
  }

  const X: number[][] = [];
  const y: number[] = [];
  for (const ev of events) {
    const payload =
      ev.payload && typeof ev.payload === 'object' && !Array.isArray(ev.payload)
        ? (ev.payload as Record<string, unknown>)
        : {};
    if (ev.event_type !== 'recommendation_shown' || payload.surface !== 'cards') continue;
    const itemId = typeof payload.item_id === 'string' ? payload.item_id : '';
    const card = allCardsById.get(itemId);
    if (!card) continue;
    const [yr, mo, da] = ev.local_date.split('-').map(Number);
    const dow = new Date(Date.UTC(yr, mo - 1, da)).getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const energy = latestEnergyByDate.get(ev.local_date);
    const lowEnergy = energy !== undefined && energy <= 4;
    X.push(cardToFeatures(card, isWeekend, lowEnergy, 30));
    y.push(chosenSet.has(`${itemId}:${ev.local_date}`) ? 1 : 0);
  }

  const rng = new PCG32(Math.floor(seedMs));
  if (!bothConsent || X.length < CARD_PICKER_WARMUP) {
    return {
      card: pool[rng.nextInt(pool.length)],
      policy: 'random',
      reasons: [],
    };
  }

  const post = fitLaplaceLogistic(X, y);
  const wDraw = sampleThompsonWeights(post, rng);
  const [yr, mo, da] = todayIso.split('-').map(Number);
  const dow = new Date(Date.UTC(yr, mo - 1, da)).getUTCDay();
  const isWeekend = dow === 0 || dow === 6;
  const todayEnergy = latestEnergyByDate.get(todayIso);
  const lowEnergy = todayEnergy !== undefined && todayEnergy <= 4;

  let bestCard = pool[0];
  let bestScore = -1;
  for (const card of pool) {
    const last = shownDates.get(card.id);
    const daysSince = last ? Math.max(0, diffCalendarDays(last, todayIso)) : 60;
    const feats = cardToFeatures(card, isWeekend, lowEnergy, daysSince);
    let logit = 0;
    for (let i = 0; i < feats.length; i++) logit += feats[i] * wDraw[i];
    const score = sigmoid(logit);
    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  return {
    card: bestCard,
    policy: 'thompson_v1',
    reasons: explainCardChoice(post),
  };
}

export function isAttunementDueAdaptive(
  history: ReadonlyArray<AttunementGuessRow>,
  todayIso: string,
  coupleTimezone: string,
  targetRetention: number = DEFAULT_TARGET_RETENTION
): boolean {
  if (history.length === 0) return true;
  const sorted = [...history].sort(
    (a, b) => a.guessed_at.localeCompare(b.guessed_at) || a.round - b.round
  );
  const obs: Array<{ elapsedDays: number; correct: boolean }> = [];
  let prevDate = '';
  for (let i = 0; i < sorted.length; i++) {
    const curDate = getTodayIsoInTimezone(coupleTimezone, new Date(sorted[i].guessed_at));
    const elapsedDays =
      i === 0 ? 1 : Math.max(1, diffCalendarDays(prevDate, curDate));
    obs.push({ elapsedDays, correct: sorted[i].correct });
    prevDate = curDate;
  }
  const fit = fitHalfLifePosterior(obs, { targetRetention });
  const sinceLast = diffCalendarDays(prevDate, todayIso);
  if (Number.isNaN(sinceLast)) return true;
  return sinceLast >= fit.nextIntervalDays;
}
