import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compactPoint,
  DOODLE_COLOR_TOKENS,
  DOODLE_MAX_BYTES,
  getSvgPathFromStroke,
  isDoodleColorToken,
  measureDoodleBytes,
  parseDoodleStrokes,
} from './doodleLogic';

const ROOT = path.resolve(__dirname, '../../..');

describe('Stage 8 Shared Doodle Canvas logic & hygiene', () => {
  it('validates semantic color tokens, compacts coordinates, and measures UTF-8 bytes', () => {
    expect(DOODLE_COLOR_TOKENS).toHaveLength(6);
    expect(isDoodleColorToken('accent')).toBe(true);
    expect(isDoodleColorToken('#ff0000')).toBe(false);
    expect(compactPoint(999, -5, 1.5)).toEqual([360, 0, 1]);

    const parsed = parseDoodleStrokes([
      { color: 'accent', size: 5, points: [[10, 20, 0.5], [30, 40, 0.6]] },
      { color: '#112233', size: 5, points: [[10, 20]] },
      { color: 'ink', size: 99, points: [[10, 20]] },
    ]);
    expect(parsed).toHaveLength(1);
    expect(measureDoodleBytes(parsed)).toBeLessThan(DOODLE_MAX_BYTES);
    expect(getSvgPathFromStroke([[0, 0], [10, 10], [20, 0]])).toContain('M 0.0 0.0 Q');
  });

  it('keeps zero raw colors, em dashes, emojis, whitespace-nowrap, and lazy loads from PlayTab', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const rawColorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
    for (const rel of [
      'src/features/together/doodleLogic.ts',
      'src/features/together/DoodleCanvasView.tsx',
    ]) {
      const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(code, `${rel} contains U+2014`).not.toContain('\u2014');
      expect(code, `${rel} contains emoji`).not.toMatch(emojiRe);
      expect(code, `${rel} contains raw color`).not.toMatch(rawColorRe);
      expect(code, `${rel} contains whitespace-nowrap`).not.toContain('whitespace-nowrap');
    }
    const playRaw = fs.readFileSync(path.join(ROOT, 'src/features/together/PlayTab.tsx'), 'utf8');
    expect(playRaw).toContain("import('./DoodleCanvasView')");
  });
});
