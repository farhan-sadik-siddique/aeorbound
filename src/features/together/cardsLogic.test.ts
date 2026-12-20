import { describe, expect, it } from 'vitest';
import type { ConversationCard } from '../../data/cards';
import {
  CARD_NO_REPEAT_DAYS,
  filterEligibleCards,
  getRecentlyDrawnCardIds,
  pickRandomCard,
} from './cardsLogic';

const SAMPLE_CARDS: ConversationCard[] = [
  { id: 'd001', deck: 'depth', text: 'First depth prompt for testing.', intensity: 1, tags: ['reflection'] },
  { id: 'd002', deck: 'depth', text: 'Second depth prompt for testing.', intensity: 2, tags: ['values'] },
  { id: 'c001', deck: 'comfort', text: 'First comfort prompt for testing.', intensity: 1, tags: ['rest'] },
];

describe('conversation cards 60-day no-repeat logic', () => {
  it('blocks cards drawn fewer than 60 calendar days ago and allows cards at 60 days', () => {
    const blocked = getRecentlyDrawnCardIds(
      [
        { card_id: 'd001', deck: 'depth', local_date: '2026-10-22', occurred_at: '2026-10-22T12:00:00Z' }, // 59 days ago
        { card_id: 'd002', deck: 'depth', local_date: '2026-10-21', occurred_at: '2026-10-21T12:00:00Z' }, // 60 days ago
      ],
      '2026-12-20',
      CARD_NO_REPEAT_DAYS
    );
    expect(blocked.has('d001')).toBe(true);
    expect(blocked.has('d002')).toBe(false);
  });

  it('filters eligible cards by deck and blocked history', () => {
    const eligible = filterEligibleCards(
      SAMPLE_CARDS,
      'depth',
      [{ card_id: 'd001', deck: 'depth', local_date: '2026-12-19', occurred_at: '2026-12-19T12:00:00Z' }],
      '2026-12-20'
    );
    expect(eligible.map((c) => c.id)).toEqual(['d002']);
  });

  it('picks deterministically with an injected rng and returns null for empty lists', () => {
    expect(pickRandomCard([])).toBeNull();
    expect(pickRandomCard(SAMPLE_CARDS, () => 0)?.id).toBe('d001');
    expect(pickRandomCard(SAMPLE_CARDS, () => 0.99)?.id).toBe('c001');
  });
});
