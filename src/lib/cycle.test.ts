import { describe, expect, it } from 'vitest';
import { computeCycleStatus } from './cycle';

describe('computeCycleStatus', () => {
  it('returns null when no cycle events are logged', () => {
    expect(computeCycleStatus([], false, '2026-12-14')).toBeNull();
  });

  it('defaults to a 28-day average with a single logged start date', () => {
    const result = computeCycleStatus([{ start_date: '2026-12-10' }], false, '2026-12-14');

    expect(result).toEqual({
      cycleDay: 5,
      avgLength: 28,
      activePhase: 'menstrual',
      nextEstimateDays: 24,
    });
  });

  it('sorts unsorted events and averages only gaps between 18 and 60 days', () => {
    // Sorted descending: Dec 8, Nov 10 (28d), Aug 12 (90d - ignored),
    // Aug 2 (10d - ignored), Jul 1 (32d), Jun 1 (30d) -> avg of [28, 32, 30] = 30
    const events = [
      { start_date: '2026-07-01' },
      { start_date: '2026-12-08' },
      { start_date: '2026-08-02' },
      { start_date: '2026-06-01' },
      { start_date: '2026-11-10' },
      { start_date: '2026-08-12' },
    ];

    const result = computeCycleStatus(events, false, '2026-12-14');

    expect(result).toEqual({
      cycleDay: 7,
      avgLength: 30,
      activePhase: 'follicular',
      nextEstimateDays: 24,
    });
  });

  it('limits the rolling average to the 6 most recent gaps', () => {
    // 6 most recent gaps are all 28 days; the 7th gap (May 6 -> Jun 25 = 50d) is ignored
    const events = [
      { start_date: '2026-12-10' },
      { start_date: '2026-11-12' },
      { start_date: '2026-10-15' },
      { start_date: '2026-09-17' },
      { start_date: '2026-08-20' },
      { start_date: '2026-07-23' },
      { start_date: '2026-06-25' },
      { start_date: '2026-05-06' },
    ];

    const result = computeCycleStatus(events, false, '2026-12-10');

    expect(result?.avgLength).toBe(28);
  });

  it('maps cycle day boundaries to menstrual, follicular, ovulatory, and luteal phases', () => {
    const events = [{ start_date: '2026-12-01' }]; // avgLength 28 -> ovStart 13, lutStart 16

    expect(computeCycleStatus(events, false, '2026-12-01')?.activePhase).toBe('menstrual');
    expect(computeCycleStatus(events, false, '2026-12-05')?.activePhase).toBe('menstrual');
    expect(computeCycleStatus(events, false, '2026-12-06')?.activePhase).toBe('follicular');
    expect(computeCycleStatus(events, false, '2026-12-12')?.activePhase).toBe('follicular');
    expect(computeCycleStatus(events, false, '2026-12-13')?.activePhase).toBe('ovulatory');
    expect(computeCycleStatus(events, false, '2026-12-15')?.activePhase).toBe('ovulatory');
    expect(computeCycleStatus(events, false, '2026-12-16')?.activePhase).toBe('luteal');
  });

  it('omits nextEstimateDays in irregular-cycle mode', () => {
    const result = computeCycleStatus([{ start_date: '2026-12-10' }], true, '2026-12-14');

    expect(result).toEqual({
      cycleDay: 5,
      avgLength: 28,
      activePhase: 'menstrual',
      nextEstimateDays: null,
    });
  });

  it('clamps cycleDay to 1 when the latest start date is in the future', () => {
    const result = computeCycleStatus([{ start_date: '2026-12-20' }], false, '2026-12-14');

    expect(result?.cycleDay).toBe(1);
    expect(result?.activePhase).toBe('menstrual');
  });

  it('treats cycle start dates as pure calendar dates across DST boundaries', () => {
    const result = computeCycleStatus([{ start_date: '2026-03-01' }], false, '2026-03-15');

    expect(result?.cycleDay).toBe(15);
    expect(result?.activePhase).toBe('ovulatory');
  });
});
