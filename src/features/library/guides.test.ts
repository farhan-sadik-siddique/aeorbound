import { describe, expect, it } from 'vitest';
import { BN_GUIDES } from '../../content/guides/bn';
import { EN_GUIDES } from '../../content/guides/en';
import glossaryBn from '../../content/glossary.bn.json';
import { buildGuideSearchIndex } from './guideSearch';

const EXPECTED_IDS = [
  'menstrual-cycle',
  'irregular-cycles',
  'pcos',
  'pmdd',
  'anxiety',
  'borderline-personality-disorder',
  'stress-and-withdrawal',
  'conflict-repair',
  'listening-without-fixing',
  'supporting-low-mood',
  'sleep-energy-social-battery',
  'when-to-seek-help',
];

const VERIFIED_URLS = new Set([
  'https://www.nhs.uk/conditions/periods/fertility-in-the-menstrual-cycle/',
  'https://www.nhs.uk/conditions/irregular-periods/',
  'https://www.nhs.uk/conditions/polyendocrine-metabolic-ovarian-syndrome-pmos/',
  'https://www.nichd.nih.gov/health/topics/pcos/conditioninfo',
  'https://www.nhs.uk/conditions/pre-menstrual-syndrome/',
  'https://www.nhs.uk/conditions/pmdd-premenstrual-dysphoric-disorder/',
  'https://www.who.int/news-room/fact-sheets/detail/anxiety-disorders',
  'https://www.nimh.nih.gov/health/publications/borderline-personality-disorder',
  'https://www.who.int/news-room/questions-and-answers/item/stress',
  'https://www.apa.org/topics/marriage-relationships/healthy-relationships',
  'https://www.who.int/news-room/fact-sheets/detail/depression',
  'https://www.nhs.uk/conditions/insomnia/',
  'https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health',
]);

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
const BANNED_WORD_RE =
  /\b(royal|vault|seal|wax|jar|magical|magic|enchant|sanctuary|treasure|majestic|kingdom|queen|throne|crown|sparkle)\b/i;
const AI_CLICHE_RE =
  /\b(delve|tapestry|beacon|journey|navigate|foster|elevate|resonate)\b|meaningful connection|gentle reminder|safe space|every step of the way|let's explore/i;
const PHONE_RE = /\b(988|911|999|112|116\s?123|800[-\s]?\d{3}[-\s]?\d{4})\b|\+\d{1,3}[\s-]?\d{6,}/;

describe('Understanding Library guides (EN and BN) and glossary', () => {
  it('contains all 12 expected English guide IDs with required frontmatter', () => {
    expect(EN_GUIDES).toHaveLength(12);
    expect(EN_GUIDES.map((g) => g.id)).toEqual(EXPECTED_IDS);

    for (const guide of EN_GUIDES) {
      expect(guide.title.length).toBeGreaterThan(3);
      expect(guide.summary.length).toBeGreaterThan(15);
      expect(guide.last_reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(guide.reviewed_by_clinician).toBe(false);
      expect(guide.translation_status).toBe('reviewed');
      expect(guide.what_this_is_not.length).toBeGreaterThan(20);
      expect(guide.sources.length).toBeGreaterThanOrEqual(1);
      for (const src of guide.sources) {
        expect(VERIFIED_URLS.has(src.url), `Unverified URL in ${guide.id}: ${src.url}`).toBe(true);
      }
    }
  });

  it('has exact ID and verified-source parity for 12 Bengali draft guides', () => {
    expect(BN_GUIDES).toHaveLength(12);
    expect(BN_GUIDES.map((g) => g.id)).toEqual(EXPECTED_IDS);

    for (let i = 0; i < EN_GUIDES.length; i += 1) {
      const enGuide = EN_GUIDES[i];
      const bnGuide = BN_GUIDES[i];
      expect(bnGuide.id).toBe(enGuide.id);
      expect(bnGuide.reviewed_by_clinician).toBe(false);
      expect(bnGuide.translation_status).toBe('draft');
      expect(bnGuide.last_reviewed).toBe(enGuide.last_reviewed);
      expect(bnGuide.sources.map((s) => s.url)).toEqual(enGuide.sources.map((s) => s.url));
      expect(bnGuide.title.length).toBeGreaterThan(3);
      expect(bnGuide.what_this_is_not.length).toBeGreaterThan(20);
      expect(bnGuide.body.length).toBeGreaterThan(200);
    }
  });

  it('keeps zero em dashes, emojis, exclamation marks, phone numbers, banned words, or AI cliches across EN and BN', () => {
    const issues: string[] = [];
    for (const [lang, list] of [
      ['en', EN_GUIDES],
      ['bn', BN_GUIDES],
    ] as const) {
      for (const guide of list) {
        const text = [
          guide.title,
          guide.summary,
          guide.what_this_is_not,
          guide.body,
          ...guide.sources.map((s) => `${s.publisher} ${s.label}`),
        ].join('\n');

        if (text.includes('\u2014')) issues.push(`${lang}/${guide.id}: em dash`);
        if (EMOJI_RE.test(text)) issues.push(`${lang}/${guide.id}: emoji`);
        if (text.includes('!')) issues.push(`${lang}/${guide.id}: exclamation mark`);
        if (PHONE_RE.test(text)) issues.push(`${lang}/${guide.id}: phone number`);
        if (BANNED_WORD_RE.test(text)) issues.push(`${lang}/${guide.id}: banned word`);
        if (AI_CLICHE_RE.test(text)) issues.push(`${lang}/${guide.id}: AI cliche`);
        if (/<\s*(script|img|iframe|div|span)/i.test(text)) {
          issues.push(`${lang}/${guide.id}: raw HTML`);
        }
      }
    }
    expect(issues).toEqual([]);
  });

  it('validates the Bengali medical-term glossary entries and hygiene', () => {
    expect(glossaryBn.length).toBeGreaterThanOrEqual(20);
    const seen = new Set<string>();
    const issues: string[] = [];
    for (const entry of glossaryBn) {
      expect(entry.en.trim().length).toBeGreaterThan(1);
      expect(entry.bn.trim().length).toBeGreaterThan(1);
      expect(entry.note.trim().length).toBeGreaterThan(10);
      expect(seen.has(entry.en)).toBe(false);
      seen.add(entry.en);

      const joined = `${entry.en} ${entry.bn} ${entry.note}`;
      if (joined.includes('\u2014')) issues.push(`${entry.en}: em dash`);
      if (EMOJI_RE.test(joined)) issues.push(`${entry.en}: emoji`);
      if (joined.includes('!')) issues.push(`${entry.en}: exclamation mark`);
      if (PHONE_RE.test(joined)) issues.push(`${entry.en}: phone number`);
    }
    expect(issues).toEqual([]);
  });

  it('indexes and retrieves relevant English and Bengali guides in memory', () => {
    const enIndex = buildGuideSearchIndex(EN_GUIDES);
    expect(enIndex.search('ovulation')[0]?.id).toBe('menstrual-cycle');
    expect(enIndex.search('PMOS')[0]?.id).toBe('pcos');
    expect(enIndex.search('DBT')[0]?.id).toBe('borderline-personality-disorder');
    expect(enIndex.search('timeout repair')[0]?.id).toBe('conflict-repair');
    expect(enIndex.search('insomnia')[0]?.id).toBe('sleep-energy-social-battery');

    const bnIndex = buildGuideSearchIndex(BN_GUIDES);
    expect(bnIndex.search('ডিম্বস্ফোটন')[0]?.id).toBe('menstrual-cycle');
    expect(bnIndex.search('অনিদ্রা')[0]?.id).toBe('sleep-energy-social-battery');
    expect(bnIndex.search('DBT')[0]?.id).toBe('borderline-personality-disorder');
  });
});
