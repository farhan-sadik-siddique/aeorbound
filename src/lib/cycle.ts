import { getTodayIso } from '../data/prompts';
import type { CycleEvent, PhaseKey } from '../types';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export interface CycleStatus {
  cycleDay: number;
  avgLength: number;
  activePhase: PhaseKey;
  nextEstimateDays: number | null;
}

export function computeCycleStatus(
  events: ReadonlyArray<Pick<CycleEvent, 'start_date'>>,
  irregular: boolean,
  todayIso: string = getTodayIso()
): CycleStatus | null {
  if (events.length === 0) return null;
  const sorted = [...events].sort((a, b) => b.start_date.localeCompare(a.start_date));
  const latestStart = new Date(`${sorted[0].start_date}T00:00:00`);
  const today = new Date(`${todayIso}T00:00:00`);
  const cycleDay = Math.max(
    1,
    Math.floor((today.getTime() - latestStart.getTime()) / MS_PER_DAY) + 1
  );

  // Rolling average of recent cycle gaps (18-60 days)
  const gaps: number[] = [];
  for (let i = 0; i < Math.min(sorted.length - 1, 6); i++) {
    const newer = new Date(`${sorted[i].start_date}T00:00:00`);
    const older = new Date(`${sorted[i + 1].start_date}T00:00:00`);
    const diff = Math.round((newer.getTime() - older.getTime()) / MS_PER_DAY);
    if (diff >= 18 && diff <= 60) gaps.push(diff);
  }
  const avgLength =
    gaps.length > 0 ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 28;

  const ovStart = Math.max(12, avgLength - 15);
  const lutStart = ovStart + 3;

  let activePhase: PhaseKey = 'luteal';
  if (cycleDay <= 5) activePhase = 'menstrual';
  else if (cycleDay < ovStart) activePhase = 'follicular';
  else if (cycleDay < lutStart) activePhase = 'ovulatory';
  else activePhase = 'luteal';

  const nextEstimateDays = irregular ? null : avgLength - cycleDay + 1;
  return { cycleDay, avgLength, activePhase, nextEstimateDays };
}
