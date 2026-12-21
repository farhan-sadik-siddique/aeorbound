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

describe('askTheArchive (extractive only)', () => {
  it('uses validation-tuned benchmark abstention thresholds', () => {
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
    const en = askTheArchive('ginger tea rooftop monsoon', docs, { bm25Threshold: 0.5 });
    expect(en.abstained).toBe(false);
    expect(en.citations[0].sourceTable).toBe('timeline_entries');
    expect(en.citations[0].passage).toContain('ginger tea');

    const bn = askTheArchive('ছাদে বসে গরম চা', docs, { bm25Threshold: 0.5 });
    expect(bn.abstained).toBe(false);
    expect(bn.citations[0].sourceTable).toBe('goodnight_notes');
    expect(bn.citations[0].passage).toContain('গরম চা');
  });
});
