import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COUPLE_TIMEZONE,
  calcDaysTogether,
  checkSameDayInTimezone,
  daysUntilNextOccurrence,
  diffCalendarDays,
  getTodayIsoInTimezone,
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
