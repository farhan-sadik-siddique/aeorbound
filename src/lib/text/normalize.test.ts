import { describe, expect, it } from 'vitest';
import {
  bengaliDigitsToAscii,
  detectScript,
  normalizeSearchKey,
  tokenizeText,
} from './normalize';

describe('text normalization and script detection', () => {
  it('converts Bengali digits to ASCII for matching only', () => {
    expect(bengaliDigitsToAscii('২০২৬-১২-২১')).toBe('2026-12-21');
    expect(bengaliDigitsToAscii('দিন ১৪')).toBe('দিন 14');
  });

  it('applies NFC, strips ZWJ and ZWNJ, and keeps Bangla conjuncts intact', () => {
    const withJoiners = 'ভালো\u200dবাসা\u200c ও বিশ্বাস';
    const plain = 'ভালোবাসা ও বিশ্বাস';
    expect(normalizeSearchKey(withJoiners)).toBe(normalizeSearchKey(plain));
    expect(normalizeSearchKey('ক্ষমা ও স্বপ্ন')).toContain('ক্ষমা');
    expect(normalizeSearchKey('ক্ষমা ও স্বপ্ন')).toContain('স্বপ্ন');

    // NFD decomposed form normalizes identically to NFC.
    const nfd = 'Cafe\u0301';
    expect(normalizeSearchKey(nfd)).toBe(normalizeSearchKey('Café'));
  });

  it('tokenizes English, Bangla conjuncts, Bengali digits, and Banglish', () => {
    expect(tokenizeText('Quiet evening walk near Dhanmondi 27')).toEqual([
      'quiet',
      'evening',
      'walk',
      'near',
      'dhanmondi',
      '27',
    ]);

    const bnTokens = tokenizeText('বৃষ্টি আর বিশ্বাস নিয়ে স্বপ্ন দেখা, ২০২৬');
    expect(bnTokens).toContain('বৃষ্টি');
    expect(bnTokens).toContain('বিশ্বাস');
    expect(bnTokens).toContain('স্বপ্ন');
    expect(bnTokens).toContain('2026');

    expect(tokenizeText('bristi dine cha khawa 2026')).toContain('bristi');
  });

  it('detects Bengali, English, mixed, and numeric-only scripts accurately', () => {
    expect(detectScript('আজকের সন্ধ্যা খুব শান্ত ছিল').dominant).toBe('bn');
    expect(detectScript('আজকের সন্ধ্যা খুব শান্ত ছিল').bengaliShare).toBe(1);

    expect(detectScript('Quiet tea after work').dominant).toBe('en');
    expect(detectScript('Quiet tea after work').latinShare).toBe(1);

    const mixed = detectScript('আজকে evening tea');
    expect(mixed.dominant).toBe('mixed');
    expect(mixed.bengaliShare).toBeGreaterThan(0.2);
    expect(mixed.latinShare).toBeGreaterThan(0.2);

    expect(detectScript('২০২৬-১২-২১').dominant).toBe('other');
  });
});
