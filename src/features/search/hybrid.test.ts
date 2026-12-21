import { describe, expect, it } from 'vitest';
import type { SearchDocument } from './bm25';
import {
  DEFAULT_SEARCH_MODE,
  combineKeywordAndSemantic,
  cosineSimilarity,
  formatE5Passage,
  formatE5Query,
  matchesSearchFilters,
  reciprocalRankFusion,
} from './hybrid';

const sampleDoc: SearchDocument = {
  key: 'timeline_entries:1',
  sourceTable: 'timeline_entries',
  sourceId: '1',
  title: 'Rainy walk',
  body: 'We walked along the river under one umbrella.',
  dateIso: '2026-05-12',
  authorId: 'user-a',
  updatedAt: '2026-05-12T10:00:00Z',
};

describe('hybrid search helpers', () => {
  it('defaults to keyword search until real semantic benchmark wins >= 2 languages', () => {
    expect(DEFAULT_SEARCH_MODE).toBe('keyword');
  });

  it('applies required E5 query and passage prefixes', () => {
    expect(formatE5Query('  rainy walk  ')).toBe('query: rainy walk');
    expect(formatE5Passage('Rainy walk', 'Shared umbrella')).toBe(
      'passage: Rainy walk. Shared umbrella'
    );
  });

  it('computes cosine similarity accurately', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 6);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 6);
    expect(cosineSimilarity([1, 2], [2, 4])).toBeCloseTo(1, 6);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it('fuses keyword and semantic rankings with reciprocal rank fusion', () => {
    const fused = reciprocalRankFusion(
      [
        { key: 'a', score: 8 },
        { key: 'b', score: 4 },
      ],
      [
        { key: 'b', score: 0.9 },
        { key: 'c', score: 0.8 },
      ]
    );
    expect(fused[0].key).toBe('b');
    expect(fused[0].bm25Rank).toBe(2);
    expect(fused[0].semanticRank).toBe(1);
    expect(fused.map((r) => r.key)).toEqual(['b', 'a', 'c']);
  });

  it('filters by source table, date bounds, and author scope', () => {
    expect(
      matchesSearchFilters(
        sampleDoc,
        { sourceTable: 'timeline_entries', dateFrom: '2026-05-01', dateTo: '2026-05-31', authorScope: 'me' },
        'user-a'
      )
    ).toBe(true);
    expect(
      matchesSearchFilters(
        sampleDoc,
        { sourceTable: 'milestones', dateFrom: '', dateTo: '', authorScope: 'all' },
        'user-a'
      )
    ).toBe(false);
    expect(
      matchesSearchFilters(
        sampleDoc,
        { sourceTable: '', dateFrom: '', dateTo: '', authorScope: 'partner' },
        'user-a'
      )
    ).toBe(false);
  });

  it('combines hits into unified results while preserving doc lookup', () => {
    const docs = new Map([[sampleDoc.key, sampleDoc]]);
    const combined = combineKeywordAndSemantic(
      docs,
      [{ doc: sampleDoc, score: 5, snippet: 'walked along the river', matchedTerms: ['river'] }],
      [{ key: sampleDoc.key, similarity: 0.82 }]
    );
    expect(combined).toHaveLength(1);
    expect(combined[0].snippet).toBe('walked along the river');
    expect(combined[0].semanticScore).toBeCloseTo(0.82, 4);
  });
});
