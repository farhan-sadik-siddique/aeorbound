import { describe, expect, it } from 'vitest';
import {
  computeAnniversaryBreakdown,
  formatLocalDateTimeInput,
  isValidIanaTimeZone,
  parseLocalDateTimeInTimeZone,
  resolveAnniversaryDayForYear,
} from './anniversaryMath';

describe('anniversaryMath (date-fns + @date-fns/tz)', () => {
  it('falls back cleanly to calendar days with zero fabricated clock time when relationshipStartedAt is null', () => {
    const nowMs = Date.parse('2026-12-29T18:45:12Z');
    const res = computeAnniversaryBreakdown(
      {
        anniversaryDate: '2024-06-15',
        relationshipStartedAt: null,
        timeZone: 'Asia/Dhaka',
      },
      nowMs
    );
    expect(res).not.toBeNull();
    expect(res!.hasExactStartTime).toBe(false);
    expect(res!.hours).toBeNull();
    expect(res!.minutes).toBeNull();
    expect(res!.seconds).toBeNull();
    expect(res!.years).toBe(2);
    expect(res!.months).toBe(6);
    expect(res!.totalDays).toBeGreaterThan(900);
  });

  it('applies the February 29 -> February 28 rule consistently across leap and non-leap years', () => {
    expect(resolveAnniversaryDayForYear(2, 29, 2025)).toEqual({
      month: 2,
      day: 28,
      usedFeb28Fallback: true,
    });
    expect(resolveAnniversaryDayForYear(2, 29, 2028)).toEqual({
      month: 2,
      day: 29,
      usedFeb28Fallback: false,
    });

    const nonLeap = computeAnniversaryBreakdown(
      {
        anniversaryDate: '2024-02-29',
        relationshipStartedAt: '2024-02-29T10:00:00Z',
        timeZone: 'UTC',
      },
      Date.parse('2025-02-27T10:00:00Z')
    );
    expect(nonLeap!.nextAnniversaryIso).toBe('2025-02-28');
    expect(nonLeap!.daysUntilNextAnniversary).toBe(1);
    expect(nonLeap!.usedFeb28Fallback).toBe(true);

    const leap = computeAnniversaryBreakdown(
      {
        anniversaryDate: '2024-02-29',
        relationshipStartedAt: '2024-02-29T10:00:00Z',
        timeZone: 'UTC',
      },
      Date.parse('2028-02-20T10:00:00Z')
    );
    expect(leap!.nextAnniversaryIso).toBe('2028-02-29');
    expect(leap!.daysUntilNextAnniversary).toBe(9);
    expect(leap!.usedFeb28Fallback).toBe(false);
  });

  it('produces identical results across different viewer fallback zones when couple time_zone is set', () => {
    const nowMs = Date.parse('2026-07-04T20:15:30Z');
    const shared = {
      anniversaryDate: '2023-07-04',
      relationshipStartedAt: '2023-07-04T19:00:00Z',
      timeZone: 'Asia/Dhaka',
    };
    const viewerDhaka = computeAnniversaryBreakdown(shared, nowMs, 'Asia/Dhaka');
    const viewerNewYork = computeAnniversaryBreakdown(shared, nowMs, 'America/New_York');
    const viewerTokyo = computeAnniversaryBreakdown(shared, nowMs, 'Asia/Tokyo');
    expect(viewerNewYork).toEqual(viewerDhaka);
    expect(viewerTokyo).toEqual(viewerDhaka);
  });

  it('handles DST spring-forward and fall-back boundaries cleanly in America/New_York', () => {
    // Spring forward: 2026-03-08 02:00 EST -> 03:00 EDT
    const springIso = parseLocalDateTimeInTimeZone('2026-03-08T03:30', 'America/New_York');
    expect(springIso).toBe('2026-03-08T07:30:00.000Z');
    expect(formatLocalDateTimeInput(springIso, 'America/New_York')).toBe('2026-03-08T03:30');

    const springElapsed = computeAnniversaryBreakdown(
      {
        anniversaryDate: '2025-03-08',
        relationshipStartedAt: '2025-03-08T08:30:00Z',
        timeZone: 'America/New_York',
      },
      Date.parse('2026-03-08T07:30:00Z')
    );
    expect(springElapsed!.years).toBe(1);
    expect(springElapsed!.months).toBe(0);
    expect(springElapsed!.days).toBe(0);
    expect(springElapsed!.hours).toBe(0);

    // Fall back: 2026-11-01 02:00 EDT -> 01:00 EST
    const fallIso = parseLocalDateTimeInTimeZone('2026-11-01T09:00', 'America/New_York');
    expect(fallIso).toBe('2026-11-01T14:00:00.000Z');
    expect(formatLocalDateTimeInput(fallIso, 'America/New_York')).toBe('2026-11-01T09:00');
  });

  it('validates IANA time zone strings strictly', () => {
    expect(isValidIanaTimeZone('Asia/Dhaka')).toBe(true);
    expect(isValidIanaTimeZone('America/New_York')).toBe(true);
    expect(isValidIanaTimeZone('Invalid/Zone')).toBe(false);
    expect(isValidIanaTimeZone('   ')).toBe(false);
    expect(isValidIanaTimeZone(null)).toBe(false);
  });
});
