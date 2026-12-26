import { describe, expect, it } from 'vitest';
import { createMemorySearchStorage, makeDocumentKey, syncSearchIndex } from './indexStore';

describe('search indexStore incremental sync', () => {
  it('upserts changed rows, skips unchanged updatedAt, prunes removed rows, and rejects denylisted sources', async () => {
    const storage = createMemorySearchStorage();

    const first = await syncSearchIndex(storage, [
      {
        key: makeDocumentKey('timeline_entries', 'a'),
        sourceTable: 'timeline_entries',
        sourceId: 'a',
        title: 'Morning coffee',
        body: 'Shared quiet breakfast.',
        dateIso: '2026-06-01',
        authorId: 'u1',
        updatedAt: '2026-06-01T08:00:00Z',
      },
      {
        key: makeDocumentKey('vault_items', 'secret-1'),
        sourceTable: 'vault_items',
        sourceId: 'secret-1',
        title: 'Private gift idea',
        body: 'Should never enter search index.',
        dateIso: '2026-06-01',
        authorId: 'u1',
        updatedAt: '2026-06-01T08:00:00Z',
      },
      {
        key: makeDocumentKey('repair_entries', 'rep-1'),
        sourceTable: 'repair_entries',
        sourceId: 'rep-1',
        title: 'Repair note',
        body: 'Should never enter search index.',
        dateIso: '2026-06-01',
        authorId: 'u1',
        updatedAt: '2026-06-01T08:00:00Z',
      },
    ]);

    expect(first).toEqual({
      upserted: 1,
      removed: 0,
      unchanged: 0,
      rejected: 2,
      total: 1,
    });

    const second = await syncSearchIndex(storage, [
      {
        key: makeDocumentKey('timeline_entries', 'a'),
        sourceTable: 'timeline_entries',
        sourceId: 'a',
        title: 'Morning coffee',
        body: 'Shared quiet breakfast.',
        dateIso: '2026-06-01',
        authorId: 'u1',
        updatedAt: '2026-06-01T08:00:00Z',
      },
    ]);
    expect(second.unchanged).toBe(1);
    expect(second.upserted).toBe(0);

    const third = await syncSearchIndex(storage, [
      {
        key: makeDocumentKey('timeline_entries', 'a'),
        sourceTable: 'timeline_entries',
        sourceId: 'a',
        title: 'Morning coffee updated',
        body: 'Shared quiet breakfast with bread.',
        dateIso: '2026-06-01',
        authorId: 'u1',
        updatedAt: '2026-06-01T09:00:00Z',
      },
    ]);
    expect(third.upserted).toBe(1);
    expect(third.unchanged).toBe(0);

    const fourth = await syncSearchIndex(storage, []);
    expect(fourth.removed).toBe(1);
    expect(fourth.total).toBe(0);
    expect(await storage.getAll()).toEqual([]);
  });
});
