import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import {
  MODEL_KEYS,
  createDefaultConsentMap,
  fetchMyModelConsent,
  setModelConsent,
  type ConsentMap,
  type ModelKey,
} from '../../lib/events';

interface ModelConsentCardProps {
  userId: string;
}

const MODEL_DESCRIPTIONS: Record<ModelKey, { title: string; detail: string }> = {
  cycle_forecast: {
    title: 'Cycle forecast',
    detail: 'Estimate the next start window with a range from your logged dates.',
  },
  card_picker: {
    title: 'Conversation picker',
    detail: 'Prioritize questions and cards you tend to choose together.',
  },
  preference_ranking: {
    title: 'Preference ranking',
    detail: 'Order date and outing options from past choices.',
  },
  attunement_schedule: {
    title: 'Quiz scheduling',
    detail: 'Space repeat questions based on recall history.',
  },
  pattern_findings: {
    title: 'Pattern findings',
    detail: 'Test a fixed set of relationships with uncertainty ranges.',
  },
  change_detection: {
    title: 'Change detection',
    detail: 'Note sustained shifts in daily mood or energy averages.',
  },
  bangla_sentiment: {
    title: 'Tone of your writing',
    detail: 'Estimate tone trend on your own text on this device only.',
  },
  semantic_search: {
    title: 'Semantic search',
    detail: 'Opt in to on-device embeddings across allowlisted shared entries.',
  },
  ask_archive: {
    title: 'Ask the Archive',
    detail: 'Experimental extractive retrieval with cited entries and abstention.',
  },
};

export function ModelConsentCard({ userId }: ModelConsentCardProps) {
  const [consent, setConsent] = useState<ConsentMap>(createDefaultConsentMap);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<ModelKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      const res = await fetchMyModelConsent(userId);
      if (!active) return;
      setConsent(res.consent);
      setError(res.error);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  async function handleToggle(key: ModelKey) {
    const next = !consent[key];
    setSavingKey(key);
    setError(null);
    setNotice(null);
    setConsent((prev) => ({ ...prev, [key]: next }));

    const res = await setModelConsent(key, next);
    setSavingKey(null);
    if (res.error) {
      setConsent((prev) => ({ ...prev, [key]: !next }));
      setError(res.error);
      return;
    }
    setNotice('Preferences updated.');
    window.setTimeout(() => setNotice(null), 1800);
  }

  return (
    <section className="surface-card rounded-2xl p-5 space-y-3">
      <div>
        <h3 className="font-display text-2xl font-semibold text-fg flex items-center gap-2">
          <Shield className="w-5 h-5 text-accent" /> Model consent
        </h3>
        <p className="text-xs text-muted mt-1">
          Every switch is off by default and applies only to your own data. Models run on your device.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-muted py-2">Loading consent settings...</p>
      ) : (
        <div className="space-y-2">
          {MODEL_KEYS.map((key) => {
            const info = MODEL_DESCRIPTIONS[key];
            const enabled = consent[key];
            const busy = savingKey === key;
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 rounded-xl bg-raised border border-line px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg">{info.title}</p>
                  <p className="text-xs text-muted">{info.detail}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={info.title}
                  disabled={busy}
                  onClick={() => void handleToggle(key)}
                  className={`min-w-[60px] min-h-[44px] px-3 rounded-xl text-xs font-semibold border shrink-0 cursor-pointer disabled:opacity-50 ${
                    enabled
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-surface text-muted border-line hover:text-fg hover:border-accent'
                  }`}
                >
                  {enabled ? 'On' : 'Off'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {notice && (
        <p role="status" className="text-xs text-accent">
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {error}
        </p>
      )}
    </section>
  );
}
