import thresholds from '../../../shared/thresholds.json';
import { computeCycleStatus } from '../../lib/cycle';
import { diffCalendarDays } from '../../lib/dates';
import type { CheckIn, CycleEvent, SymptomLog } from '../../types';

export const CARE_CHART_THRESHOLDS = {
  minCyclesForCycleDayChart: 2,
  minPulseDaysForTrend: thresholds.pattern_findings.min_pulse_days,
} as const;

export interface CycleDayBin {
  cycleDay: number;
  moodMedian: number;
  moodMin: number;
  moodMax: number;
  energyMedian: number;
  energyMin: number;
  energyMax: number;
  count: number;
}

function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

export function addDaysToIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(
    dt.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export interface EstimatedWindow {
  startIso: string;
  endIso: string;
  avgLength: number;
}

/**
 * Estimates the next cycle window from rolling average length.
 * Strictly returns null in Irregular-Cycle Mode or with zero logged cycles.
 */
export function estimatePeriodWindow(
  cycleEvents: ReadonlyArray<Pick<CycleEvent, 'start_date'>>,
  irregular: boolean,
  todayIso: string
): EstimatedWindow | null {
  if (irregular || cycleEvents.length === 0) return null;
  const status = computeCycleStatus(cycleEvents, false, todayIso);
  if (!status || status.nextEstimateDays === null) return null;
  const sorted = [...cycleEvents].sort((a, b) => b.start_date.localeCompare(a.start_date));
  const expectedStart = addDaysToIso(sorted[0].start_date, status.avgLength);
  return {
    startIso: addDaysToIso(expectedStart, -2),
    endIso: addDaysToIso(expectedStart, 2),
    avgLength: status.avgLength,
  };
}

export function binPulseByCycleDay(
  checkins: ReadonlyArray<Pick<CheckIn, 'checkin_date' | 'mood' | 'energy'>>,
  cycleEvents: ReadonlyArray<Pick<CycleEvent, 'start_date'>>
): { enoughData: boolean; cycleCount: number; bins: CycleDayBin[] } {
  const cycleCount = cycleEvents.length;
  if (cycleCount < CARE_CHART_THRESHOLDS.minCyclesForCycleDayChart) {
    return { enoughData: false, cycleCount, bins: [] };
  }

  const starts = [...new Set(cycleEvents.map((c) => c.start_date))].sort((a, b) =>
    a.localeCompare(b)
  );
  const buckets = new Map<number, { moods: number[]; energies: number[] }>();

  for (const ci of checkins) {
    let latest: string | null = null;
    for (const s of starts) {
      if (s <= ci.checkin_date) latest = s;
      else break;
    }
    if (!latest) continue;
    const cycleDay = diffCalendarDays(latest, ci.checkin_date) + 1;
    if (cycleDay < 1 || cycleDay > 60) continue;
    let bucket = buckets.get(cycleDay);
    if (!bucket) {
      bucket = { moods: [], energies: [] };
      buckets.set(cycleDay, bucket);
    }
    bucket.moods.push(ci.mood);
    bucket.energies.push(ci.energy);
  }

  const bins: CycleDayBin[] = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([cycleDay, b]) => ({
      cycleDay,
      moodMedian: median(b.moods),
      moodMin: Math.min(...b.moods),
      moodMax: Math.max(...b.moods),
      energyMedian: median(b.energies),
      energyMin: Math.min(...b.energies),
      energyMax: Math.max(...b.energies),
      count: b.moods.length,
    }));

  return { enoughData: bins.length > 0, cycleCount, bins };
}

export interface SymptomWeeklyCount {
  label: string;
  value: number;
}

export function computeSymptomFrequencyPerWeek(
  symptoms: ReadonlyArray<Pick<SymptomLog, 'log_date' | 'symptoms'>>,
  todayIso: string,
  lookbackWeeks: number = 4
): SymptomWeeklyCount[] {
  const startIso = addDaysToIso(todayIso, -(lookbackWeeks * 7));
  const counts = new Map<string, number>();

  for (const log of symptoms) {
    if (log.log_date < startIso || log.log_date > todayIso) continue;
    for (const tag of log.symptoms) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([label, rawCount]) => ({
      label,
      value: Number((rawCount / Math.max(1, lookbackWeeks)).toFixed(2)),
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, 8);
}

export interface PulseTrendPoint {
  date: string;
  mood: number;
  energy: number;
  battery: number;
}

export function buildPulseTrendWindow(
  checkins: ReadonlyArray<Pick<CheckIn, 'checkin_date' | 'mood' | 'energy' | 'social_battery'>>,
  todayIso: string,
  windowDays: 30 | 90
): { enoughData: boolean; points: PulseTrendPoint[] } {
  const startIso = addDaysToIso(todayIso, -(windowDays - 1));
  const byDate = new Map<string, PulseTrendPoint>();

  for (const ci of checkins) {
    if (ci.checkin_date < startIso || ci.checkin_date > todayIso) continue;
    byDate.set(ci.checkin_date, {
      date: ci.checkin_date,
      mood: ci.mood,
      energy: ci.energy,
      battery: ci.social_battery,
    });
  }

  const points = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    enoughData: points.length >= CARE_CHART_THRESHOLDS.minPulseDaysForTrend,
    points,
  };
}
