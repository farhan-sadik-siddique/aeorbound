export const DEFAULT_COUPLE_TIMEZONE = 'Asia/Dhaka';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const MS_PER_SECOND = 1000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

interface ZonedDateTimeParts extends CalendarDateParts {
  hour: number;
  minute: number;
  second: number;
}

function parseCalendarDateParts(iso: string): CalendarDateParts | null {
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

function formatIsoParts(parts: CalendarDateParts): string {
  const y = String(parts.year).padStart(4, '0');
  const m = String(parts.month).padStart(2, '0');
  const d = String(parts.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseCalendarDateUtcMs(iso: string): number {
  const parts = parseCalendarDateParts(iso);
  if (!parts) return Number.NaN;
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Calendar arithmetic rule: add the whole number of years or months first,
 * then clamp the day of month to the last valid day of the target month
 * (for example: 2024-02-29 + 1 year = 2025-02-28; 2026-01-31 + 1 month = 2026-02-28).
 */
function addCalendarMonthsClamped(
  base: CalendarDateParts,
  totalMonths: number
): CalendarDateParts {
  const zeroBasedMonth = base.month - 1 + totalMonths;
  const year = base.year + Math.floor(zeroBasedMonth / 12);
  const month = ((zeroBasedMonth % 12) + 12) % 12 + 1;
  const day = Math.min(base.day, daysInMonth(year, month));
  return { year, month, day };
}

function compareDateParts(a: CalendarDateParts, b: CalendarDateParts): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

function getZonedDateTimeParts(epochMs: number, timeZone: string): ZonedDateTimeParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(epochMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((p) => p.type === type)?.value;
    if (raw === undefined) {
      throw new Error(`Unable to format ${type} for timezone: ${timeZone}`);
    }
    return Number(raw);
  };
  const hourRaw = read('hour');
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: read('minute'),
    second: read('second'),
  };
}

function getTimeZoneOffsetMs(epochMs: number, timeZone: string): number {
  const zoned = getZonedDateTimeParts(epochMs, timeZone);
  const asUtcMs = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second
  );
  const flooredEpochMs = Math.floor(epochMs / MS_PER_SECOND) * MS_PER_SECOND;
  return asUtcMs - flooredEpochMs;
}

function formatDateInTimezone(timeZone: string, now: Date): string {
  const parts = getZonedDateTimeParts(now.getTime(), timeZone);
  return formatIsoParts(parts);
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

/**
 * Returns the exact UTC epoch millisecond instant of 00:00:00 on dateIso
 * in the given IANA timezone, handling daylight-saving transitions via Intl.
 */
export function zonedMidnightToInstant(
  dateIso: string,
  timeZone?: string | null
): number {
  const target = parseCalendarDateParts(dateIso);
  if (!target) return Number.NaN;

  const safeTz = resolveCoupleTimezone(timeZone);
  const utcGuess = Date.UTC(target.year, target.month - 1, target.day, 0, 0, 0);
  const offset1 = getTimeZoneOffsetMs(utcGuess, safeTz);
  const candidate1 = utcGuess - offset1;
  const offset2 = getTimeZoneOffsetMs(candidate1, safeTz);
  const candidate2 = utcGuess - offset2;

  if (candidate1 === candidate2) {
    return candidate1;
  }

  const check2 = getZonedDateTimeParts(candidate2, safeTz);
  if (
    compareDateParts(check2, target) === 0 &&
    check2.hour === 0 &&
    check2.minute === 0 &&
    check2.second === 0
  ) {
    return candidate2;
  }

  const check1 = getZonedDateTimeParts(candidate1, safeTz);
  if (
    compareDateParts(check1, target) === 0 &&
    check1.hour === 0 &&
    check1.minute === 0 &&
    check1.second === 0
  ) {
    return candidate1;
  }

  return candidate2;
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

export interface CalendarDiffParts {
  years: number;
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalDays: number;
  isFuture: boolean;
}

/**
 * Elapsed calendar years, months, days, hours, minutes, and seconds from
 * 00:00 on startIso in the couple timezone up to nowMs.
 * Calendar rule: add years or months, then clamp the day to the last day of
 * the target month (so leap days and month-ends never yield negative days).
 */
export function diffCalendarParts(
  startIso: string,
  nowMs: number,
  timeZone?: string | null
): CalendarDiffParts {
  const start = parseCalendarDateParts(startIso);
  if (!start || !Number.isFinite(nowMs)) {
    return {
      years: 0,
      months: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalDays: 0,
      isFuture: false,
    };
  }

  const safeTz = resolveCoupleTimezone(timeZone);
  const startInstant = zonedMidnightToInstant(startIso, safeTz);
  if (nowMs < startInstant) {
    return {
      years: 0,
      months: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalDays: 0,
      isFuture: true,
    };
  }

  const nowParts = getZonedDateTimeParts(nowMs, safeTz);
  const nowDate: CalendarDateParts = {
    year: nowParts.year,
    month: nowParts.month,
    day: nowParts.day,
  };

  let rawMonths = (nowDate.year - start.year) * 12 + (nowDate.month - start.month);
  let anchor = addCalendarMonthsClamped(start, rawMonths);
  if (compareDateParts(anchor, nowDate) > 0) {
    rawMonths -= 1;
    anchor = addCalendarMonthsClamped(start, rawMonths);
  }

  const safeMonths = Math.max(0, rawMonths);
  const years = Math.floor(safeMonths / 12);
  const months = safeMonths % 12;
  const days = Math.max(0, diffCalendarDays(formatIsoParts(anchor), formatIsoParts(nowDate)));
  const totalDays = Math.max(0, diffCalendarDays(formatIsoParts(start), formatIsoParts(nowDate)));

  return {
    years,
    months,
    days,
    hours: nowParts.hour,
    minutes: nowParts.minute,
    seconds: nowParts.second,
    totalDays,
    isFuture: false,
  };
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  reached: boolean;
}

/**
 * Remaining days, hours, minutes, and seconds from nowMs until 00:00 on
 * targetIso in the couple timezone.
 */
export function countdownTo(
  targetIso: string,
  nowMs: number,
  timeZone?: string | null
): CountdownParts {
  const targetInstant = zonedMidnightToInstant(targetIso, timeZone);
  if (Number.isNaN(targetInstant) || !Number.isFinite(nowMs)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, reached: true };
  }

  const remainingMs = targetInstant - nowMs;
  if (remainingMs <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, reached: true };
  }

  const totalSeconds = Math.ceil(remainingMs / MS_PER_SECOND);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return { days, hours, minutes, seconds, reached: false };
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

export function getNextOccurrenceIso(
  iso: string,
  recurring: boolean,
  todayIso: string = getTodayIsoInTimezone()
): string | null {
  const today = parseCalendarDateParts(todayIso);
  const base = parseCalendarDateParts(iso);
  if (!today || !base) return null;

  if (!recurring) {
    return formatIsoParts(base);
  }

  let candidate: CalendarDateParts = {
    year: today.year,
    month: base.month,
    day: Math.min(base.day, daysInMonth(today.year, base.month)),
  };
  if (compareDateParts(candidate, today) < 0) {
    const nextYear = today.year + 1;
    candidate = {
      year: nextYear,
      month: base.month,
      day: Math.min(base.day, daysInMonth(nextYear, base.month)),
    };
  }
  return formatIsoParts(candidate);
}

export function daysUntilNextOccurrence(
  iso: string,
  recurring: boolean,
  todayIso: string = getTodayIsoInTimezone()
): number {
  const nextIso = getNextOccurrenceIso(iso, recurring, todayIso);
  if (!nextIso) return Number.NaN;
  return diffCalendarDays(todayIso, nextIso);
}

export function padTwo(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}
