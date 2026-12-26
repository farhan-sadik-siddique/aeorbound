import { describe, expect, it } from 'vitest';
import {
  CARE_CHART_THRESHOLDS,
  binPulseByCycleDay,
  buildPulseTrendWindow,
  computeSymptomFrequencyPerWeek,
  estimatePeriodWindow,
} from './analysis';

describe('Care analysis helpers', () => {
  it('suppresses estimated period window in Irregular-Cycle Mode', () => {
    const events = [{ start_date: '2026-11-22' }, { start_date: '2026-12-20' }];
    expect(estimatePeriodWindow(events, true, '2026-12-20')).toBeNull();
    expect(estimatePeriodWindow([], false, '2026-12-20')).toBeNull();

    const est = estimatePeriodWindow(events, false, '2026-12-20');
    expect(est).not.toBeNull();
    expect(est?.avgLength).toBe(28);
    expect(est?.startIso).toBe('2027-01-15');
    expect(est?.endIso).toBe('2027-01-19');
  });

  it('requires at least 2 cycles for cycle-day binning and computes median and spread', () => {
    const single = binPulseByCycleDay(
      [{ checkin_date: '2026-12-01', mood: 6, energy: 5 }],
      [{ start_date: '2026-12-01' }]
    );
    expect(single.enoughData).toBe(false);
    expect(single.bins).toEqual([]);

    const binned = binPulseByCycleDay(
      [
        { checkin_date: '2026-11-01', mood: 4, energy: 3 },
        { checkin_date: '2026-11-29', mood: 8, energy: 7 },
      ],
      [{ start_date: '2026-11-01' }, { start_date: '2026-11-29' }]
    );
    expect(binned.enoughData).toBe(true);
    expect(binned.bins[0]).toEqual({
      cycleDay: 1,
      moodMedian: 6,
      moodMin: 4,
      moodMax: 8,
      energyMedian: 5,
      energyMin: 3,
      energyMax: 7,
      count: 2,
    });
  });

  it('computes weekly symptom frequency over the lookback window', () => {
    const freq = computeSymptomFrequencyPerWeek(
      [
        { log_date: '2026-12-18', symptoms: ['Fatigue', 'Headache'] },
        { log_date: '2026-12-11', symptoms: ['Fatigue'] },
        { log_date: '2026-10-01', symptoms: ['Old'] },
      ],
      '2026-12-20',
      4
    );
    expect(freq).toEqual([
      { label: 'Fatigue', value: 0.5 },
      { label: 'Headache', value: 0.25 },
    ]);
  });

  it('gates pulse trend window using shared/thresholds.json', () => {
    const few = buildPulseTrendWindow(
      [{ checkin_date: '2026-12-20', mood: 7, energy: 6, social_battery: 5 }],
      '2026-12-20',
      30
    );
    expect(few.enoughData).toBe(false);

    const enoughRows = Array.from(
      { length: CARE_CHART_THRESHOLDS.minPulseDaysForTrend },
      (_, idx) => ({
        checkin_date: `2026-12-${String(idx + 1).padStart(2, '0')}`,
        mood: 6,
        energy: 5,
        social_battery: 7,
      })
    );
    const enough = buildPulseTrendWindow(enoughRows, '2026-12-20', 30);
    expect(enough.enoughData).toBe(true);
    expect(enough.points).toHaveLength(CARE_CHART_THRESHOLDS.minPulseDaysForTrend);
  });
});
