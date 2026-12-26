import { describe, expect, it } from 'vitest';
import { Bm25Index, buildSnippet } from './bm25';

describe('Bm25Index', () => {
  it('ranks relevant English, Bangla conjuncts, and Banglish entries cleanly', () => {
    const idx = new Bm25Index();
    idx.addDocument({
      key: 'timeline_entries:1',
      sourceTable: 'timeline_entries',
      sourceId: '1',
      title: 'বৃষ্টির সন্ধ্যা',
      body: 'আজকে বিশ্বাস আর ক্ষমা নিয়ে দীর্ঘ কথা হয়েছে। ২০২৬ সালের স্মৃতি।',
      dateIso: '2026-04-10',
      authorId: 'u1',
      updatedAt: '2026-04-10T10:00:00Z',
    });
    idx.addDocument({
      key: 'timeline_entries:2',
      sourceTable: 'timeline_entries',
      sourceId: '2',
      title: 'Rainy rooftop tea',
      body: 'We sat with warm tea and quiet music after work.',
      dateIso: '2026-05-01',
      authorId: 'u2',
      updatedAt: '2026-05-01T10:00:00Z',
    });
    idx.addDocument({
      key: 'timeline_entries:3',
      sourceTable: 'timeline_entries',
      sourceId: '3',
      title: 'Chader upore cha',
      body: 'Brishtir pore chade boshe adda dilam.',
      dateIso: '2026-05-02',
      authorId: 'u1',
      updatedAt: '2026-05-02T10:00:00Z',
    });

    // Bangla conjunct with ZWJ/ZWNJ variation and ASCII digits matching Bengali digits.
    const bnHits = idx.search('বিশ্বা\u200cস 2026');
    expect(bnHits.length).toBeGreaterThanOrEqual(1);
    expect(bnHits[0].doc.sourceId).toBe('1');
    expect(bnHits[0].snippet).toContain('২০২৬');

    const enHits = idx.search('rooftop tea');
    expect(enHits[0].doc.sourceId).toBe('2');

    const banglishHits = idx.search('chade adda');
    expect(banglishHits[0].doc.sourceId).toBe('3');
  });

  it('replaces updated documents and drops deleted ones cleanly', () => {
    const idx = new Bm25Index();
    idx.addDocument({
      key: 'bucket_items:1',
      sourceTable: 'bucket_items',
      sourceId: '1',
      title: 'Visit Sylhet',
      body: 'Tea gardens in winter.',
      dateIso: '2026-03-01',
      authorId: 'u1',
      updatedAt: '2026-03-01T00:00:00Z',
    });
    expect(idx.size).toBe(1);
    expect(idx.search('sylhet').length).toBe(1);

    idx.addDocument({
      key: 'bucket_items:1',
      sourceTable: 'bucket_items',
      sourceId: '1',
      title: 'Visit Coxs Bazar',
      body: 'Long walk by the shore.',
      dateIso: '2026-03-02',
      authorId: 'u1',
      updatedAt: '2026-03-02T00:00:00Z',
    });
    expect(idx.size).toBe(1);
    expect(idx.search('sylhet').length).toBe(0);
    expect(idx.search('shore').length).toBe(1);

    idx.removeDocument('bucket_items:1');
    expect(idx.size).toBe(0);
    expect(idx.search('shore').length).toBe(0);
  });

  it('builds bounded snippets without throwing on long Unicode text', () => {
    const longText = `${'শান্ত সন্ধ্যা '.repeat(20)}বিশ্বাস এবং স্বপ্ন ${'একসাথে থাকা '.repeat(20)}`;
    const snippet = buildSnippet(longText, ['বিশ্বাস'], 100);
    expect(snippet.length).toBeLessThanOrEqual(110);
    expect(snippet).toContain('বিশ্বাস');
  });
});
