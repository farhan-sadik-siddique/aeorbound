import { describe, expect, it } from 'vitest';
import golden from '../../../shared/parity/features_golden.json';
import { buildFeatureTables, type PipelineEventInput } from './features';

describe('feature pipeline parity', () => {
  it('matches the Python golden fixture identically across all four tables', () => {
    const events = golden.events as PipelineEventInput[];
    const result = buildFeatureTables(events);
    expect(result).toEqual(golden.expected);
  });

  it('returns empty tables for empty event input', () => {
    expect(buildFeatureTables([])).toEqual({
      daily_pulse: [],
      cycles: [],
      question_log: [],
      choices: [],
    });
  });

  it('computes single-day cycle_day 1 and open cycle length null', () => {
    const result = buildFeatureTables([
      {
        actor_id: 'p1',
        event_type: 'cycle_event_logged',
        schema_version: 1,
        occurred_at: '2026-04-01T08:00:00Z',
        local_date: '2026-04-01',
        payload: { kind: 'light', event_date: '2026-04-01' },
      },
      {
        actor_id: 'p1',
        event_type: 'pulse_logged',
        schema_version: 1,
        occurred_at: '2026-04-01T09:00:00Z',
        local_date: '2026-04-01',
        payload: { mood: 6, energy: 5, social_battery: 4 },
      },
    ]);

    expect(result.daily_pulse).toEqual([
      {
        person: 'p1',
        date: '2026-04-01',
        mood: 6,
        energy: 5,
        battery: 4,
        cycle_day: 1,
      },
    ]);
    expect(result.cycles).toEqual([{ person: 'p1', start: '2026-04-01', length: null }]);
  });
});
