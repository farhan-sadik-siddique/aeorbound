import { describe, expect, it } from 'vitest';
import { CARD_TAGS, CONVERSATION_CARDS } from './cards';

const BANNED_PATTERNS = [
  /\broyal\b/i,
  /\bmajestic\b/i,
  /\bsanctuary\b/i,
  /\bmagic(?:al)?\b/i,
  /\benchant/i,
  /\bkingdom\b/i,
  /\bqueen\b/i,
  /\bthrone\b/i,
  /\bcrown\b/i,
  /\bsparkle/i,
  /\bvault\b/i,
  /\bseal(?:ed)?\b/i,
  /\bwax\b/i,
  /\bjar\b/i,
  /\bpcos\b/i,
  /\bpmdd\b/i,
  /\banxiety\b/i,
  /\bdepression\b/i,
  /\bdiagnosis\b/i,
  /\b(?:he|she|him|her|his|hers|boyfriend|girlfriend|husband|wife)\b/i,
  /!/,
  /\u2014/,
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
];

describe('conversation cards dataset', () => {
  it('contains at least 150 cards with at least 50 per deck', () => {
    expect(CONVERSATION_CARDS.length).toBeGreaterThanOrEqual(150);
    const depth = CONVERSATION_CARDS.filter((c) => c.deck === 'depth');
    const comfort = CONVERSATION_CARDS.filter((c) => c.deck === 'comfort');
    const play = CONVERSATION_CARDS.filter((c) => c.deck === 'play');
    expect(depth.length).toBeGreaterThanOrEqual(50);
    expect(comfort.length).toBeGreaterThanOrEqual(50);
    expect(play.length).toBeGreaterThanOrEqual(50);
  });

  it('has unique stable ids, valid intensities, and tags from the fixed list', () => {
    const ids = new Set<string>();
    const tagSet = new Set<string>(CARD_TAGS);

    for (const card of CONVERSATION_CARDS) {
      expect(ids.has(card.id), `duplicate card id: ${card.id}`).toBe(false);
      ids.add(card.id);
      expect([1, 2, 3]).toContain(card.intensity);
      expect(card.text.trim().length).toBeGreaterThan(10);
      expect(card.tags.length).toBeGreaterThan(0);
      for (const tag of card.tags) {
        expect(tagSet.has(tag), `invalid tag ${tag} on ${card.id}`).toBe(true);
      }
    }
  });

  it('follows voice rules with no banned words, gender words, medical terms, emoji, or em dashes', () => {
    for (const card of CONVERSATION_CARDS) {
      for (const pattern of BANNED_PATTERNS) {
        expect(
          pattern.test(card.text),
          `card ${card.id} violated ${pattern}: "${card.text}"`
        ).toBe(false);
      }
    }
  });
});
