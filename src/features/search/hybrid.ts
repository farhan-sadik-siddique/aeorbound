import type { Bm25Hit, SearchDocument } from './bm25';

export type SearchMode = 'keyword' | 'hybrid';

/**
 * Default search mode stays 'keyword' until real multilingual-e5-small
 * evaluation beats keyword retrieval on at least 2 languages on cross-lingual
 * and non-lexical paraphrase queries.
 */
export const DEFAULT_SEARCH_MODE: SearchMode = 'keyword';

export const RRF_K = 60;

export function formatE5Query(text: string): string {
  return `query: ${text.trim()}`;
}

export function formatE5Passage(title: string, body: string): string {
  const joined = [title.trim(), body.trim()].filter(Boolean).join('. ');
  return `passage: ${joined}`;
}

export function cosineSimilarity(a: ReadonlyArray<number>, b: ReadonlyArray<number>): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom <= 1e-12 ? 0 : dot / denom;
}

export interface RankedRef {
  key: string;
  score: number;
}

export interface RrfResult {
  key: string;
  rrfScore: number;
  bm25Rank: number | null;
  semanticRank: number | null;
}

export function reciprocalRankFusion(
  bm25Hits: ReadonlyArray<RankedRef>,
  semanticHits: ReadonlyArray<RankedRef>,
  k = RRF_K
): RrfResult[] {
  const map = new Map<string, RrfResult>();

  bm25Hits.forEach((hit, idx) => {
    if (hit.score <= 0) return;
    const rank = idx + 1;
    const prev = map.get(hit.key) ?? {
      key: hit.key,
      rrfScore: 0,
      bm25Rank: null,
      semanticRank: null,
    };
    prev.rrfScore += 1 / (k + rank);
    prev.bm25Rank = rank;
    map.set(hit.key, prev);
  });

  semanticHits.forEach((hit, idx) => {
    if (hit.score <= 0) return;
    const rank = idx + 1;
    const prev = map.get(hit.key) ?? {
      key: hit.key,
      rrfScore: 0,
      bm25Rank: null,
      semanticRank: null,
    };
    prev.rrfScore += 1 / (k + rank);
    prev.semanticRank = rank;
    map.set(hit.key, prev);
  });

  return [...map.values()].sort((a, b) => {
    if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
    return a.key.localeCompare(b.key);
  });
}

export interface SearchFilters {
  sourceTable: string; // '' for all
  dateFrom: string; // YYYY-MM-DD or ''
  dateTo: string; // YYYY-MM-DD or ''
  authorScope: 'all' | 'me' | 'partner';
}

export function matchesSearchFilters(
  doc: SearchDocument,
  filters: SearchFilters,
  myUserId: string
): boolean {
  if (filters.sourceTable && doc.sourceTable !== filters.sourceTable) {
    return false;
  }
  if (filters.dateFrom && doc.dateIso < filters.dateFrom) {
    return false;
  }
  if (filters.dateTo && doc.dateIso > filters.dateTo) {
    return false;
  }
  if (filters.authorScope === 'me' && doc.authorId !== myUserId) {
    return false;
  }
  if (filters.authorScope === 'partner' && (!doc.authorId || doc.authorId === myUserId)) {
    return false;
  }
  return true;
}

export interface UnifiedSearchResult {
  doc: SearchDocument;
  snippet: string;
  score: number;
  bm25Score: number;
  semanticScore: number;
  mode: SearchMode;
}

export function combineKeywordAndSemantic(
  docsByKey: ReadonlyMap<string, SearchDocument>,
  bm25Hits: ReadonlyArray<Bm25Hit>,
  semanticHits: ReadonlyArray<{ key: string; similarity: number }>,
  limit = 20
): UnifiedSearchResult[] {
  const bm25ByKey = new Map(bm25Hits.map((h) => [h.doc.key, h]));
  const semByKey = new Map(semanticHits.map((s) => [s.key, s.similarity]));

  const fused = reciprocalRankFusion(
    bm25Hits.map((h) => ({ key: h.doc.key, score: h.score })),
    semanticHits.map((s) => ({ key: s.key, score: s.similarity }))
  );

  const out: UnifiedSearchResult[] = [];
  for (const row of fused) {
    const doc = docsByKey.get(row.key);
    if (!doc) continue;
    const kw = bm25ByKey.get(row.key);
    const semScore = semByKey.get(row.key) ?? 0;
    const snippetSource = kw?.snippet ?? (doc.body || doc.title).slice(0, 140);
    out.push({
      doc,
      snippet: snippetSource,
      score: row.rrfScore,
      bm25Score: kw?.score ?? 0,
      semanticScore: semScore,
      mode: 'hybrid',
    });
    if (out.length >= limit) break;
  }
  return out;
}

export async function sha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic non-crypto fallback only for environments without Web Crypto.
  let h1 = 0x811c9dc5;
  for (const byte of data) {
    h1 ^= byte;
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0');
}
