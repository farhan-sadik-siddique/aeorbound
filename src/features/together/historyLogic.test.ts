import { describe, expect, it } from 'vitest';
import type { CouponItem } from '../../types';
import {
  buildCompassChoicePayload,
  extractCompassHistory,
  formatIsoDateInCoupleTimezone,
  resolveCompassDisplayLabel,
  splitPromisesByStatus,
} from './historyLogic';

const PROMISES: CouponItem[] = [
  {
    id: 'p1',
    couple_id: 'c1',
    created_by: 'u1',
    title: 'Cook dinner',
    description: null,
    redeemed_at: null,
    redeemed_by: null,
    created_at: '2026-12-10T10:00:00Z',
  },
  {
    id: 'p2',
    couple_id: 'c1',
    created_by: 'u2',
    title: 'Cafe walk',
    description: 'Any Sunday',
    redeemed_at: '2026-12-18T15:00:00Z',
    redeemed_by: 'u1',
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 'p3',
    couple_id: 'c1',
    created_by: 'u1',
    title: 'Movie pick',
    description: null,
    redeemed_at: '2026-12-19T20:00:00Z',
    redeemed_by: 'u2',
    created_at: '2026-12-05T10:00:00Z',
  },
];

describe('Promises and Compass history helpers', () => {
  it('splits promises into Active and Redeemed sorted newest first', () => {
    const { active, redeemed } = splitPromisesByStatus(PROMISES);
    expect(active.map((p) => p.id)).toEqual(['p1']);
    expect(redeemed.map((p) => p.id)).toEqual(['p3', 'p2']);
  });

  it('formats timestamps in the couple timezone across midnight boundaries', () => {
    // 2026-12-19T20:30:00Z is 2026-12-20 02:30 in Asia/Dhaka (+06:00)
    expect(formatIsoDateInCoupleTimezone('2026-12-19T20:30:00Z', 'Asia/Dhaka')).toBe('2026-12-20');
    expect(formatIsoDateInCoupleTimezone('2026-12-19T20:30:00Z', 'America/New_York')).toBe('2026-12-19');
  });

  it('builds valid choice_made payloads for Compass with up to 12 offered ids', () => {
    const labels = Array.from({ length: 15 }, (_, idx) => `Option ${idx + 1}`);
    const payload = buildCompassChoicePayload(labels, 'Option 3');
    expect(payload.surface).toBe('compass');
    expect(payload.offered_ids).toHaveLength(12);
    expect(payload.chosen_id).toBe('option_3');
  });

  it('extracts Compass-only choice_made history and ignores Accord events', () => {
    const history = extractCompassHistory([
      {
        id: 'e1',
        event_type: 'choice_made',
        local_date: '2026-12-18',
        occurred_at: '2026-12-18T12:00:00Z',
        payload: { surface: 'compass', offered_ids: ['cafe_date', 'movie'], chosen_id: 'cafe_date' },
      },
      {
        id: 'e2',
        event_type: 'choice_made',
        local_date: '2026-12-19',
        occurred_at: '2026-12-19T12:00:00Z',
        payload: { surface: 'accord', offered_ids: ['a', 'b'], chosen_id: 'a' },
      },
      {
        id: 'e3',
        event_type: 'choice_made',
        local_date: '2026-12-20',
        occurred_at: '2026-12-20T12:00:00Z',
        payload: { surface: 'compass', offered_ids: ['cafe_date', 'dessert_out'], chosen_id: 'dessert_out' },
      },
    ]);

    expect(history.map((h) => h.id)).toEqual(['e3', 'e1']);
    expect(resolveCompassDisplayLabel('cafe_date', ['Cafe date', 'Dessert out'])).toBe('Cafe date');
    expect(resolveCompassDisplayLabel('old_option', ['Cafe date'])).toBe('old option');
  });
});
