import { getTodayIso } from '../data/prompts';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function daysUntilNextOccurrence(
  iso: string,
  recurring: boolean,
  todayIso: string = getTodayIso()
): number {
  const today = new Date(`${todayIso}T00:00:00`);
  const base = new Date(`${iso}T00:00:00`);
  if (!recurring) {
    return Math.ceil((base.getTime() - today.getTime()) / MS_PER_DAY);
  }
  const next = new Date(today.getFullYear(), base.getMonth(), base.getDate());
  if (next.getTime() < today.getTime()) {
    next.setFullYear(today.getFullYear() + 1);
  }
  return Math.ceil((next.getTime() - today.getTime()) / MS_PER_DAY);
}
