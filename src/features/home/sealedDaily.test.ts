import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getSealedDailyPromptForDate,
  SEALED_DAILY_COPY,
  SEALED_DAILY_PROMPTS,
} from './sealedDailyData';

const ROOT = path.resolve(__dirname, '../../..');

describe('Stage 8 Sealed Daily Question deck & hygiene', () => {
  it('picks deterministic bilingual prompts for a given ISO date', () => {
    const p1 = getSealedDailyPromptForDate('2026-12-27');
    const p2 = getSealedDailyPromptForDate('2026-12-27');
    expect(p1.id).toBe(p2.id);
    expect(SEALED_DAILY_PROMPTS).toHaveLength(30);

    const emojiRe = /\p{Extended_Pictographic}/u;
    const bannedRe = /\b(royal|vault|seal|wax|jar|magical|sanctuary|treasure|majestic)\b/i;
    for (const p of SEALED_DAILY_PROMPTS) {
      expect(p.en.trim().length).toBeGreaterThan(5);
      expect(p.bn.trim().length).toBeGreaterThan(5);
      expect(p.en).not.toContain('\u2014');
      expect(p.bn).not.toContain('\u2014');
      expect(p.en).not.toMatch(emojiRe);
      expect(p.bn).not.toMatch(emojiRe);
      expect(p.en).not.toMatch(bannedRe);
    }
    for (const [k, pair] of Object.entries(SEALED_DAILY_COPY)) {
      const enPh = [...pair.en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      const bnPh = [...pair.bn.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(bnPh, `sealedDailyCopy.${k} placeholders`).toEqual(enPh);
    }
  });

  it('keeps zero raw colors, em dashes, emojis, whitespace-nowrap, and lazy loads from HomeTab', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const rawColorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
    for (const rel of [
      'src/features/home/sealedDailyData.ts',
      'src/features/home/SealedDailyQuestionCard.tsx',
    ]) {
      const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(code, `${rel} contains U+2014`).not.toContain('\u2014');
      expect(code, `${rel} contains emoji`).not.toMatch(emojiRe);
      expect(code, `${rel} contains raw color`).not.toMatch(rawColorRe);
      expect(code, `${rel} contains whitespace-nowrap`).not.toContain('whitespace-nowrap');
    }
    const homeRaw = fs.readFileSync(path.join(ROOT, 'src/features/home/HomeTab.tsx'), 'utf8');
    expect(homeRaw).toContain("import('./SealedDailyQuestionCard')");
  });
});
