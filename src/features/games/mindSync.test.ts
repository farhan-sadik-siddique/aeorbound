import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildWedgePath,
  clampDialValue,
  dialPoint,
  parseMindSyncPublicState,
  pointerToDialValue,
  scoreMindSyncDiff,
} from './mindSyncLogic';
import { MIND_SYNC_CARDS, MIND_SYNC_COPY, pickMindSyncText } from './mindSyncData';

const ROOT = path.resolve(__dirname, '../../..');

describe('Stage 8 Mind-Sync Spectrum logic & bilingual deck', () => {
  it('scores proximity accurately across all 0..4 bands', () => {
    expect(scoreMindSyncDiff(0)).toBe(4);
    expect(scoreMindSyncDiff(3)).toBe(4);
    expect(scoreMindSyncDiff(4)).toBe(3);
    expect(scoreMindSyncDiff(8)).toBe(3);
    expect(scoreMindSyncDiff(9)).toBe(2);
    expect(scoreMindSyncDiff(14)).toBe(2);
    expect(scoreMindSyncDiff(15)).toBe(1);
    expect(scoreMindSyncDiff(22)).toBe(1);
    expect(scoreMindSyncDiff(23)).toBe(0);
    expect(scoreMindSyncDiff(100)).toBe(0);
  });

  it('clamps dial geometry and converts pointer coordinates into 0..100', () => {
    expect(clampDialValue(-12)).toBe(0);
    expect(clampDialValue(140)).toBe(100);
    expect(clampDialValue(49.6)).toBe(50);

    const left = dialPoint(160, 148, 120, 0);
    const mid = dialPoint(160, 148, 120, 50);
    const right = dialPoint(160, 148, 120, 100);
    expect(Math.round(left.x)).toBe(40);
    expect(Math.round(mid.x)).toBe(160);
    expect(Math.round(right.x)).toBe(280);

    const wedge = buildWedgePath(160, 148, 122, 54, 42, 58);
    expect(wedge).toContain('M ');
    expect(wedge).toContain('Z');
    expect(buildWedgePath(160, 148, 122, 54, 50, 50)).toBe('');

    const rect = { left: 0, top: 0, width: 320, height: 172 };
    expect(pointerToDialValue(160, 20, rect)).toBe(50);
    expect(pointerToDialValue(20, 148, rect)).toBe(0);
    expect(pointerToDialValue(300, 148, rect)).toBe(100);
  });

  it('parses public_state defensively without exposing secret target fields', () => {
    const parsed = parseMindSyncPublicState(
      { phase: 'awaiting_guess', round: 2, card_id: 'ms04', clue_giver_id: 'a', guesser_id: 'b', clue: 'salty' },
      'a',
      'b'
    );
    expect(parsed.phase).toBe('awaiting_guess');
    expect(parsed.round).toBe(2);
    expect(parsed.clue).toBe('salty');
    expect(parsed.scores).toEqual({ a: 0, b: 0 });
  });

  it('keeps 24 bilingual EN/BN Mind-Sync cards with zero banned words, emojis, or em dashes', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const bannedRe = /\b(royal|vault|seal|wax|jar|magical|sanctuary|treasure|majestic)\b/i;

    expect(MIND_SYNC_CARDS).toHaveLength(24);
    for (const card of MIND_SYNC_CARDS) {
      for (const side of [card.left, card.right]) {
        expect(side.en.trim().length).toBeGreaterThan(0);
        expect(side.bn.trim().length).toBeGreaterThan(0);
        expect(side.en).not.toContain('\u2014');
        expect(side.bn).not.toContain('\u2014');
        expect(side.en).not.toMatch(emojiRe);
        expect(side.bn).not.toMatch(emojiRe);
        expect(side.en).not.toMatch(bannedRe);
      }
    }
    for (const [k, pair] of Object.entries(MIND_SYNC_COPY)) {
      const enPh = [...pair.en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      const bnPh = [...pair.bn.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(bnPh, `mindSyncCopy.${k} placeholders`).toEqual(enPh);
      expect(pair.en).not.toContain('\u2014');
      expect(pair.bn).not.toContain('\u2014');
      expect(pair.en).not.toMatch(emojiRe);
      expect(pair.bn).not.toMatch(emojiRe);
    }
    expect(pickMindSyncText(MIND_SYNC_COPY.roundLabel, 'en', { round: 2, total: 5 })).toBe(
      'Round 2 of 5'
    );
  });

  it('keeps zero raw colors, em dashes, emojis, or whitespace-nowrap in Mind-Sync files', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const rawColorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
    for (const rel of [
      'src/features/games/mindSyncData.ts',
      'src/features/games/mindSyncLogic.ts',
      'src/features/games/MindSyncGame.tsx',
    ]) {
      const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(code, `${rel} contains U+2014`).not.toContain('\u2014');
      expect(code, `${rel} contains emoji`).not.toMatch(emojiRe);
      expect(code, `${rel} contains raw color`).not.toMatch(rawColorRe);
      expect(code, `${rel} contains whitespace-nowrap`).not.toContain('whitespace-nowrap');
    }
  });
});
