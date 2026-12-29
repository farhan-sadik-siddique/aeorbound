import { TZDate } from '@date-fns/tz';
import { addDays, differenceInCalendarDays, isLeapYear } from 'date-fns';
import { DEFAULT_COUPLE_TIMEZONE } from '../../lib/dates';

export interface AnniversaryInput {
  /** Calendar date YYYY-MM-DD (existing couple_settings.anniversary_date). */
  anniversaryDate: string | null;
  /** Optional exact UTC ISO timestamp (couple_settings.relationship_started_at). */
  relationshipStartedAt: string | null;
  /** Couple's preferred IANA time zone (falls back to coupleTimezone / Asia/Dhaka). */
  timeZone: string | null;
}

export interface AnniversaryBreakdown {
  timeZone: string;
  hasExactStartTime: boolean;
  isFuture: boolean;
  years: number;
  months: number;
  days: number;
  hours: number | null;
  minutes: number | null;
  seconds: number | null;
  totalDays: number;
  nextAnniversaryIso: string;
  daysUntilNextAnniversary: number;
  nextMilestoneDays: number | null;
  daysUntilNextMilestone: number | null;
  /** True when Feb 29 anniversary fell on a non-leap year and resolved to Feb 28. */
  usedFeb28Fallback: boolean;
}

const DAY_MILESTONES = [100, 200, 300, 365, 500, 730, 1000, 1500, 2000, 2500, 3000, 3650, 5000] as const;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const SAFE_TZ_RE = /^[A-Za-z0-9_+\-/]{1,80}$/;

export function isValidIanaTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!SAFE_TZ_RE.test(trimmed)) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function resolveEffectiveTimeZone(
  preferredTz: string | null | undefined,
  fallbackTz: string = DEFAULT_COUPLE_TIMEZONE
): string {
  if (isValidIanaTimeZone(preferredTz)) return preferredTz.trim();
  if (isValidIanaTimeZone(fallbackTz)) return fallbackTz.trim();
  return DEFAULT_COUPLE_TIMEZONE;
}

function daysInMonth(year: number, monthOneBased: number): number {
  return new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function formatYmd(year: number, monthOneBased: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(monthOneBased)}-${pad2(day)}`;
}

/**
 * February 29 rule:
 * For a relationship starting on Feb 29, non-leap target years consistently
 * resolve the anniversary date to February 28 across elapsed-duration math
 * and upcoming-anniversary countdowns.
 */
export function resolveAnniversaryDayForYear(
  startMonthOneBased: number,
  startDay: number,
  targetYear: number
): { month: number; day: number; usedFeb28Fallback: boolean } {
  if (startMonthOneBased === 2 && startDay === 29) {
    if (!isLeapYear(new Date(Date.UTC(targetYear, 0, 1)))) {
      return { month: 2, day: 28, usedFeb28Fallback: true };
    }
    return { month: 2, day: 29, usedFeb28Fallback: false };
  }
  const maxDay = daysInMonth(targetYear, startMonthOneBased);
  return { month: startMonthOneBased, day: Math.min(startDay, maxDay), usedFeb28Fallback: false };
}

function makeTzDate(
  year: number,
  monthOneBased: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): TZDate {
  return new TZDate(year, monthOneBased - 1, day, hour, minute, second, timeZone);
}

function computeCalendarDiff(
  earlier: TZDate,
  later: TZDate,
  anchorDay: number,
  timeZone: string
): { years: number; months: number; days: number } {
  let years = later.getFullYear() - earlier.getFullYear();
  let months = later.getMonth() - earlier.getMonth();
  let days = later.getDate() - earlier.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthYear = later.getMonth() === 0 ? later.getFullYear() - 1 : later.getFullYear();
    const prevMonthOneBased = later.getMonth() === 0 ? 12 : later.getMonth();
    const clampedAnchor = Math.min(anchorDay, daysInMonth(prevMonthYear, prevMonthOneBased));
    const prevAnchor = makeTzDate(
      prevMonthYear,
      prevMonthOneBased,
      clampedAnchor,
      earlier.getHours(),
      earlier.getMinutes(),
      earlier.getSeconds(),
      timeZone
    );
    days = Math.max(0, differenceInCalendarDays(later, prevAnchor));
  }

  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return {
    years: Math.max(0, years),
    months: Math.max(0, months),
    days: Math.max(0, days),
  };
}

/**
 * Computes time-zone accurate elapsed duration and upcoming milestones inside the
 * couple's stored IANA time zone. Never fabricates clock hours/minutes/seconds when
 * `relationshipStartedAt` is null.
 */
export function computeAnniversaryBreakdown(
  input: AnniversaryInput,
  nowMs: number,
  fallbackTimeZone: string = DEFAULT_COUPLE_TIMEZONE
): AnniversaryBreakdown | null {
  const timeZone = resolveEffectiveTimeZone(input.timeZone, fallbackTimeZone);
  const nowTz = new TZDate(nowMs, timeZone);

  let startTz: TZDate | null = null;
  let hasExactStartTime = false;
  let anchorMonth = 1;
  let anchorDay = 1;

  if (input.relationshipStartedAt) {
    const parsedMs = Date.parse(input.relationshipStartedAt);
    if (Number.isFinite(parsedMs)) {
      startTz = new TZDate(parsedMs, timeZone);
      hasExactStartTime = true;
      anchorMonth = startTz.getMonth() + 1;
      anchorDay = startTz.getDate();
    }
  }

  if (!startTz && input.anniversaryDate) {
    const m = ISO_DATE_RE.exec(input.anniversaryDate.trim());
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo)) {
        startTz = makeTzDate(y, mo, d, 0, 0, 0, timeZone);
        anchorMonth = mo;
        anchorDay = d;
      }
    }
  }

  if (!startTz) return null;

  // Compare in the couple's IANA timezone (DST-safe via TZDate).
  const isFuture = hasExactStartTime
    ? startTz.getTime() > nowTz.getTime()
    : differenceInCalendarDays(startTz, nowTz) > 0;

  let earlier = isFuture ? nowTz : startTz;
  let later = isFuture ? startTz : nowTz;

  let hours: number | null = null;
  let minutes: number | null = null;
  let seconds: number | null = null;

  if (hasExactStartTime) {
    const earlierSecOfDay =
      earlier.getHours() * 3600 + earlier.getMinutes() * 60 + earlier.getSeconds();
    const laterSecOfDay =
      later.getHours() * 3600 + later.getMinutes() * 60 + later.getSeconds();
    let deltaSec = laterSecOfDay - earlierSecOfDay;
    if (deltaSec < 0) {
      deltaSec += 86400;
      later = addDays(later, -1) as TZDate;
      // Preserve TZDate instance for calendar getters in couple timezone.
      later = new TZDate(later.getTime(), timeZone);
    }
    hours = Math.floor(deltaSec / 3600);
    minutes = Math.floor((deltaSec % 3600) / 60);
    seconds = deltaSec % 60;
  }

  const { years, months, days } = computeCalendarDiff(
    earlier,
    later,
    isFuture ? nowTz.getDate() : anchorDay,
    timeZone
  );

  const totalDays = Math.abs(differenceInCalendarDays(nowTz, startTz));

  // Next anniversary date using the documented Feb 29 -> Feb 28 rule.
  const currentYear = nowTz.getFullYear();
  let targetYear = isFuture ? startTz.getFullYear() : currentYear;
  let resolved = resolveAnniversaryDayForYear(anchorMonth, anchorDay, targetYear);
  let nextAnnivTz = makeTzDate(targetYear, resolved.month, resolved.day, 0, 0, 0, timeZone);
  let daysUntilNext = differenceInCalendarDays(nextAnnivTz, makeTzDate(nowTz.getFullYear(), nowTz.getMonth() + 1, nowTz.getDate(), 0, 0, 0, timeZone));

  if (!isFuture && daysUntilNext <= 0) {
    targetYear += 1;
    resolved = resolveAnniversaryDayForYear(anchorMonth, anchorDay, targetYear);
    nextAnnivTz = makeTzDate(targetYear, resolved.month, resolved.day, 0, 0, 0, timeZone);
    daysUntilNext = differenceInCalendarDays(nextAnnivTz, makeTzDate(nowTz.getFullYear(), nowTz.getMonth() + 1, nowTz.getDate(), 0, 0, 0, timeZone));
  }

  let nextMilestoneDays: number | null = null;
  let daysUntilNextMilestone: number | null = null;
  if (!isFuture) {
    const milestone = DAY_MILESTONES.find((m) => m > totalDays) ?? null;
    if (milestone !== null) {
      nextMilestoneDays = milestone;
      daysUntilNextMilestone = milestone - totalDays;
    }
  }

  return {
    timeZone,
    hasExactStartTime,
    isFuture,
    years,
    months,
    days,
    hours,
    minutes,
    seconds,
    totalDays,
    nextAnniversaryIso: formatYmd(targetYear, resolved.month, resolved.day),
    daysUntilNextAnniversary: Math.max(0, daysUntilNext),
    nextMilestoneDays,
    daysUntilNextMilestone,
    usedFeb28Fallback: resolved.usedFeb28Fallback,
  };
}

/**
 * Formats an optional UTC ISO timestamp into `YYYY-MM-DDTHH:mm` in the chosen IANA time zone
 * for `<input type="datetime-local">`.
 */
export function formatLocalDateTimeInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const tz = resolveEffectiveTimeZone(timeZone);
  const d = new TZDate(ms, tz);
  return `${formatYmd(d.getFullYear(), d.getMonth() + 1, d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Parses a `YYYY-MM-DDTHH:mm` input string interpreted in the given IANA time zone
 * and returns a UTC ISO string suitable for Postgres `timestamptz`.
 */
export function parseLocalDateTimeInTimeZone(localValue: string, timeZone: string): string | null {
  const m = LOCAL_DATETIME_RE.exec(localValue.trim());
  if (!m) return null;
  const tz = resolveEffectiveTimeZone(timeZone);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const d = makeTzDate(year, month, day, hour, minute, second, tz);
  return new Date(d.getTime()).toISOString();
}
