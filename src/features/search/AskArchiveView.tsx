import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { SearchDocument } from './bm25';
import {
  ARCHIVE_ABSTAIN_TEXT,
  BENCH_BM25_ABSTAIN_THRESHOLD,
  BENCH_HYBRID_CONFIDENCE_THRESHOLD,
  askTheArchive,
  type AskArchiveAnswer,
} from './askArchive';
import { querySemanticSimilar } from './searchRepo';
import { SEARCH_ALLOWLIST } from './sources';

const SOURCE_LABELS = new Map<string, string>(
  SEARCH_ALLOWLIST.map((entry) => [entry.table, entry.label])
);

interface AskArchiveViewProps {
  docs: ReadonlyArray<SearchDocument>;
  hybridAvailable: boolean;
  askArchiveConsentEnabled: boolean;
  onOpenEntry?: (sourceTable: string, sourceId: string) => void;
}

export function AskArchiveView({
  docs,
  hybridAvailable,
  askArchiveConsentEnabled,
  onOpenEntry,
}: AskArchiveViewProps) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<AskArchiveAnswer | null>(null);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim() || !askArchiveConsentEnabled) return;
    setBusy(true);
    try {
      let semanticHits: Array<{ key: string; similarity: number }> = [];
      if (hybridAvailable) {
        try {
          semanticHits = await querySemanticSimilar(question, 15);
        } catch {
          semanticHits = [];
        }
      }
      const res = askTheArchive(question, docs, { semanticHits });
      setAnswer(res);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface-card rounded-2xl p-4 space-y-3" aria-label="Ask the Archive">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl font-semibold text-fg flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-accent" /> Ask the Archive
        </h3>
        <span className="text-xs px-2 py-0.5 rounded-full border border-line text-muted">
          Experimental
        </span>
      </div>

      <p className="text-xs text-muted leading-relaxed">
        Extractive only. Returns exact sentences from allowlisted entries with source links. No generative language model is used.
      </p>

      {!askArchiveConsentEnabled ? (
        <p className="text-xs text-fg bg-raised border border-line rounded-xl px-3 py-2.5">
          Turn on Ask the Archive under Us, Insights, Model consent to use this screen.
        </p>
      ) : (
        <form onSubmit={(e) => void handleAsk(e)} className="space-y-2.5">
          <label htmlFor="ask-archive-input" className="sr-only">
            Ask a question about your shared archive
          </label>
          <input
            id="ask-archive-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Where did we drink tea in the rain?"
            className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-raised border border-line text-base text-fg placeholder:text-muted focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Searching...' : 'Find passages'}
          </button>
        </form>
      )}

      {answer && (
        <div className="pt-2 border-t border-line space-y-2.5">
          {answer.abstained ? (
            <p role="status" className="text-sm text-fg bg-raised border border-line rounded-xl px-3.5 py-3">
              {ARCHIVE_ABSTAIN_TEXT}
            </p>
          ) : (
            <>
              <p className="text-xs text-muted">{answer.message}</p>
              <ul className="space-y-2">
                {answer.citations.map((cit) => (
                  <li
                    key={cit.key}
                    className="rounded-xl bg-raised border border-line p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-accent font-medium">
                        {SOURCE_LABELS.get(cit.sourceTable) ?? cit.sourceTable}
                      </span>
                      <span className="text-muted tabular-nums">{cit.dateIso}</span>
                    </div>
                    <p className="text-xs font-medium text-fg">{cit.title}</p>
                    <blockquote className="text-sm text-fg leading-relaxed border-l-2 border-accent pl-2.5">
                      {cit.passage}
                    </blockquote>
                    {onOpenEntry && (
                      <button
                        type="button"
                        onClick={() => onOpenEntry(cit.sourceTable, cit.sourceId)}
                        className="min-h-[44px] px-3 rounded-xl border border-line text-xs text-accent hover:border-accent cursor-pointer"
                      >
                        Open source
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="text-[11px] text-muted tabular-nums">
            Benchmark thresholds: BM25 {BENCH_BM25_ABSTAIN_THRESHOLD.toFixed(2)}, hybrid confidence{' '}
            {BENCH_HYBRID_CONFIDENCE_THRESHOLD.toFixed(3)}.
          </p>
        </div>
      )}
    </section>
  );
}
