import { diffCalendarDays, getTodayIsoInTimezone } from './dates';
import type { CycleEvent, PhaseKey } from '../types';

export interface CycleStatus {
  cycleDay: number;
  avgLength: number;
  activePhase: PhaseKey;
  nextEstimateDays: number | null;
}

export function computeCycleStatus(
  events: ReadonlyArray<Pick<CycleEvent, 'start_date'>>,
  irregular: boolean,
  todayIso: string = getTodayIsoInTimezone()
): CycleStatus | null {
  if (events.length === 0) return null;
  const sorted = [...events].sort((a, b) => b.start_date.localeCompare(a.start_date));
  const cycleDay = Math.max(1, diffCalendarDays(sorted[0].start_date, todayIso) + 1);

  // Rolling average of recent cycle gaps (18-60 days)
  const gaps: number[] = [];
  for (let i = 0; i < Math.min(sorted.length - 1, 6); i++) {
    const diff = diffCalendarDays(sorted[i + 1].start_date, sorted[i].start_date);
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
