import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Button, Card } from '../../ui';
import { BarChart } from '../../ui/charts/SvgCharts';

interface BaselineMetricEntry {
  value: number;
  direction: string;
  tolerance: number;
  unit: string;
  label: string;
  status_vs_baseline: string;
}

interface BaselinePayload {
  schema_version: number;
  metrics: Record<string, BaselineMetricEntry>;
  where_it_lost: string[];
}

export interface EvaluationScreenProps {
  onBack: () => void;
  onOpenDemo: () => void;
}

const MODEL_CARDS: ReadonlyArray<{ label: string; path: string }> = [
  { label: 'cycle_forecast', path: 'docs/model-cards/cycle_forecast.md' },
  { label: 'card_picker', path: 'docs/model-cards/card_picker.md' },
  { label: 'preference_ranking', path: 'docs/model-cards/preference_ranking.md' },
  { label: 'attunement_schedule', path: 'docs/model-cards/attunement_schedule.md' },
  { label: 'pattern_findings', path: 'docs/model-cards/pattern_findings.md' },
  { label: 'change_detection', path: 'docs/model-cards/change_detection.md' },
  { label: 'multilingual_retrieval', path: 'docs/model-cards/multilingual_retrieval.md' },
  { label: 'bangla_sentiment', path: 'docs/model-cards/bangla_sentiment.md' },
];

export default function EvaluationScreen({ onBack, onOpenDemo }: EvaluationScreenProps) {
  const [payload, setPayload] = useState<BaselinePayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    import('../../../ml/reports/baseline_metrics.json')
      .then((mod) => {
        if (!active) return;
        setPayload(mod.default as BaselinePayload);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Could not load evaluation metrics.');
      });
    return () => {
      active = false;
    };
  }, []);

  const rows = payload ? Object.entries(payload.metrics) : [];
  const ratioChartData = rows
    .filter(([, m]) => m.unit === 'ratio' || m.unit === 'mrr' || m.unit === 'f1')
    .slice(0, 6)
    .map(([key, m]) => ({
      label: key.split('.')[0].slice(0, 10),
      value: Number(m.value.toFixed(3)),
    }));

  return (
    <div className="min-h-screen bg-page text-fg flex flex-col items-center">
      <main className="w-full max-w-2xl px-4 py-6 space-y-5 flex-1">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-semibold text-fg">Model evaluation</h1>
            <p className="text-xs text-muted">
              Generated directly from ml/results/*.json and ml/reports/baseline_metrics.json, including where models lost.
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-fg hover:border-accent cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </header>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onOpenDemo}>
            Try live #demo
          </Button>
        </div>

        {errorMsg ? (
          <Card role="alert" className="p-4 text-xs text-fg bg-accent-alt">
            {errorMsg}
          </Card>
        ) : !payload ? (
          <Card className="p-6 text-center text-xs text-muted">Loading evaluation report...</Card>
        ) : (
          <>
            <Card className="p-4 space-y-3">
              <h2 className="font-display text-xl text-fg">Win, tie, or loss summary</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="py-2 pr-3 font-medium">Metric</th>
                      <th className="py-2 pr-3 font-medium">Value</th>
                      <th className="py-2 pr-3 font-medium">Tolerance</th>
                      <th className="py-2 font-medium">vs baseline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([key, entry]) => (
                      <tr key={key} className="border-b border-line last:border-b-0">
                        <td className="py-2 pr-3 text-fg">{entry.label}</td>
                        <td className="py-2 pr-3 text-fg tabular-nums">
                          {entry.value.toFixed(4)}
                        </td>
                        <td className="py-2 pr-3 text-muted tabular-nums">
                          +/- {entry.tolerance}
                        </td>
                        <td
                          className={`py-2 font-semibold ${
                            entry.status_vs_baseline === 'lost' ? 'text-fg' : 'text-accent'
                          }`}
                        >
                          {entry.status_vs_baseline}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {ratioChartData.length > 0 && (
              <BarChart
                title="Normalized metrics overview"
                subtitle="Ratio, MRR, and F1 scores from committed baseline_metrics.json"
                data={ratioChartData}
              />
            )}

            <Card className="p-4 space-y-2.5">
              <h2 className="font-display text-xl text-fg">Experimental status notes</h2>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-muted">
                <li>
                  Cross-lingual search (<span className="tabular-nums">0.0021</span> MRR on the CPU proxy): Experimental / not production-ready. Keyword search stays the default.
                </li>
                <li>
                  Banglish sentiment (<span className="tabular-nums">0.17</span> F1): Experimental / failed baseline.
                </li>
                <li>
                  Bangla sentiment (<span className="tabular-nums">1.0</span> F1): measured on a small synthetic test set (24 train / 9 test rows), not a real-world benchmark.
                </li>
              </ul>
            </Card>

            <Card className="p-4 space-y-2.5">
              <h2 className="font-display text-xl text-fg">Where it lost</h2>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-muted">
                {payload.where_it_lost.map((item) => (
                  <li key={item} className="break-words">
                    {item}
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-4 space-y-2.5">
              <h2 className="font-display text-xl text-fg">Model cards</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {MODEL_CARDS.map((mc) => (
                  <li key={mc.label}>
                    <a
                      href={`https://github.com/farhan-sadik-siddique/aeorbound/blob/main/${mc.path}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] flex items-center justify-between gap-2 rounded-xl bg-raised border border-line px-3 py-2 text-accent hover:border-accent"
                    >
                      <span>{mc.label}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
