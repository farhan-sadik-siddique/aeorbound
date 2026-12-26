import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COUPLE_TIMEZONE,
  calcDaysTogether,
  checkSameDayInTimezone,
  countdownTo,
  daysUntilNextOccurrence,
  diffCalendarDays,
  diffCalendarParts,
  getTodayIsoInTimezone,
  zonedMidnightToInstant,
} from './dates';

describe('getTodayIsoInTimezone', () => {
  it('rolls over at midnight in Asia/Dhaka', () => {
    expect(
      getTodayIsoInTimezone('Asia/Dhaka', new Date('2026-12-14T17:59:59Z'))
    ).toBe('2026-12-14');
    expect(
      getTodayIsoInTimezone('Asia/Dhaka', new Date('2026-12-14T18:00:00Z'))
    ).toBe('2026-12-15');
  });

  it('rolls over at midnight in America/New_York', () => {
    expect(
      getTodayIsoInTimezone('America/New_York', new Date('2026-12-15T04:59:59Z'))
    ).toBe('2026-12-14');
    expect(
      getTodayIsoInTimezone('America/New_York', new Date('2026-12-15T05:00:00Z'))
    ).toBe('2026-12-15');
  });

  it('falls back to Asia/Dhaka when timezone is missing or invalid', () => {
    const midnightDhaka = new Date('2026-12-14T18:00:00Z');
    expect(DEFAULT_COUPLE_TIMEZONE).toBe('Asia/Dhaka');
    expect(getTodayIsoInTimezone(undefined, midnightDhaka)).toBe('2026-12-15');
    expect(getTodayIsoInTimezone('', midnightDhaka)).toBe('2026-12-15');
    expect(getTodayIsoInTimezone('Mars/Olympus_Mons', midnightDhaka)).toBe('2026-12-15');
    expect(getTodayIsoInTimezone('posix/Asia/Dhaka', midnightDhaka)).toBe('2026-12-15');
  });
});

describe('checkSameDayInTimezone', () => {
  it('returns isSameDay true before midnight and false after midnight in Asia/Dhaka', () => {
    expect(
      checkSameDayInTimezone(
        '2026-12-14',
        'Asia/Dhaka',
        new Date('2026-12-14T17:59:59Z')
      )
    ).toEqual({
      isSameDay: true,
      shownDateIso: '2026-12-14',
      currentDateIso: '2026-12-14',
    });

    expect(
      checkSameDayInTimezone(
        '2026-12-14',
        'Asia/Dhaka',
        new Date('2026-12-14T18:00:00Z')
      )
    ).toEqual({
      isSameDay: false,
      shownDateIso: '2026-12-14',
      currentDateIso: '2026-12-15',
    });
  });

  it('detects midnight rollover in America/New_York and invalid timezone fallback', () => {
    expect(
      checkSameDayInTimezone(
        '2026-12-14',
        'America/New_York',
        new Date('2026-12-15T04:59:59Z')
      ).isSameDay
    ).toBe(true);

    expect(
      checkSameDayInTimezone(
        '2026-12-14',
        'America/New_York',
        new Date('2026-12-15T05:00:00Z')
      )
    ).toEqual({
      isSameDay: false,
      shownDateIso: '2026-12-14',
      currentDateIso: '2026-12-15',
    });

    expect(
      checkSameDayInTimezone(
        '2026-12-14',
        undefined,
        new Date('2026-12-14T18:00:00Z')
      )
    ).toEqual({
      isSameDay: false,
      shownDateIso: '2026-12-14',
      currentDateIso: '2026-12-15',
    });
  });
});

describe('zonedMidnightToInstant', () => {
  it('resolves exact midnight instants in Asia/Dhaka', () => {
    expect(zonedMidnightToInstant('2026-12-15', 'Asia/Dhaka')).toBe(
      Date.parse('2026-12-14T18:00:00Z')
    );
  });

  it('handles America/New_York spring-forward on 8 March 2026', () => {
    const startMar8 = zonedMidnightToInstant('2026-03-08', 'America/New_York');
    const startMar9 = zonedMidnightToInstant('2026-03-09', 'America/New_York');
    expect(startMar8).toBe(Date.parse('2026-03-08T05:00:00Z'));
    expect(startMar9).toBe(Date.parse('2026-03-09T04:00:00Z'));
    expect((startMar9 - startMar8) / (1000 * 60 * 60)).toBe(23);
  });

  it('returns NaN for invalid date strings', () => {
    expect(Number.isNaN(zonedMidnightToInstant('2026-02-30', 'Asia/Dhaka'))).toBe(true);
    expect(Number.isNaN(zonedMidnightToInstant('not-a-date', 'Asia/Dhaka'))).toBe(true);
  });
});

describe('diffCalendarParts', () => {
  it('handles leap day 2024-02-29 to 2026-02-28 with zero negative days', () => {
    const nowMs = Date.parse('2026-02-28T06:15:30Z'); // 12:15:30 Asia/Dhaka
    expect(diffCalendarParts('2024-02-29', nowMs, 'Asia/Dhaka')).toEqual({
      years: 2,
      months: 0,
      days: 0,
      hours: 12,
      minutes: 15,
      seconds: 30,
      totalDays: 730,
      isFuture: false,
    });
  });

  it('applies the clamp rule: add years or months, then clamp day to target month end', () => {
    // 2024-02-29 + 1 year clamps to 2025-02-28
    const oneYearLater = Date.parse('2025-02-28T00:00:00Z'); // 06:00:00 Asia/Dhaka
    expect(diffCalendarParts('2024-02-29', oneYearLater, 'Asia/Dhaka')).toEqual({
      years: 1,
      months: 0,
      days: 0,
      hours: 6,
      minutes: 0,
      seconds: 0,
      totalDays: 365,
      isFuture: false,
    });

    // 2026-03-31 + 1 month clamps to 2026-04-30
    const april30 = Date.parse('2026-04-30T00:00:00Z'); // 06:00:00 Asia/Dhaka
    expect(diffCalendarParts('2026-03-31', april30, 'Asia/Dhaka')).toEqual({
      years: 0,
      months: 1,
      days: 0,
      hours: 6,
      minutes: 0,
      seconds: 0,
      totalDays: 30,
      isFuture: false,
    });
  });

  it('handles month-end 2026-01-31 plus one month and into March', () => {
    const feb27 = Date.parse('2026-02-27T00:00:00Z'); // 06:00:00 Asia/Dhaka
    expect(diffCalendarParts('2026-01-31', feb27, 'Asia/Dhaka')).toEqual({
      years: 0,
      months: 0,
      days: 27,
      hours: 6,
      minutes: 0,
      seconds: 0,
      totalDays: 27,
      isFuture: false,
    });

    const feb28 = Date.parse('2026-02-28T00:00:00Z');
    expect(diffCalendarParts('2026-01-31', feb28, 'Asia/Dhaka')).toEqual({
      years: 0,
      months: 1,
      days: 0,
      hours: 6,
      minutes: 0,
      seconds: 0,
      totalDays: 28,
      isFuture: false,
    });

    const mar1 = Date.parse('2026-03-01T00:00:00Z');
    expect(diffCalendarParts('2026-01-31', mar1, 'Asia/Dhaka')).toEqual({
      years: 0,
      months: 1,
      days: 1,
      hours: 6,
      minutes: 0,
      seconds: 0,
      totalDays: 29,
      isFuture: false,
    });
  });

  it('tracks wall-clock parts across America/New_York spring-forward', () => {
    const mar8AfternoonEdt = Date.parse('2026-03-08T16:30:45Z'); // 12:30:45 EDT
    expect(diffCalendarParts('2026-03-07', mar8AfternoonEdt, 'America/New_York')).toEqual({
      years: 0,
      months: 0,
      days: 1,
      hours: 12,
      minutes: 30,
      seconds: 45,
      totalDays: 1,
      isFuture: false,
    });
  });

  it('returns zeros when start date is exactly now or in the future', () => {
    const exactStart = zonedMidnightToInstant('2026-12-20', 'Asia/Dhaka');
    expect(diffCalendarParts('2026-12-20', exactStart, 'Asia/Dhaka')).toEqual({
      years: 0,
      months: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalDays: 0,
      isFuture: false,
    });

    expect(diffCalendarParts('2026-12-21', exactStart, 'Asia/Dhaka')).toEqual({
      years: 0,
      months: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalDays: 0,
      isFuture: true,
    });
  });
});

describe('countdownTo', () => {
  it('reaches zero at the exact instant Asia/Dhaka SQL time lock opens', () => {
    const oneSecBefore = Date.parse('2026-12-14T17:59:59Z');
    const exactUnlock = Date.parse('2026-12-14T18:00:00Z');
    const oneSecAfter = Date.parse('2026-12-14T18:00:01Z');

    expect(countdownTo('2026-12-15', oneSecBefore, 'Asia/Dhaka')).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 1,
      reached: false,
    });
    expect(getTodayIsoInTimezone('Asia/Dhaka', new Date(oneSecBefore))).toBe('2026-12-14');

    expect(countdownTo('2026-12-15', exactUnlock, 'Asia/Dhaka')).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      reached: true,
    });
    expect(getTodayIsoInTimezone('Asia/Dhaka', new Date(exactUnlock))).toBe('2026-12-15');

    expect(countdownTo('2026-12-15', oneSecAfter, 'Asia/Dhaka')).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      reached: true,
    });
  });

  it('counts real 23-hour day across America/New_York spring-forward on 8 March 2026', () => {
    const mar7MidnightEst = Date.parse('2026-03-07T05:00:00Z');
    expect(countdownTo('2026-03-09', mar7MidnightEst, 'America/New_York')).toEqual({
      days: 1,
      hours: 23,
      minutes: 0,
      seconds: 0,
      reached: false,
    });
  });

  it('rounds sub-second remainder up to avoid showing 0s before target instant', () => {
    const halfSecBefore = Date.parse('2026-12-14T17:59:59.500Z');
    expect(countdownTo('2026-12-15', halfSecBefore, 'Asia/Dhaka')).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 1,
      reached: false,
    });
  });
});

describe('diffCalendarDays and calcDaysTogether', () => {
  it('counts pure calendar days across DST transitions', () => {
    expect(diffCalendarDays('2026-03-07', '2026-03-10')).toBe(3);
    expect(diffCalendarDays('2026-10-31', '2026-11-03')).toBe(3);
  });

  it('counts inclusive days together using calendar dates', () => {
    expect(calcDaysTogether(null, '2026-12-14')).toBeNull();
    expect(calcDaysTogether('2026-12-14', '2026-12-14')).toEqual({
      days: 1,
      years: 0,
      months: 0,
    });
    expect(calcDaysTogether('2026-12-10', '2026-12-14')).toEqual({
      days: 5,
      years: 0,
      months: 0,
    });
    expect(calcDaysTogether('2026-12-20', '2026-12-14')).toEqual({
      days: 0,
      years: 0,
      months: 0,
    });
  });
});

describe('daysUntilNextOccurrence', () => {
  it('counts days remaining for a non-recurring future date', () => {
    expect(daysUntilNextOccurrence('2026-12-20', false, '2026-12-14')).toBe(6);
  });

  it('returns 0 when a non-recurring date is today', () => {
    expect(daysUntilNextOccurrence('2026-12-14', false, '2026-12-14')).toBe(0);
  });

  it('returns negative days for a non-recurring past date', () => {
    expect(daysUntilNextOccurrence('2026-12-10', false, '2026-12-14')).toBe(-4);
  });

  it('counts days until a recurring date later in the current year', () => {
    expect(daysUntilNextOccurrence('2022-12-25', true, '2026-12-14')).toBe(11);
  });

  it('returns 0 when a recurring date falls on today', () => {
    expect(daysUntilNextOccurrence('2021-12-14', true, '2026-12-14')).toBe(0);
  });

  it('wraps recurring dates that already passed this year to next year', () => {
    expect(daysUntilNextOccurrence('2023-12-10', true, '2026-12-14')).toBe(361);
    expect(daysUntilNextOccurrence('2023-01-10', true, '2026-12-14')).toBe(27);
  });

  it('does not shift across DST boundaries', () => {
    expect(daysUntilNextOccurrence('2026-03-10', false, '2026-03-07')).toBe(3);
  });
});
