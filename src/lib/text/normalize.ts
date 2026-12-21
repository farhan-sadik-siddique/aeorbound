export interface ScriptDetection {
  bengaliChars: number;
  latinChars: number;
  letterTotal: number;
  bengaliShare: number;
  latinShare: number;
  dominant: 'bn' | 'en' | 'mixed' | 'other';
}

const BENGALI_DIGITS_MAP: Record<string, string> = {
  '\u09e6': '0',
  '\u09e7': '1',
  '\u09e8': '2',
  '\u09e9': '3',
  '\u09ea': '4',
  '\u09eb': '5',
  '\u09ec': '6',
  '\u09ed': '7',
  '\u09ee': '8',
  '\u09ef': '9',
};

const ZERO_WIDTH_JOINERS_RE = /[\u200c\u200d]/g;
const BENGALI_DIGITS_RE = /[\u09e6-\u09ef]/g;
const WHITESPACE_RE = /\s+/g;
const BENGALI_BLOCK_RE = /[\u0980-\u09ff]/;
const LATIN_LETTER_RE = /[A-Za-z]/;
const FALLBACK_WORD_RE = /[\p{L}\p{M}\p{N}]+/gu;
const STRIP_PUNCT_RE = /[^\p{L}\p{M}\p{N}]+/gu;

/**
 * Converts Bengali numerals (0-9 in U+09E6..U+09EF) to ASCII digits for search matching only.
 * Never use this on user-facing display text.
 */
export function bengaliDigitsToAscii(text: string): string {
  return text.replace(BENGALI_DIGITS_RE, (ch) => BENGALI_DIGITS_MAP[ch] ?? ch);
}

/**
 * Produces a normalized search key:
 * - Unicode NFC normalization (preserves Bangla conjuncts and matra order)
 * - Bengali digits mapped to ASCII digits (matching only)
 * - Zero-width joiner (ZWJ) and zero-width non-joiner (ZWNJ) stripped (matching only)
 * - Lowercased, whitespace collapsed
 */
export function normalizeSearchKey(text: string): string {
  return bengaliDigitsToAscii(text.normalize('NFC'))
    .replace(ZERO_WIDTH_JOINERS_RE, '')
    .toLowerCase()
    .replace(WHITESPACE_RE, ' ')
    .trim();
}

function getWordSegmenter(): Intl.Segmenter | null {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return new Intl.Segmenter(undefined, { granularity: 'word' });
  }
  return null;
}

const SHARED_SEGMENTER = getWordSegmenter();

/**
 * Tokenizes text for search matching using Intl.Segmenter when available,
 * keeping Bangla conjuncts and combining marks intact within tokens.
 */
export function tokenizeText(text: string): string[] {
  const normalized = normalizeSearchKey(text);
  if (!normalized) return [];

  if (SHARED_SEGMENTER) {
    const tokens: string[] = [];
    for (const part of SHARED_SEGMENTER.segment(normalized)) {
      if (!part.isWordLike) continue;
      const cleaned = part.segment.replace(STRIP_PUNCT_RE, '').trim();
      if (cleaned) tokens.push(cleaned);
    }
    if (tokens.length > 0) return tokens;
  }

  return normalized.match(FALLBACK_WORD_RE) ?? [];
}

/**
 * Estimates script share across the Bengali Unicode block (U+0980..U+09FF) and ASCII Latin letters.
 * Bengali digits are excluded from the letter ratio when evaluating prose script.
 */
export function detectScript(text: string): ScriptDetection {
  let bengaliChars = 0;
  let latinChars = 0;

  for (const ch of text.normalize('NFC')) {
    if (BENGALI_BLOCK_RE.test(ch) && !BENGALI_DIGITS_MAP[ch]) {
      bengaliChars += 1;
    } else if (LATIN_LETTER_RE.test(ch)) {
      latinChars += 1;
    }
  }

  const letterTotal = bengaliChars + latinChars;
  if (letterTotal === 0) {
    return {
      bengaliChars: 0,
      latinChars: 0,
      letterTotal: 0,
      bengaliShare: 0,
      latinShare: 0,
      dominant: 'other',
    };
  }

  const bengaliShare = bengaliChars / letterTotal;
  const latinShare = latinChars / letterTotal;
  let dominant: ScriptDetection['dominant'] = 'mixed';
  if (bengaliShare >= 0.8) dominant = 'bn';
  else if (latinShare >= 0.8) dominant = 'en';

  return {
    bengaliChars,
    latinChars,
    letterTotal,
    bengaliShare,
    latinShare,
    dominant,
  };
}
