import { describe, expect, it } from 'vitest';
import { ATTUNEMENT_CATEGORIES, ATTUNEMENT_QUESTIONS } from './attunement';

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
  /\bwrong\b/i,
  /\b(?:he|she|him|her|his|hers|boyfriend|girlfriend|husband|wife)\b/i,
  /!/,
  /\u2014/,
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
];

describe('attunement questions dataset', () => {
  it('contains exactly 60 questions with 15 per category', () => {
    expect(ATTUNEMENT_QUESTIONS).toHaveLength(60);
    for (const cat of ATTUNEMENT_CATEGORIES) {
      const count = ATTUNEMENT_QUESTIONS.filter((q) => q.category === cat.key).length;
      expect(count, `expected 15 questions in ${cat.key}`).toBe(15);
    }
  });

  it('has unique ids and 4 distinct non-empty options per question', () => {
    const ids = new Set<string>();
    for (const q of ATTUNEMENT_QUESTIONS) {
      expect(ids.has(q.id), `duplicate question id ${q.id}`).toBe(false);
      ids.add(q.id);
      expect(q.prompt.trim().length).toBeGreaterThan(8);
      expect(q.options).toHaveLength(4);
      const uniqueOpts = new Set(q.options.map((o) => o.trim().toLowerCase()));
      expect(uniqueOpts.size, `duplicate options in ${q.id}`).toBe(4);
    }
  });

  it('follows voice rules with no banned words, gender words, medical terms, emoji, or em dashes', () => {
    for (const q of ATTUNEMENT_QUESTIONS) {
      const allText = [q.prompt, ...q.options];
      for (const text of allText) {
        for (const pattern of BANNED_PATTERNS) {
          expect(
            pattern.test(text),
            `question ${q.id} violated ${pattern}: "${text}"`
          ).toBe(false);
        }
      }
    }
  });
});
