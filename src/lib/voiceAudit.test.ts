import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function walkFiles(targetPath: string, exts: ReadonlyArray<string>): string[] {
  const full = path.join(ROOT, targetPath);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  const out: string[] = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const child = path.join(full, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(path.relative(ROOT, child), exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(child);
    }
  }
  return out;
}

const STAGE_23_TARGETS = [
  'src/features/story',
  'src/features/care',
  'src/features/home/OnThisDayCard.tsx',
  'src/features/home/GoodnightCard.tsx',
  'src/ui/calendar',
  'src/ui/charts',
];

const AI_CLICHES = [
  'delve',
  'tapestry',
  'beacon',
  'journey',
  'navigate',
  'foster',
  'elevate',
  'resonate',
  'meaningful connection',
  'gentle reminder',
  'safe space',
  'every step of the way',
  "let's explore",
  'you lost your streak',
];

const BANNED_WORD_RE = /\b(royal|majestic|magical|sanctuary|treasure|fairy-tale|wax|jar|vault)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const RAW_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

function extractVisibleTextChunks(code: string): string[] {
  const chunks: string[] = [];
  // Double-quoted and single-quoted string literals (skipping className/import lines handled via caller)
  for (const line of code.split('\n')) {
    if (/^\s*import\s/.test(line) || /^\s*export\s.*from\s/.test(line)) continue;
    if (/className=/.test(line)) continue;
    if (/supabase\.(from|rpc)\(/.test(line)) continue;
    for (const m of line.matchAll(/(['"`])([^'"`\\]*(?:\\.[^'"`\\]*)*)\1/g)) {
      chunks.push(m[2]);
    }
    // JSX inner text between > and <
    for (const m of line.matchAll(/>([^<{]+)</g)) {
      const trimmed = m[1].trim();
      if (trimmed) chunks.push(trimmed);
    }
  }
  return chunks;
}

describe('Stage 2.3 voice, editorial, and colour audit', () => {
  const files = STAGE_23_TARGETS.flatMap((t) => walkFiles(t, ['.ts', '.tsx'])).filter(
    (f) => !f.endsWith('.test.ts') && !f.endsWith('.test.tsx')
  );

  it('contains zero em dashes, zero emoji, and zero raw hex/rgb/hsl colours', () => {
    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      const raw = fs.readFileSync(file, 'utf8');
      if (raw.includes('\u2014')) violations.push(`${rel}: contains U+2014`);
      if (EMOJI_RE.test(raw)) violations.push(`${rel}: contains emoji`);
      if (RAW_COLOR_RE.test(raw)) violations.push(`${rel}: contains raw hex/rgb/hsl colour`);
    }
    expect(violations).toEqual([]);
  });

  it('contains zero AI/therapy cliches, zero banned words, and zero exclamation marks in copy', () => {
    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      const raw = fs.readFileSync(file, 'utf8');
      const lowerRaw = raw.toLowerCase();
      for (const phrase of AI_CLICHES) {
        if (lowerRaw.includes(phrase)) {
          violations.push(`${rel}: contains cliche "${phrase}"`);
        }
      }
      for (const chunk of extractVisibleTextChunks(raw)) {
        if (BANNED_WORD_RE.test(chunk)) {
          violations.push(`${rel}: contains banned word in "${chunk}"`);
        }
        if (/!/.test(chunk) && !/!==|!=/.test(chunk)) {
          violations.push(`${rel}: contains exclamation mark in "${chunk}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
