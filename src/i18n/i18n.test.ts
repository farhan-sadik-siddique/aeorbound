import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BN_TRANSLATION_STATUS,
  bn,
  en,
  extractPlaceholders,
  formatDateIso,
  formatList,
  formatNumber,
  toBengaliDigits,
  translate,
} from './index';

const ROOT = path.resolve(__dirname, '../..');

function walkTsxFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsxFiles(full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('i18n dictionaries, formatting, and extraction hygiene', () => {
  it('marks Bengali UI dictionary as draft until native review', () => {
    expect(BN_TRANSLATION_STATUS).toBe('draft');
  });

  it('has exact key parity between English and Bengali dictionaries', () => {
    const enKeys = Object.keys(en).sort();
    const bnKeys = Object.keys(bn).sort();
    expect(bnKeys).toEqual(enKeys);
  });

  it('preserves identical interpolation placeholders across EN and BN', () => {
    const mismatches: string[] = [];
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      const enPh = extractPlaceholders(en[key]);
      const bnPh = extractPlaceholders(bn[key]);
      if (JSON.stringify(enPh) !== JSON.stringify(bnPh)) {
        mismatches.push(`${key}: en=${JSON.stringify(enPh)} bn=${JSON.stringify(bnPh)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('interpolates parameters cleanly and leaves missing params visible', () => {
    expect(translate('en', 'home.waitingForPartner', { partner: 'Mina' })).toBe(
      'Saved. Waiting for Mina.'
    );
    expect(translate('bn', 'home.waitingForPartner', { partner: 'মিনা' })).toBe(
      'সংরক্ষিত। মিনা-এর অপেক্ষায়।'
    );
    expect(translate('en', 'letters.lockedUntil', { date: '2027-01-01' })).toBe(
      'Locked until 2027-01-01'
    );
  });

  it('formats numbers, dates, and lists with bn-BD and optional Bengali digits', () => {
    expect(toBengaliDigits('2026-12-25')).toBe('২০২৬-১২-২৫');
    expect(formatNumber(42, 'bn', true)).toContain('৪');
    expect(formatNumber(42, 'bn', false)).toBe('42');
    // UTC calendar date stays on Dec 25 regardless of device timezone
    const enDate = formatDateIso('2026-12-25', 'en', false);
    expect(enDate).toContain('25');
    expect(enDate).toContain('2026');
    const bnDate = formatDateIso('2026-12-25', 'bn', true);
    expect(bnDate).toContain('২৫');
    const listEn = formatList(['A', 'B', 'C'], 'en');
    expect(listEn).toContain('A');
    expect(listEn).toContain('C');
    const listBn = formatList(['ক', 'খ'], 'bn');
    expect(listBn).toContain('ক');
    expect(listBn).toContain('খ');
  });

  it('keeps zero em dashes, emojis, or banned words in EN and BN dictionaries', () => {
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    const bannedRe = /\b(royal|vault|seal|wax|jar|magical|sanctuary|treasure|majestic)\b/i;
    const issues: string[] = [];
    for (const [lang, dict] of [
      ['en', en],
      ['bn', bn],
    ] as const) {
      for (const [key, val] of Object.entries(dict)) {
        if (val.includes('\u2014')) issues.push(`${lang}.${key}: em dash`);
        if (emojiRe.test(val)) issues.push(`${lang}.${key}: emoji`);
        if (lang === 'en' && bannedRe.test(val)) issues.push(`${lang}.${key}: banned word`);
      }
    }
    expect(issues).toEqual([]);
  });

  it('tracks best-effort unused keys and hard-coded JSX text scan (content decks excluded)', () => {
    const files = walkTsxFiles(path.join(ROOT, 'src')).filter(
      (f) => !f.includes(`${path.sep}i18n${path.sep}`) && !f.includes(`${path.sep}types${path.sep}`)
    );
    const corpus = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

    // Keys reserved for Task 2.7.2 Library wiring and shared primitives (cleared once wired).
    const reservedForLibraryOrPrimitives = new Set<string>([
      'common.cancel',
      'common.close',
      'common.back',
      'common.delete',
      'common.add',
      'common.edit',
      'common.loading',
      'common.today',
      'common.confirm',
      'home.tonightsQuestion',
      'home.imHere',
      'repair.readGuideLink',
      'together.title',
      'together.tab.play',
      'us.libraryTitle',
      'us.libraryBody',
      'us.openLibrary',
      'search.title',
      'search.askTitle',
      'insights.title',
      'library.title',
      'library.subtitle',
      'library.searchPlaceholder',
      'library.searchAria',
      'library.filterAll',
      'library.filterBookmarked',
      'library.bookmark',
      'library.bookmarked',
      'library.bookmarkAria',
      'library.translationDraft',
      'library.clinicianNote',
      'library.lastReviewed',
      'library.sourcesTitle',
      'library.educationalTitle',
      'library.glossaryTitle',
      'library.backToList',
      'library.emptyAll',
      'library.emptyBookmarks',
      'library.loading',
      'library.loadError',
      'library.bookmarkError',
      'library.countLabel',
    ]);

    const unused = Object.keys(en).filter(
      (key) =>
        !reservedForLibraryOrPrimitives.has(key) &&
        !corpus.includes(`'${key}'`) &&
        !corpus.includes(`"${key}"`)
    );
    expect(unused, `Unused i18n keys: ${unused.join(', ')}`).toEqual([]);

    // Best-effort scan for raw literal JSX text nodes inside App.tsx and tab headers.
    // Coverage limit: regex cannot reliably inspect dynamic props, placeholder attributes,
    // alert/confirm template literals, or English-only content decks under src/data/.
    const appRaw = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appRaw).not.toMatch(/>\s*Opening Aeorbound\s*</);
    expect(appRaw).not.toMatch(/>\s*Missing environment keys\s*</);
  });
});
