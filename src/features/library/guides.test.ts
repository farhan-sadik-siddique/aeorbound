import { describe, expect, it } from 'vitest';
import { EN_GUIDES } from '../../content/guides/en';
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

describe('English Understanding Library guides', () => {
  it('contains all 12 expected guide IDs with required frontmatter', () => {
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

  it('keeps zero em dashes, emojis, exclamation marks, phone numbers, banned words, or AI cliches', () => {
    const issues: string[] = [];
    for (const guide of EN_GUIDES) {
      const text = [
        guide.title,
        guide.summary,
        guide.what_this_is_not,
        guide.body,
        ...guide.sources.map((s) => `${s.publisher} ${s.label}`),
      ].join('\n');

      if (text.includes('\u2014')) issues.push(`${guide.id}: em dash`);
      if (EMOJI_RE.test(text)) issues.push(`${guide.id}: emoji`);
      if (text.includes('!')) issues.push(`${guide.id}: exclamation mark`);
      if (PHONE_RE.test(text)) issues.push(`${guide.id}: phone number`);
      if (BANNED_WORD_RE.test(text)) issues.push(`${guide.id}: banned word`);
      if (AI_CLICHE_RE.test(text)) issues.push(`${guide.id}: AI cliche`);
      if (/<\s*(script|img|iframe|div|span)/i.test(text)) issues.push(`${guide.id}: raw HTML`);
    }
    expect(issues).toEqual([]);
  });

  it('indexes and retrieves relevant English guides in memory', () => {
    const index = buildGuideSearchIndex(EN_GUIDES);
    expect(index.search('ovulation')[0]?.id).toBe('menstrual-cycle');
    expect(index.search('PMOS')[0]?.id).toBe('pcos');
    expect(index.search('DBT')[0]?.id).toBe('borderline-personality-disorder');
    expect(index.search('timeout repair')[0]?.id).toBe('conflict-repair');
    expect(index.search('insomnia')[0]?.id).toBe('sleep-energy-social-battery');
  });
});
