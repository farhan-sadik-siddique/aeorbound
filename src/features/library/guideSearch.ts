import { Bm25Index, type SearchDocument } from '../../lib/bm25';
import type { GuideDocument } from './types';

export interface GuideSearchIndex {
  search: (query: string) => GuideDocument[];
}

/**
 * Builds a strictly in-memory BM25 index over public Understanding Library guides.
 * Public guides are never written to public.search_embeddings or the private couple
 * IndexedDB search store.
 */
export function buildGuideSearchIndex(guides: ReadonlyArray<GuideDocument>): GuideSearchIndex {
  const byId = new Map<string, GuideDocument>();
  const index = new Bm25Index({ titleWeight: 3 });

  for (const guide of guides) {
    byId.set(guide.id, guide);
    const doc: SearchDocument = {
      key: `guide:${guide.id}`,
      sourceTable: 'public_guides',
      sourceId: guide.id,
      title: `${guide.title} ${guide.summary}`,
      body: `${guide.what_this_is_not} ${guide.body}`,
      dateIso: guide.last_reviewed,
      authorId: null,
      updatedAt: guide.last_reviewed,
    };
    index.addDocument(doc);
  }

  return {
    search(query: string): GuideDocument[] {
      const trimmed = query.trim();
      if (!trimmed) return [...guides];
      return index
        .search(trimmed, guides.length)
        .map((hit) => byId.get(hit.doc.sourceId))
        .filter((g): g is GuideDocument => g !== undefined);
    },
  };
}
