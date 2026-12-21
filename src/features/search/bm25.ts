import { normalizeSearchKey, tokenizeText } from '../../lib/text';

export interface SearchDocument {
  key: string;
  sourceTable: string;
  sourceId: string;
  title: string;
  body: string;
  dateIso: string;
  authorId: string | null;
  updatedAt: string;
}

export interface Bm25Hit {
  doc: SearchDocument;
  score: number;
  snippet: string;
  matchedTerms: string[];
}

export interface Bm25Options {
  k1?: number;
  b?: number;
  titleWeight?: number;
}

interface IndexedEntry {
  doc: SearchDocument;
  termFreqs: Map<string, number>;
  length: number;
}

/**
 * Pure-TypeScript BM25 keyword search index.
 * Matches against normalized search keys (NFC, Bengali digits to ASCII, ZWJ/ZWNJ stripped)
 * while keeping original document text untouched for display.
 */
export class Bm25Index {
  private readonly k1: number;
  private readonly b: number;
  private readonly titleWeight: number;
  private readonly docs = new Map<string, IndexedEntry>();
  private readonly docFreq = new Map<string, number>();
  private totalLength = 0;

  constructor(options: Bm25Options = {}) {
    this.k1 = options.k1 ?? 1.5;
    this.b = options.b ?? 0.75;
    this.titleWeight = options.titleWeight ?? 2;
  }

  get size(): number {
    return this.docs.size;
  }

  addDocument(doc: SearchDocument): void {
    if (this.docs.has(doc.key)) {
      this.removeDocument(doc.key);
    }

    const titleTokens = tokenizeText(doc.title);
    const bodyTokens = tokenizeText(doc.body);
    const termFreqs = new Map<string, number>();
    let length = 0;

    for (const token of titleTokens) {
      termFreqs.set(token, (termFreqs.get(token) ?? 0) + this.titleWeight);
      length += this.titleWeight;
    }
    for (const token of bodyTokens) {
      termFreqs.set(token, (termFreqs.get(token) ?? 0) + 1);
      length += 1;
    }

    for (const term of termFreqs.keys()) {
      this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
    }

    this.docs.set(doc.key, { doc, termFreqs, length });
    this.totalLength += length;
  }

  removeDocument(key: string): void {
    const existing = this.docs.get(key);
    if (!existing) return;

    for (const term of existing.termFreqs.keys()) {
      const nextDf = (this.docFreq.get(term) ?? 1) - 1;
      if (nextDf <= 0) this.docFreq.delete(term);
      else this.docFreq.set(term, nextDf);
    }

    this.totalLength -= existing.length;
    this.docs.delete(key);
  }

  clear(): void {
    this.docs.clear();
    this.docFreq.clear();
    this.totalLength = 0;
  }

  search(query: string, limit = 20): Bm25Hit[] {
    const queryTerms = Array.from(new Set(tokenizeText(query)));
    const docCount = this.docs.size;
    if (queryTerms.length === 0 || docCount === 0 || limit <= 0) return [];

    const avgDocLen = this.totalLength / Math.max(docCount, 1);
    const hits: Bm25Hit[] = [];

    for (const entry of this.docs.values()) {
      let score = 0;
      const matchedTerms: string[] = [];

      for (const term of queryTerms) {
        const tf = entry.termFreqs.get(term) ?? 0;
        if (tf === 0) continue;
        matchedTerms.push(term);

        const df = this.docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (docCount - df + 0.5) / (df + 0.5));
        const denom = tf + this.k1 * (1 - this.b + (this.b * entry.length) / Math.max(avgDocLen, 1));
        score += idf * ((tf * (this.k1 + 1)) / Math.max(denom, 1e-9));
      }

      if (score > 0) {
        hits.push({
          doc: entry.doc,
          score,
          snippet: buildSnippet(entry.doc.body || entry.doc.title, matchedTerms),
          matchedTerms,
        });
      }
    }

    hits.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.doc.dateIso !== a.doc.dateIso) return b.doc.dateIso.localeCompare(a.doc.dateIso);
      return a.doc.key.localeCompare(b.doc.key);
    });

    return hits.slice(0, limit);
  }
}

export function buildSnippet(
  displayText: string,
  matchedTerms: ReadonlyArray<string>,
  maxLength = 140
): string {
  const clean = displayText.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;

  const chars = Array.from(clean);
  if (chars.length <= maxLength) return clean;

  const normalized = normalizeSearchKey(clean);
  let matchPos = -1;
  for (const term of matchedTerms) {
    const idx = normalized.indexOf(term);
    if (idx !== -1 && (matchPos === -1 || idx < matchPos)) {
      matchPos = idx;
    }
  }

  const approxStart = matchPos > 40 ? Math.max(0, matchPos - 40) : 0;
  const start = Math.min(approxStart, Math.max(0, chars.length - maxLength));
  const end = Math.min(chars.length, start + maxLength);
  const slice = chars.slice(start, end).join('').trim();
  const prefix = start > 0 ? '...' : '';
  const suffix = end < chars.length ? '...' : '';
  return `${prefix}${slice}${suffix}`;
}
