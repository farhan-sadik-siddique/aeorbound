import { describe, expect, it } from 'vitest';
import type { SearchDocument } from './bm25';
import {
  ARCHIVE_ABSTAIN_TEXT,
  BENCH_BM25_ABSTAIN_THRESHOLD,
  BENCH_HYBRID_CONFIDENCE_THRESHOLD,
  askTheArchive,
} from './askArchive';

const docs: SearchDocument[] = [
  {
    key: 'timeline_entries:1',
    sourceTable: 'timeline_entries',
    sourceId: '1',
    title: 'Rainy rooftop tea',
    body: 'The afternoon started sunny. Later we drank ginger tea on the rooftop while monsoon rain cooled the street.',
    dateIso: '2025-07-14',
    authorId: 'u1',
    updatedAt: '2025-07-14T12:00:00Z',
  },
  {
    key: 'goodnight_notes:2',
    sourceTable: 'goodnight_notes',
    sourceId: '2',
    title: 'বৃষ্টির সন্ধ্যা',
    body: 'অফিস থেকে ফিরে একটু বিশ্রাম নিলাম। তারপর একসাথে ছাদে বসে গরম চা খেলাম।',
    dateIso: '2025-08-02',
    authorId: 'u2',
    updatedAt: '2025-08-02T18:00:00Z',
  },
  {
    key: 'coupons:3',
    sourceTable: 'coupons',
    sourceId: '3',
    title: 'Winter shawl promise',
    body: 'Bring the spare wool shawl whenever an evening outing runs late.',
    dateIso: '2025-11-10',
    authorId: 'u1',
    updatedAt: '2025-11-10T09:00:00Z',
  },
];

function buildCorpusWithOneLighthouse(size: number): SearchDocument[] {
  const out: SearchDocument[] = [
    {
      key: 'timeline_entries:lh',
      sourceTable: 'timeline_entries',
      sourceId: 'lh',
      title: 'Coastal trip',
      body: 'We climbed the stone steps beside the lighthouse before dusk.',
      dateIso: '2026-01-12',
      authorId: 'u1',
      updatedAt: '2026-01-12T10:00:00Z',
    },
  ];
  for (let i = 1; i < size; i += 1) {
    out.push({
      key: `timeline_entries:filler_${i}`,
      sourceTable: 'timeline_entries',
      sourceId: `filler_${i}`,
      title: `Ordinary note ${i}`,
      body: `Picked groceries and cooked rice on evening number ${i}.`,
      dateIso: '2026-02-01',
      authorId: 'u2',
      updatedAt: '2026-02-01T10:00:00Z',
    });
  }
  return out;
}

describe('askTheArchive (extractive only)', () => {
  it('retains reference benchmark thresholds', () => {
    expect(BENCH_BM25_ABSTAIN_THRESHOLD).toBeCloseTo(9.3289, 4);
    expect(BENCH_HYBRID_CONFIDENCE_THRESHOLD).toBeCloseTo(0.331945, 6);
  });

  it('abstains with required wording when question has no match', () => {
    const res = askTheArchive('quantum rocket engine blueprint', docs);
    expect(res.abstained).toBe(true);
    expect(res.message).toBe(ARCHIVE_ABSTAIN_TEXT);
    expect(res.citations).toEqual([]);
  });

  it('extracts cited sentences including Bangla danda boundaries', () => {
    const en = askTheArchive('ginger tea rooftop monsoon', docs);
    expect(en.abstained).toBe(false);
    expect(en.citations[0].sourceTable).toBe('timeline_entries');
    expect(en.citations[0].passage).toContain('ginger tea');

    const bn = askTheArchive('ছাদে বসে গরম চা', docs);
    expect(bn.abstained).toBe(false);
    expect(bn.citations[0].sourceTable).toBe('goodnight_notes');
    expect(bn.citations[0].passage).toContain('গরম চা');
  });

  it('returns the single matching lighthouse note consistently across 10, 119, 120, and 500 docs', () => {
    for (const size of [10, 119, 120, 500]) {
      const corpus = buildCorpusWithOneLighthouse(size);
      const hit = askTheArchive('lighthouse', corpus);
      expect(hit.abstained).toBe(false);
      expect(hit.citations[0].sourceId).toBe('lh');
      expect(hit.citations[0].passage).toContain('lighthouse');

      const miss = askTheArchive('quantum rocket engine blueprint', corpus);
      expect(miss.abstained).toBe(true);
      expect(miss.message).toBe(ARCHIVE_ABSTAIN_TEXT);
      expect(miss.citations).toEqual([]);
    }
  });
});
