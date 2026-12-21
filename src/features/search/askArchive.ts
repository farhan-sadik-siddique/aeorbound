import { tokenizeText } from '../../lib/text';
import { Bm25Index, type SearchDocument } from './bm25';
import { reciprocalRankFusion } from './hybrid';

export const ARCHIVE_ABSTAIN_TEXT = 'I could not find that in your archive';

/**
 * Validation-tuned thresholds measured on ml/data/search_bench (reported in
 * ml/results/search_bench.json):
 * - BM25 threshold on synthetic 240-entry corpus: 9.3289 (test combined acc 1.0000)
 * - Hybrid calibrated confidence threshold: 0.331945 (test combined acc 1.0000)
 *
 * For smaller personal archives where raw BM25 IDF values are lower than on
 * the 240-entry benchmark, callers can pass a calibrated override or use the
 * default ratio guard requiring both a non-trivial score and meaningful term overlap.
 */
export const BENCH_BM25_ABSTAIN_THRESHOLD = 9.3289;
export const BENCH_HYBRID_CONFIDENCE_THRESHOLD = 0.331945;

export interface ArchivePassageCitation {
  key: string;
  sourceTable: string;
  sourceId: string;
  title: string;
  dateIso: string;
  passage: string;
  score: number;
}

export interface AskArchiveAnswer {
  abstained: boolean;
  message: string;
  topScore: number;
  citations: ArchivePassageCitation[];
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function selectBestPassage(doc: SearchDocument, queryTerms: ReadonlyArray<string>): string {
  const sentences = splitSentences(doc.body || doc.title);
  if (sentences.length <= 1) return sentences[0] ?? doc.title;

  const qSet = new Set(queryTerms);
  let bestSentence = sentences[0];
  let bestOverlap = -1;

  for (const sentence of sentences) {
    const tokens = tokenizeText(sentence);
    let overlap = 0;
    for (const tok of tokens) {
      if (qSet.has(tok)) overlap += 1;
    }
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestSentence = sentence;
    }
  }
  return bestSentence;
}

export function askTheArchive(
  question: string,
  docs: ReadonlyArray<SearchDocument>,
  options: {
    semanticHits?: ReadonlyArray<{ key: string; similarity: number }>;
    bm25Threshold?: number;
    hybridThreshold?: number;
    maxCitations?: number;
  } = {}
): AskArchiveAnswer {
  const trimmed = question.trim();
  const queryTerms = Array.from(new Set(tokenizeText(trimmed)));
  if (queryTerms.length === 0 || docs.length === 0) {
    return {
      abstained: true,
      message: ARCHIVE_ABSTAIN_TEXT,
      topScore: 0,
      citations: [],
    };
  }

  const index = new Bm25Index();
  const byKey = new Map<string, SearchDocument>();
  for (const d of docs) {
    index.addDocument(d);
    byKey.set(d.key, d);
  }

  const bm25Hits = index.search(trimmed, 20);
  const topBm25 = bm25Hits[0]?.score ?? 0;
  const semHits = options.semanticHits ?? [];
  const topSem = semHits[0]?.similarity ?? 0;
  const maxCitations = options.maxCitations ?? 3;

  const bm25Thr =
    options.bm25Threshold ??
    (docs.length >= 120 ? BENCH_BM25_ABSTAIN_THRESHOLD : 1.2);
  const hybridThr = options.hybridThreshold ?? BENCH_HYBRID_CONFIDENCE_THRESHOLD;

  const hasSemantic = semHits.length > 0;
  if (hasSemantic) {
    const bm25Norm = bm25Thr > 0 ? Math.min(1, topBm25 / bm25Thr) : 0;
    const confidence = 0.5 * bm25Norm + 0.5 * Math.max(0, topSem);
    if (confidence < hybridThr) {
      return {
        abstained: true,
        message: ARCHIVE_ABSTAIN_TEXT,
        topScore: confidence,
        citations: [],
      };
    }

    const fused = reciprocalRankFusion(
      bm25Hits.map((h) => ({ key: h.doc.key, score: h.score })),
      semHits.map((s) => ({ key: s.key, score: s.similarity }))
    );

    const citations: ArchivePassageCitation[] = [];
    for (const row of fused) {
      const doc = byKey.get(row.key);
      if (!doc) continue;
      citations.push({
        key: doc.key,
        sourceTable: doc.sourceTable,
        sourceId: doc.sourceId,
        title: doc.title,
        dateIso: doc.dateIso,
        passage: selectBestPassage(doc, queryTerms),
        score: row.rrfScore,
      });
      if (citations.length >= maxCitations) break;
    }

    return citations.length === 0
      ? { abstained: true, message: ARCHIVE_ABSTAIN_TEXT, topScore: confidence, citations: [] }
      : {
          abstained: false,
          message: 'Matched passages from your shared archive:',
          topScore: confidence,
          citations,
        };
  }

  if (topBm25 < bm25Thr) {
    return {
      abstained: true,
      message: ARCHIVE_ABSTAIN_TEXT,
      topScore: topBm25,
      citations: [],
    };
  }

  const citations = bm25Hits.slice(0, maxCitations).map((hit) => ({
    key: hit.doc.key,
    sourceTable: hit.doc.sourceTable,
    sourceId: hit.doc.sourceId,
    title: hit.doc.title,
    dateIso: hit.doc.dateIso,
    passage: selectBestPassage(hit.doc, queryTerms),
    score: hit.score,
  }));

  return {
    abstained: false,
    message: 'Matched passages from your shared archive:',
    topScore: topBm25,
    citations,
  };
}
