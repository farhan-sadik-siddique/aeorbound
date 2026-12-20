import { resolveCoupleTimezone } from '../../../lib/dates';

/** Returns the Monday (YYYY-MM-DD) of the ISO week containing dateIso. */
export function getMondayWeekStartIso(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!match) return dateIso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  const dow = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + offset);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getHourInCoupleTimezone(epochMs: number, timeZone?: string | null): number {
  const safeTz = resolveCoupleTimezone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hourCycle: 'h23',
    hour: '2-digit',
  });
  const part = formatter.formatToParts(new Date(epochMs)).find((p) => p.type === 'hour')?.value;
  const hour = Number(part ?? 0);
  return hour === 24 ? 0 : hour;
}

export function isEveningInCoupleTimezone(
  epochMs: number,
  timeZone?: string | null,
  startHour: number = 20
): boolean {
  return getHourInCoupleTimezone(epochMs, timeZone) >= startHour;
}
