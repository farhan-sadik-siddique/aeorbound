import { describe, expect, it } from 'vitest';
import {
  findSpicyCardById,
  getSpicyCardsByLevel,
  pickNextSpicyCard,
  SPICY_DECK_CARDS,
  SPICY_LEVEL_ORDER,
} from './spicyDeckData';

describe('Spicy Deck bilingual content and selection helpers', () => {
  it('provides clean, non-empty EN/BN prompts across all three intensity levels', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const bannedRe = /\b(royal|majestic|sanctuary|magic|magical|enchant|kingdom|queen|throne|crown|sparkle|vault|seal|wax|jar|treasure)\b/i;

    expect(SPICY_LEVEL_ORDER).toEqual(['warm', 'bold', 'deep']);
    for (const lvl of SPICY_LEVEL_ORDER) {
      const cards = getSpicyCardsByLevel(lvl);
      expect(cards.length).toBeGreaterThanOrEqual(5);
      for (const card of cards) {
        expect(card.en.trim().length).toBeGreaterThan(0);
        expect(card.bn.trim().length).toBeGreaterThan(0);
        expect(card.en).not.toContain('\u2014');
        expect(card.bn).not.toContain('\u2014');
        expect(card.en).not.toMatch(emojiRe);
        expect(card.bn).not.toMatch(emojiRe);
        expect(card.en).not.toMatch(bannedRe);
      }
    }
    expect(new Set(SPICY_DECK_CARDS.map((c) => c.id)).size).toBe(SPICY_DECK_CARDS.length);
  });

  it('prefers undrawn cards and recycles cleanly when exhausted', () => {
    const warmIds = getSpicyCardsByLevel('warm').map((c) => c.id);
    const picked = pickNextSpicyCard('warm', warmIds.slice(0, -1), 0);
    expect(picked.id).toBe(warmIds[warmIds.length - 1]);
    expect(findSpicyCardById(picked.id)?.id).toBe(picked.id);
    expect(findSpicyCardById('missing')).toBeNull();

    const recycled = pickNextSpicyCard('warm', warmIds, 0);
    expect(warmIds).toContain(recycled.id);
  });
});
