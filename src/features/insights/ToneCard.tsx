import { useEffect, useState } from 'react';
import manifest from '../../../models/manifest.json';
import { supabase } from '../../lib/supabase';
import { sharedOnDeviceModels } from '../../lib/ml/workerManager';
import { InsightCard, type InsightCardStatus } from './InsightCard';
import {
  clearLocalToneScores,
  readLocalToneScores,
  summarizeToneTrend,
  writeLocalToneScores,
  type LocalToneScore,
} from './sentimentStore';

interface ToneCardProps {
  myUserId: string;
  consentEnabled: boolean;
  consentBusy: boolean;
  onToggleConsent: (next: boolean) => void;
}

const HOSTED_SENTIMENT_MODEL_ID = manifest.models.bangla_sentiment.model_id;

export function ToneCard({
  myUserId,
  consentEnabled,
  consentBusy,
  onToggleConsent,
}: ToneCardProps) {
  const [scores, setScores] = useState<LocalToneScore[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void readLocalToneScores(myUserId).then((rows) => {
      if (active) setScores(rows);
    });
    return () => {
      active = false;
    };
  }, [myUserId]);

  const summary = summarizeToneTrend(scores);
  const status: InsightCardStatus = !consentEnabled
    ? 'off'
    : !HOSTED_SENTIMENT_MODEL_ID
      ? 'insufficient_data'
      : summary.count >= 5
        ? 'ready'
        : 'insufficient_data';

  async function handleRunOnOwnEntries() {
    if (!HOSTED_SENTIMENT_MODEL_ID) {
      setNotice(
        'Sentiment model weights are not hosted yet. Run the Colab notebook and record the Hugging Face model ID in models/manifest.json.'
      );
      return;
    }

    setRunning(true);
    setProgress(0);
    setNotice('Reading your own entries on this device...');
    try {
      const [gnRes, tlRes] = await Promise.all([
        supabase
          .from('goodnight_notes')
          .select('id, note, night_date')
          .eq('user_id', myUserId)
          .not('note', 'is', null)
          .order('night_date', { ascending: false })
          .limit(40),
        supabase
          .from('timeline_entries')
          .select('id, title, body, entry_date')
          .eq('created_by', myUserId)
          .is('deleted_at', null)
          .order('entry_date', { ascending: false })
          .limit(40),
      ]);

      const items: Array<{ key: string; dateIso: string; text: string }> = [];
      for (const row of gnRes.data ?? []) {
        if (row.note && row.note.trim()) {
          items.push({
            key: `${myUserId}:goodnight_notes:${row.id}`,
            dateIso: row.night_date,
            text: row.note,
          });
        }
      }
      for (const row of tlRes.data ?? []) {
        const text = `${row.title}. ${row.body}`.trim();
        if (text) {
          items.push({
            key: `${myUserId}:timeline_entries:${row.id}`,
            dateIso: row.entry_date,
            text,
          });
        }
      }

      if (items.length === 0) {
        setNotice('No written entries found for your account yet.');
        return;
      }

      const { predictions } = await sharedOnDeviceModels.classifySentiment(
        items.map((i) => i.text),
        {
          modelId: HOSTED_SENTIMENT_MODEL_ID,
          dtype: 'q8',
          onProgress: (p) => {
            if (p.progress !== undefined) setProgress(Math.round(p.progress));
          },
        }
      );

      const nowIso = new Date().toISOString();
      const computed: LocalToneScore[] = items.map((item, idx) => {
        const pred = predictions[idx];
        const pos = pred?.probabilities.positive ?? 0;
        const neu = pred?.probabilities.neutral ?? 1;
        const neg = pred?.probabilities.negative ?? 0;
        return {
          key: item.key,
          ownerId: myUserId,
          dateIso: item.dateIso,
          positive: pos,
          neutral: neu,
          negative: neg,
          valence: pos - neg,
          modelId: HOSTED_SENTIMENT_MODEL_ID,
          scoredAtIso: nowIso,
        };
      });

      await writeLocalToneScores(myUserId, computed);
      const updated = await readLocalToneScores(myUserId);
      setScores(updated);
      setNotice(`Scored ${computed.length} of your own entries locally on this device.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not score entries on this device.');
    } finally {
      setRunning(false);
      setProgress(null);
    }
  }

  async function handleClearLocal() {
    await clearLocalToneScores();
    setScores([]);
    setNotice('Cleared local tone scores from this device.');
  }

  return (
    <InsightCard
      modelKey="bangla_sentiment"
      title="Tone of your writing"
      status={status}
      consentEnabled={consentEnabled}
      consentBusy={consentBusy}
      onToggleConsent={(_k, next) => onToggleConsent(next)}
      insufficientText={
        !HOSTED_SENTIMENT_MODEL_ID
          ? 'Model weights are awaiting Colab training and upload in models/manifest.json. Scores stay on this device only.'
          : `Not enough scored entries yet. Needs at least 5 of your own entries (currently ${summary.count}).`
      }
      statement={`Recent writing tone trend: ${summary.directionLabel} across ${summary.count} of your own entries.`}
      uncertaintyRange={`Average tone index ${summary.meanValence.toFixed(2)} (95% range ${summary.ciLow.toFixed(2)} to ${summary.ciHigh.toFixed(2)}).`}
      caveat="Runs only on your own text on this device. Scores are stored only in local browser storage, never sent to the server, never shown to your partner, and never used to label a person."
      howItWorks="Fine-tuned csebuetnlp/banglabert_small (int8 ONNX, ~15 to 25 MB, CC BY-NC-SA 4.0) evaluated on SentNoB with synthetic and developer-authored Banglish checks. Runs inside the shared Web Worker (one model loaded at a time)."
      modelCardPath="docs/model-cards/bangla_sentiment.md"
    >
      <div className="space-y-2 text-xs text-muted">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={running || !HOSTED_SENTIMENT_MODEL_ID}
            onClick={() => void handleRunOnOwnEntries()}
            className="min-h-[44px] px-3 rounded-xl bg-raised border border-accent text-accent font-medium disabled:opacity-50 cursor-pointer"
          >
            {running ? 'Scoring locally...' : 'Score my entries locally'}
          </button>
          {scores.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearLocal()}
              className="min-h-[44px] px-3 rounded-xl bg-raised border border-line text-muted hover:text-fg cursor-pointer"
            >
              Clear local scores
            </button>
          )}
        </div>
        {running && progress !== null && (
          <div className="w-full h-2 rounded-full bg-raised overflow-hidden">
            <div
              className="h-full bg-accent transition-all"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
        )}
        {notice && <p role="status" className="text-accent">{notice}</p>}
      </div>
    </InsightCard>
  );
}
