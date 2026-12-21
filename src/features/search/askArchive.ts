import { tokenizeText } from '../../lib/text';
import { Bm25Index, type SearchDocument } from './bm25';
import { reciprocalRankFusion } from './hybrid';

export const ARCHIVE_ABSTAIN_TEXT = 'I could not find that in your archive';

/**
 * Reference validation-tuned thresholds measured on ml/data/search_bench
 * (reported in ml/results/search_bench.json). Retained for transparency and
 * diagnostics; live Ask the Archive uses the corpus-size-invariant coverage
 * rule below so abstention does not break at any document count.
 */
export const BENCH_BM25_ABSTAIN_THRESHOLD = 9.3289;
export const BENCH_HYBRID_CONFIDENCE_THRESHOLD = 0.331945;

export const DEFAULT_MIN_TERM_COVERAGE = 0.5;
export const DEFAULT_MIN_SCORE_FLOOR = 0.35;

const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'of', 'to', 'in', 'on', 'at', 'for', 'with', 'about', 'by', 'from',
  'and', 'or', 'but', 'if', 'as', 'it', 'its', 'that', 'this', 'those',
  'these', 'we', 'us', 'our', 'you', 'your', 'me', 'my', 'i', 'he', 'she',
  'they', 'their', 'did', 'do', 'does', 'have', 'has', 'had', 'what',
  'where', 'when', 'who', 'why', 'how', 'which', 'can', 'could', 'would',
  'should', 'কি', 'কী', 'কে', 'কোন', 'কোথায়', 'কখন', 'কেন', 'আর', 'ও',
  'এ', 'এই', 'সে', 'সেই', 'আমি', 'তুমি', 'আমরা', 'আমার', 'তোমার', 'আমাদের',
  'er', 'ar', 'o', 'ei', 'ki', 'kothay', 'kokhon', 'amra', 'ami', 'tumi',
]);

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

function getContentTerms(text: string): string[] {
  const all = Array.from(new Set(tokenizeText(text)));
  const filtered = all.filter((tok) => !STOPWORDS.has(tok));
  return filtered.length > 0 ? filtered : all;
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

function computeTermCoverage(doc: SearchDocument, contentTerms: ReadonlyArray<string>): number {
  if (contentTerms.length === 0) return 0;
  const docTokens = new Set(tokenizeText(`${doc.title} ${doc.body}`));
  let matched = 0;
  for (const term of contentTerms) {
    if (docTokens.has(term)) matched += 1;
  }
  return matched / contentTerms.length;
}

export function askTheArchive(
  question: string,
  docs: ReadonlyArray<SearchDocument>,
  options: {
    semanticHits?: ReadonlyArray<{ key: string; similarity: number }>;
    bm25Threshold?: number;
    minTermCoverage?: number;
    minScoreFloor?: number;
    hybridThreshold?: number;
    maxCitations?: number;
  } = {}
): AskArchiveAnswer {
  const trimmed = question.trim();
  const contentTerms = getContentTerms(trimmed);
  if (contentTerms.length === 0 || docs.length === 0) {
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
  const topHit = bm25Hits[0];
  const topBm25 = topHit?.score ?? 0;
  const topCoverage = topHit ? computeTermCoverage(topHit.doc, contentTerms) : 0;
  const semHits = options.semanticHits ?? [];
  const topSem = semHits[0]?.similarity ?? 0;
  const maxCitations = options.maxCitations ?? 3;

  const minCoverage = options.minTermCoverage ?? DEFAULT_MIN_TERM_COVERAGE;
  const minFloor = options.minScoreFloor ?? DEFAULT_MIN_SCORE_FLOOR;
  const hybridThr = options.hybridThreshold ?? BENCH_HYBRID_CONFIDENCE_THRESHOLD;

  const passesKeywordRule =
    options.bm25Threshold !== undefined
      ? topBm25 >= options.bm25Threshold
      : topHit !== undefined && topCoverage >= minCoverage && topBm25 >= minFloor;

  const hasSemantic = semHits.length > 0;
  if (hasSemantic) {
    // Smooth, corpus-size-invariant BM25 normalization scaled by matched term count.
    const smoothScale = Math.max(1, contentTerms.length * 1.5);
    const bm25Norm = Math.min(1, topBm25 / smoothScale);
    const confidence = 0.5 * bm25Norm + 0.5 * Math.max(0, topSem);

    if (!passesKeywordRule && confidence < hybridThr) {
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
        passage: selectBestPassage(doc, contentTerms),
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

  if (!passesKeywordRule) {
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
    passage: selectBestPassage(hit.doc, contentTerms),
    score: hit.score,
  }));

  return {
    abstained: false,
    message: 'Matched passages from your shared archive:',
    topScore: topBm25,
    citations,
  };
}
