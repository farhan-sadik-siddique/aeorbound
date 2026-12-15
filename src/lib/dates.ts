export const DEFAULT_COUPLE_TIMEZONE = 'Asia/Dhaka';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseCalendarDateParts(
  iso: string
): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function parseCalendarDateUtcMs(iso: string): number {
  const parts = parseCalendarDateParts(iso);
  if (!parts) return Number.NaN;
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function formatDateInTimezone(timeZone: string, now: Date): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error(`Unable to format date for timezone: ${timeZone}`);
  }
  return `${year.padStart(4, '0')}-${month}-${day}`;
}

export function resolveCoupleTimezone(timeZone?: string | null): string {
  const trimmed = timeZone?.trim();
  if (!trimmed || trimmed.startsWith('posix/') || trimmed.startsWith('right/')) {
    return DEFAULT_COUPLE_TIMEZONE;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return trimmed;
  } catch {
    return DEFAULT_COUPLE_TIMEZONE;
  }
}

export function getTodayIsoInTimezone(
  timeZone?: string | null,
  now: Date = new Date()
): string {
  const safeTimezone = resolveCoupleTimezone(timeZone);
  try {
    return formatDateInTimezone(safeTimezone, now);
  } catch {
    return formatDateInTimezone(DEFAULT_COUPLE_TIMEZONE, now);
  }
}

export interface SameDayCheckResult {
  isSameDay: boolean;
  shownDateIso: string;
  currentDateIso: string;
}

export function checkSameDayInTimezone(
  shownDateIso: string,
  timeZone?: string | null,
  now: Date = new Date()
): SameDayCheckResult {
  const currentDateIso = getTodayIsoInTimezone(timeZone, now);
  return {
    isSameDay: shownDateIso === currentDateIso,
    shownDateIso,
    currentDateIso,
  };
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  const fromMs = parseCalendarDateUtcMs(fromIso);
  const toMs = parseCalendarDateUtcMs(toIso);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return Number.NaN;
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export function calcDaysTogether(
  startIso: string | null,
  todayIso: string = getTodayIsoInTimezone()
): { days: number; years: number; months: number } | null {
  if (!startIso) return null;
  const diff = diffCalendarDays(startIso, todayIso);
  if (Number.isNaN(diff) || diff < 0) return { days: 0, years: 0, months: 0 };
  const days = diff + 1;
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return { days, years, months };
}

export function daysUntilNextOccurrence(
  iso: string,
  recurring: boolean,
  todayIso: string = getTodayIsoInTimezone()
): number {
  const today = parseCalendarDateParts(todayIso);
  const base = parseCalendarDateParts(iso);
  if (!today || !base) return Number.NaN;

  const todayMs = Date.UTC(today.year, today.month - 1, today.day);
  if (!recurring) {
    const baseMs = Date.UTC(base.year, base.month - 1, base.day);
    return Math.round((baseMs - todayMs) / MS_PER_DAY);
  }

  let nextMs = Date.UTC(today.year, base.month - 1, base.day);
  if (nextMs < todayMs) {
    nextMs = Date.UTC(today.year + 1, base.month - 1, base.day);
  }
  return Math.round((nextMs - todayMs) / MS_PER_DAY);
}
