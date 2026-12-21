import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Download, RefreshCw, Search, Trash2, X } from 'lucide-react';
import {
  EMBEDDING_ESTIMATED_MB,
  isDeviceModelOptedIn,
  setDeviceModelOptIn,
  sharedOnDeviceModels,
} from '../../lib/ml/workerManager';
import { Bm25Index, type SearchDocument } from './bm25';
import {
  DEFAULT_SEARCH_MODE,
  combineKeywordAndSemantic,
  matchesSearchFilters,
  type SearchFilters,
  type SearchMode,
  type UnifiedSearchResult,
} from './hybrid';
import { createIndexedDbSearchStorage, syncSearchIndex } from './indexStore';
import {
  embedAndStoreDocuments,
  fetchAllowlistedDocuments,
  querySemanticSimilar,
} from './searchRepo';
import { SEARCH_ALLOWLIST } from './sources';

const SOURCE_LABELS = new Map<string, string>(
  SEARCH_ALLOWLIST.map((entry) => [entry.table, entry.label])
);

export interface SearchScreenProps {
  coupleId: string;
  todayIso: string;
  myUserId: string;
  partnerName: string;
  semanticConsentEnabled: boolean;
  onBack: () => void;
  onOpenEntry?: (sourceTable: string, sourceId: string) => void;
  askArchiveSlot?: (docs: ReadonlyArray<SearchDocument>, hybridAvailable: boolean) => ReactNode;
}

const DEFAULT_FILTERS: SearchFilters = {
  sourceTable: '',
  dateFrom: '',
  dateTo: '',
  authorScope: 'all',
};

export function SearchScreen({
  coupleId,
  todayIso,
  myUserId,
  partnerName,
  semanticConsentEnabled,
  onBack,
  onOpenEntry,
  askArchiveSlot,
}: SearchScreenProps) {
  const storage = useMemo(() => createIndexedDbSearchStorage(), []);
  const [docs, setDocs] = useState<SearchDocument[]>([]);
  const [indexStatus, setIndexStatus] = useState('Not loaded yet.');
  const [rebuilding, setRebuilding] = useState(false);

  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SearchMode>(DEFAULT_SEARCH_MODE);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const [optedIn, setOptedIn] = useState(() => isDeviceModelOptedIn('semantic_search'));
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadFile, setDownloadFile] = useState<string | null>(null);
  const [semanticBusy, setSemanticBusy] = useState(false);
  const [semanticNotice, setSemanticNotice] = useState<string | null>(null);
  const [semanticHits, setSemanticHits] = useState<Array<{ key: string; similarity: number }>>([]);
  const [activeSubView, setActiveSubView] = useState<'search' | 'archive'>('search');

  const bm25Index = useMemo(() => {
    const idx = new Bm25Index();
    for (const d of docs) idx.addDocument(d);
    return idx;
  }, [docs]);

  const docsByKey = useMemo(() => new Map(docs.map((d) => [d.key, d])), [docs]);

  async function refreshIndex(buildEmbeddings = false) {
    setRebuilding(true);
    setIndexStatus('Syncing allowlisted entries...');
    try {
      const fresh = await fetchAllowlistedDocuments(coupleId, todayIso);
      const summary = await syncSearchIndex(storage, fresh);
      const storedDocs = await storage.getAll();
      setDocs(storedDocs);
      setIndexStatus(
        `Indexed ${summary.total} entries (${summary.upserted} updated, ${summary.removed} removed).`
      );

      if (buildEmbeddings && semanticConsentEnabled && optedIn && storedDocs.length > 0) {
        setSemanticBusy(true);
        setSemanticNotice('Building on-device embeddings...');
        try {
          const emb = await embedAndStoreDocuments(storedDocs, (p) => {
            if (p.progress !== undefined) setDownloadProgress(Math.round(p.progress));
            if (p.file) setDownloadFile(p.file);
          });
          setSemanticNotice(`Embeddings synced (${emb.stored} saved, ${emb.skipped} skipped).`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Embedding build failed.';
          setSemanticNotice(`Semantic indexing stopped (${msg}). Using keyword search.`);
          setMode('keyword');
        } finally {
          setSemanticBusy(false);
          setDownloadProgress(null);
          setDownloadFile(null);
        }
      }
    } catch {
      setIndexStatus('Could not refresh index. Showing cached entries.');
      const cached = await storage.getAll();
      setDocs(cached);
    } finally {
      setRebuilding(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      const cached = await storage.getAll();
      if (active && cached.length > 0) {
        setDocs(cached);
        setIndexStatus(`Loaded ${cached.length} cached entries.`);
      }
      if (active) await refreshIndex(false);
    }
    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, todayIso]);

  useEffect(() => {
    if (mode !== 'hybrid' || !query.trim() || !semanticConsentEnabled || !optedIn) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        setSemanticBusy(true);
        try {
          const hits = await querySemanticSimilar(query, 30, (p) => {
            if (!active) return;
            if (p.progress !== undefined) setDownloadProgress(Math.round(p.progress));
            if (p.file) setDownloadFile(p.file);
          });
          if (active) {
            setSemanticHits(hits);
            setSemanticNotice(null);
          }
        } catch {
          if (active) {
            setSemanticHits([]);
            setMode('keyword');
            setSemanticNotice('Semantic search unavailable. Switched to keyword search.');
          }
        } finally {
          if (active) {
            setSemanticBusy(false);
            setDownloadProgress(null);
            setDownloadFile(null);
          }
        }
      })();
    }, 280);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [mode, query, semanticConsentEnabled, optedIn]);

  async function handleEnableSemantic() {
    if (!semanticConsentEnabled) {
      setSemanticNotice('Turn on Semantic search under Us, Insights, Model consent first.');
      return;
    }
    setDeviceModelOptIn('semantic_search', true);
    setOptedIn(true);
    setMode('hybrid');
    await refreshIndex(true);
  }

  function handleCancelDownload() {
    sharedOnDeviceModels.cancel();
    setSemanticBusy(false);
    setDownloadProgress(null);
    setDownloadFile(null);
    setMode('keyword');
    setSemanticNotice('Download cancelled. Using keyword search.');
  }

  async function handleUnloadModel() {
    await sharedOnDeviceModels.unload();
    setSemanticNotice('Embedding model unloaded from memory.');
    setMode('keyword');
  }

  const effectiveSemanticHits =
    mode === 'hybrid' && query.trim() && semanticConsentEnabled && optedIn ? semanticHits : [];

  const results: UnifiedSearchResult[] = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const kwHits = bm25Index
      .search(trimmed, 50)
      .filter((h) => matchesSearchFilters(h.doc, filters, myUserId));

    if (mode === 'hybrid' && effectiveSemanticHits.length > 0) {
      const filteredSem = effectiveSemanticHits.filter((s) => {
        const doc = docsByKey.get(s.key);
        return doc ? matchesSearchFilters(doc, filters, myUserId) : false;
      });
      return combineKeywordAndSemantic(docsByKey, kwHits, filteredSem, 25);
    }

    return kwHits.slice(0, 25).map((h) => ({
      doc: h.doc,
      snippet: h.snippet,
      score: h.score,
      bm25Score: h.score,
      semanticScore: 0,
      mode: 'keyword',
    }));
  }, [query, bm25Index, docsByKey, filters, myUserId, mode, effectiveSemanticHits]);

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 rounded-xl bg-raised border border-line text-fg text-sm flex items-center gap-1.5 hover:border-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <h2 className="font-display text-2xl font-semibold text-fg">Search</h2>
        <button
          type="button"
          onClick={() => void refreshIndex(mode === 'hybrid' && optedIn && semanticConsentEnabled)}
          disabled={rebuilding}
          aria-label="Rebuild index"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line text-accent flex items-center justify-center hover:border-accent disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <RefreshCw className={`w-4 h-4 ${rebuilding ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {askArchiveSlot && (
        <div role="tablist" aria-label="Search view" className="grid grid-cols-2 gap-1 p-1 surface-card rounded-2xl">
          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'search'}
            onClick={() => setActiveSubView('search')}
            className={`min-h-[44px] rounded-xl text-sm font-medium border cursor-pointer ${
              activeSubView === 'search'
                ? 'bg-raised text-accent border-accent'
                : 'text-muted border-transparent hover:text-fg'
            }`}
          >
            Search
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === 'archive'}
            onClick={() => setActiveSubView('archive')}
            className={`min-h-[44px] rounded-xl text-sm font-medium border cursor-pointer ${
              activeSubView === 'archive'
                ? 'bg-raised text-accent border-accent'
                : 'text-muted border-transparent hover:text-fg'
            }`}
          >
            Ask the Archive
          </button>
        </div>
      )}

      {activeSubView === 'archive' && askArchiveSlot ? (
        askArchiveSlot(docs, mode === 'hybrid' && optedIn && semanticConsentEnabled)
      ) : (
        <>
          <section className="surface-card rounded-2xl p-4 space-y-3">
            <label htmlFor="archive-search-input" className="sr-only">
              Search shared entries
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="archive-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search English, Bangla, or Banglish..."
                className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-raised border border-line text-base text-fg placeholder:text-muted focus:outline-none focus:border-accent"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-0 top-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Search mode">
                <button
                  type="button"
                  aria-pressed={mode === 'keyword'}
                  onClick={() => setMode('keyword')}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-medium border cursor-pointer ${
                    mode === 'keyword'
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-raised text-muted border-line hover:text-fg'
                  }`}
                >
                  Keyword
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'hybrid'}
                  onClick={() => {
                    if (!optedIn || !semanticConsentEnabled) {
                      setSemanticNotice(
                        semanticConsentEnabled
                          ? `Opt in below to download the ~${EMBEDDING_ESTIMATED_MB} MB embedding model on this device.`
                          : 'Enable Semantic search under Us, Insights, Model consent to use hybrid mode.'
                      );
                      return;
                    }
                    setMode('hybrid');
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-medium border cursor-pointer ${
                    mode === 'hybrid'
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-raised text-muted border-line hover:text-fg'
                  }`}
                >
                  Hybrid
                </button>
              </div>

              <button
                type="button"
                aria-expanded={showFilters}
                onClick={() => setShowFilters((v) => !v)}
                className="min-h-[44px] px-3 rounded-xl text-xs text-muted border border-line bg-raised hover:text-fg hover:border-accent cursor-pointer"
              >
                {showFilters ? 'Hide filters' : 'Filters'}
              </button>
            </div>

            {showFilters && (
              <div className="pt-2 border-t border-line grid grid-cols-1 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs text-muted">Kind</span>
                  <select
                    value={filters.sourceTable}
                    onChange={(e) => setFilters((f) => ({ ...f, sourceTable: e.target.value }))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-raised border border-line text-base text-fg focus:outline-none focus:border-accent"
                  >
                    <option value="">All allowed sources</option>
                    {SEARCH_ALLOWLIST.map((entry) => (
                      <option key={entry.table} value={entry.table}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">From</span>
                    <input
                      type="date"
                      value={filters.dateFrom}
                      onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                      className="w-full min-h-[44px] px-2.5 rounded-xl bg-raised border border-line text-base text-fg focus:outline-none focus:border-accent"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">To</span>
                    <input
                      type="date"
                      value={filters.dateTo}
                      onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                      className="w-full min-h-[44px] px-2.5 rounded-xl bg-raised border border-line text-base text-fg focus:outline-none focus:border-accent"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs text-muted">Author</span>
                  <select
                    value={filters.authorScope}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        authorScope: e.target.value as SearchFilters['authorScope'],
                      }))
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-raised border border-line text-base text-fg focus:outline-none focus:border-accent"
                  >
                    <option value="all">Either of us</option>
                    <option value="me">Written by me</option>
                    <option value="partner">Written by {partnerName}</option>
                  </select>
                </label>
              </div>
            )}

            <div className="pt-2 border-t border-line space-y-2 text-xs text-muted">
              <p>{indexStatus}</p>
              <p>
                Private Drawer, Repair, daily answers, locked letters, undrawn Reasons, and drafts are excluded.
              </p>

              {!optedIn && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span>
                    Optional semantic model: multilingual-e5-small q8 (~{EMBEDDING_ESTIMATED_MB} MB download).
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleEnableSemantic()}
                    className="min-h-[44px] px-3 rounded-xl bg-raised border border-accent text-accent text-xs font-medium flex items-center gap-1.5 hover:bg-accent hover:text-on-accent cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Opt in on this device
                  </button>
                </div>
              )}

              {optedIn && !semanticBusy && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span>Semantic model enabled on this device (keyword stays default).</span>
                  <button
                    type="button"
                    onClick={() => void handleUnloadModel()}
                    className="min-h-[44px] px-3 rounded-xl bg-raised border border-line text-muted text-xs flex items-center gap-1.5 hover:text-fg hover:border-accent cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Unload model
                  </button>
                </div>
              )}

              {semanticBusy && (
                <div className="rounded-xl bg-raised border border-line p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-fg">
                      {downloadProgress !== null
                        ? `Downloading model (${downloadProgress}%)`
                        : 'Running embedding worker...'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelDownload}
                      className="min-h-[44px] px-3 rounded-xl border border-accent-alt text-fg text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  {downloadProgress !== null && (
                    <div className="w-full h-2 rounded-full bg-surface overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, downloadProgress))}%` }}
                      />
                    </div>
                  )}
                  {downloadFile && <p className="text-[11px] text-muted truncate">{downloadFile}</p>}
                </div>
              )}

              {semanticNotice && (
                <p role="status" className="text-accent">
                  {semanticNotice}
                </p>
              )}
            </div>
          </section>

          <section className="space-y-2.5" aria-label="Search results">
            {!query.trim() ? (
              <p className="text-xs text-muted text-center py-6">
                Type a word or phrase to search shared entries. Keyword search runs locally with no download.
              </p>
            ) : results.length === 0 ? (
              <p className="text-xs text-muted text-center py-6">
                No matching entries found for the current query and filters.
              </p>
            ) : (
              results.map((hit) => {
                const kindLabel = SOURCE_LABELS.get(hit.doc.sourceTable) ?? hit.doc.sourceTable;
                return (
                  <article
                    key={hit.doc.key}
                    className="surface-card rounded-2xl p-4 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-accent font-medium">{kindLabel}</span>
                      <span className="text-muted tabular-nums">{hit.doc.dateIso}</span>
                    </div>
                    <h3 className="font-display text-lg text-fg leading-snug">{hit.doc.title}</h3>
                    <p className="text-sm text-muted leading-relaxed">{hit.snippet}</p>
                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-muted tabular-nums">
                      <span>
                        {hit.doc.authorId === myUserId ? 'You' : partnerName} · {hit.mode}
                      </span>
                      {onOpenEntry && (
                        <button
                          type="button"
                          onClick={() => onOpenEntry(hit.doc.sourceTable, hit.doc.sourceId)}
                          className="min-h-[44px] px-3 rounded-xl text-xs text-accent border border-line hover:border-accent cursor-pointer"
                        >
                          Open
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </>
      )}
    </div>
  );
}
