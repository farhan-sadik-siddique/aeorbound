/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = path.resolve(process.cwd(), 'src');

const PALETTE_COLOR_NAMES = [
  'slate', 'gray', 'zinc', 'neutral', 'stone',
  'red', 'orange', 'amber', 'yellow', 'lime',
  'green', 'emerald', 'teal', 'cyan', 'sky',
  'blue', 'indigo', 'violet', 'purple', 'fuchsia',
  'pink', 'rose', 'white', 'black',
];

const PALETTE_CLASS_RE = new RegExp(
  `\\b(?:bg|text|border|ring|from|via|to|fill|stroke|accent|outline)-(?:${PALETTE_COLOR_NAMES.join('|')})(?:-[0-9]{2,3})?(?:/[0-9]{1,3})?\\b`
);

const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/;
const RGB_HSL_RE = /\b(?:rgba?|hsla?)\s*\(/i;
const LEGACY_CLASS_RE = /\b(?:royal|gold)-/;

const BANNED_WORDS = [
  'royal',
  'majestic',
  'sanctuary',
  'magic',
  'enchant',
  'kingdom',
  'queen',
  'throne',
  'crown',
  'sparkle',
];

const BANNED_WORDS_RE = new RegExp(`(?:${BANNED_WORDS.join('|')})`, 'i');

function listFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'types') continue;
      results.push(...listFiles(full));
    } else if (!/\.test\.tsx?$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function stripCssRootTokens(content: string): string {
  return content.replace(/:root[\s\S]*?\}/g, '');
}

describe('Nocturne design system and wording guardrails', () => {
  const files = listFiles(SRC_DIR);

  it('contains no legacy royal-/gold- classes, raw colours, or Tailwind palette classes under src/', () => {
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      let text = fs.readFileSync(file, 'utf8');
      if (rel === 'src/index.css') {
        text = stripCssRootTokens(text);
      }

      const lines = text.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (LEGACY_CLASS_RE.test(line)) {
          violations.push(`${rel}:${idx + 1} legacy royal-/gold- reference: ${line.trim()}`);
        }
        if (HEX_COLOR_RE.test(line)) {
          violations.push(`${rel}:${idx + 1} hex colour: ${line.trim()}`);
        }
        if (RGB_HSL_RE.test(line)) {
          violations.push(`${rel}:${idx + 1} rgb()/hsl() colour: ${line.trim()}`);
        }
        if (PALETTE_CLASS_RE.test(line)) {
          violations.push(`${rel}:${idx + 1} Tailwind palette class: ${line.trim()}`);
        }
      });
    }

    expect(violations, violations.join('\n')).toEqual([]);
  });

  it('contains no banned vocabulary under src/ (excluding tests and src/types)', () => {
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        const match = line.match(BANNED_WORDS_RE);
        if (match) {
          violations.push(`${rel}:${idx + 1} banned word "${match[0]}": ${line.trim()}`);
        }
      });
    }

    expect(violations, violations.join('\n')).toEqual([]);
  });
});
