/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REQUIRED_TOKENS = [
  'page',
  'surface',
  'raised',
  'fg',
  'muted',
  'accent',
  'accent-alt',
  'on-accent',
] as const;

type TokenName = (typeof REQUIRED_TOKENS)[number];

const REQUIRED_PAIRS: ReadonlyArray<readonly [TokenName, TokenName]> = [
  ['fg', 'page'],
  ['fg', 'surface'],
  ['fg', 'raised'],
  ['muted', 'page'],
  ['muted', 'surface'],
  ['muted', 'raised'],
  ['accent', 'page'],
  ['accent', 'surface'],
  ['accent', 'raised'],
  ['on-accent', 'accent'],
  ['fg', 'accent-alt'],
];

function parseNocturneTokens(css: string): Record<TokenName, string> {
  const result = {} as Record<TokenName, string>;
  for (const name of REQUIRED_TOKENS) {
    const match = css.match(new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`));
    if (!match) {
      throw new Error(`Missing hex CSS custom property --${name} in src/index.css`);
    }
    result[name] = match[1].toUpperCase();
  }
  return result;
}

function relativeLuminance(hex: string): number {
  const clean = hex.slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const srgb = Number.parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Nocturne WCAG 2.1 AA contrast checks', () => {
  const cssPath = path.resolve(process.cwd(), 'src/index.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  const tokens = parseNocturneTokens(css);

  it('meets at least 4.5:1 contrast for every required text/surface pair', () => {
    const rows = REQUIRED_PAIRS.map(([fgName, bgName]) => {
      const ratio = contrastRatio(tokens[fgName], tokens[bgName]);
      return {
        pair: `${fgName} (${tokens[fgName]}) on ${bgName} (${tokens[bgName]})`,
        ratio,
      };
    });

    for (const row of rows) {
      console.log(`WCAG ${row.pair}: ${row.ratio.toFixed(2)}:1`);
      expect(row.ratio, `${row.pair} must be at least 4.5:1`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
