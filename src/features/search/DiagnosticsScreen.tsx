import { useState } from 'react';
import { ArrowLeft, Copy, Cpu, Trash2 } from 'lucide-react';
import {
  DEFAULT_EMBEDDING_MODEL_ID,
  EMBEDDING_ESTIMATED_MB,
  sharedOnDeviceModels,
  type ModelDiagnosticsSnapshot,
} from '../../lib/ml/workerManager';
import { formatE5Passage } from './hybrid';

interface DiagnosticsScreenProps {
  onBack: () => void;
}

const BENCH_SAMPLES = [
  formatE5Passage('Rainy walk', 'We walked home under one umbrella after the tea stall closed.'),
  formatE5Passage('বৃষ্টির বিকেল', 'চা দোকানের পর এক ছাতায় ভিজে বাড়ি ফিরেছিলাম।'),
  formatE5Passage('Brishtir bikel', 'Cha dokaner por ek chhatay bhije bari firechilam.'),
  formatE5Passage('Morning coffee', 'Quiet filter coffee on the balcony before starting work.'),
  formatE5Passage('সকালের কফি', 'কাজ শুরুর আগে বারান্দায় চুপচাপ কফি খাওয়া।'),
  formatE5Passage('Sokal er coffee', 'Kaj shurur age baranday chupchap coffee khawa.'),
  formatE5Passage('River ferry', 'Watching small wooden boats drift near the terminal at dusk.'),
  formatE5Passage('নদীর ঘাট', 'সন্ধ্যায় ঘাটে বসে ছোট নৌকা ভেসে যাওয়া দেখা।'),
  formatE5Passage('Nodir ghat', 'Shondhay ghate boshe chhoto nouka bheshe jawa dekha.'),
  formatE5Passage('Shared book', 'Reading two chapters aloud before turning off the lamp.'),
];

export function DiagnosticsScreen({ onBack }: DiagnosticsScreenProps) {
  const [snap, setSnap] = useState<ModelDiagnosticsSnapshot>(() =>
    sharedOnDeviceModels.getDiagnostics()
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState('Idle. Tap Run benchmark to measure load and embedding speed.');
  const [copied, setCopied] = useState(false);

  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const reportedDeviceMemGb =
    typeof navWithMem.deviceMemory === 'number' ? `${navWithMem.deviceMemory} GB` : 'Not exposed';

  async function handleRunBenchmark() {
    setRunning(true);
    setProgress(0);
    setStatus('Loading multilingual-e5-small (q8) in Web Worker...');
    try {
      const result = await sharedOnDeviceModels.embedTexts(BENCH_SAMPLES, {
        modelId: DEFAULT_EMBEDDING_MODEL_ID,
        dtype: 'q8',
        onProgress: (p) => {
          if (p.progress !== undefined) setProgress(Math.round(p.progress));
        },
      });
      const updated = sharedOnDeviceModels.getDiagnostics();
      setSnap(updated);
      const dims = result.vectors[0]?.length ?? 0;
      setStatus(
        `Done. ${BENCH_SAMPLES.length} passages, ${dims}-dim vectors, load ${result.loadMs} ms, infer ${result.inferMs} ms.`
      );
    } catch (err) {
      setSnap(sharedOnDeviceModels.getDiagnostics());
      setStatus(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setRunning(false);
      setProgress(null);
    }
  }

  function handleCancel() {
    sharedOnDeviceModels.cancel();
    setSnap(sharedOnDeviceModels.getDiagnostics());
    setRunning(false);
    setProgress(null);
    setStatus('Benchmark cancelled.');
  }

  async function handleUnload() {
    await sharedOnDeviceModels.unload();
    setSnap(sharedOnDeviceModels.getDiagnostics());
    setStatus('Model unloaded.');
  }

  async function handleCopyReport() {
    const lines = [
      `deviceMemory: ${reportedDeviceMemGb}`,
      `userAgent: ${navigator.userAgent}`,
      `model: ${DEFAULT_EMBEDDING_MODEL_ID} (q8, ~${EMBEDDING_ESTIMATED_MB} MB download)`,
      `activeModel: ${snap.activeModelId ?? 'none'}`,
      `loadMs: ${snap.lastLoadMs ?? 'n/a'}`,
      `inferMsBatch10: ${snap.lastInferMs ?? 'n/a'}`,
      `msPerItem: ${snap.msPerItem ?? 'n/a'}`,
      `usedJsHeapMb: ${snap.estimatedHeapMb ?? 'n/a'}`,
      `lastError: ${snap.lastError ?? 'none'}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatus('Clipboard unavailable on this browser.');
    }
  }

  return (
    <div className="min-h-screen bg-page text-fg px-4 py-5 flex justify-center">
      <main className="w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-3 rounded-xl bg-raised border border-line text-fg text-sm flex items-center gap-1.5 hover:border-accent cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <h1 className="font-display text-2xl font-semibold text-fg flex items-center gap-2">
            <Cpu className="w-5 h-5 text-accent" /> Diagnostics
          </h1>
          <span className="w-16" aria-hidden="true" />
        </div>

        <section className="surface-card rounded-2xl p-5 space-y-3 text-sm">
          <p className="text-xs text-muted leading-relaxed">
            Hidden benchmark view for measuring on-device model load time, speed, and memory on phones before changing search defaults.
          </p>

          <dl className="grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="rounded-xl bg-raised border border-line p-3">
              <dt className="text-muted">Reported memory</dt>
              <dd className="text-fg font-semibold mt-0.5">{reportedDeviceMemGb}</dd>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3">
              <dt className="text-muted">JS heap (if exposed)</dt>
              <dd className="text-fg font-semibold mt-0.5">
                {snap.estimatedHeapMb !== null ? `${snap.estimatedHeapMb} MB` : 'n/a'}
              </dd>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3">
              <dt className="text-muted">Load time</dt>
              <dd className="text-fg font-semibold mt-0.5">
                {snap.lastLoadMs !== null ? `${snap.lastLoadMs} ms` : 'n/a'}
              </dd>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3">
              <dt className="text-muted">Speed (10 items)</dt>
              <dd className="text-fg font-semibold mt-0.5">
                {snap.msPerItem !== null ? `${snap.msPerItem} ms/item` : 'n/a'}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-muted">
            Expected download: ~{EMBEDDING_ESTIMATED_MB} MB total (118 MB q8 ONNX weights plus 17 MB tokenizer).
          </p>
          <p role="status" className="text-xs text-accent">
            {status}
          </p>

          {running && progress !== null && (
            <div className="w-full h-2 rounded-full bg-raised overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {!running ? (
              <button
                type="button"
                onClick={() => void handleRunBenchmark()}
                className="min-h-[44px] px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold cursor-pointer"
              >
                Run benchmark
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[44px] px-4 rounded-xl bg-raised border border-accent-alt text-fg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleUnload()}
              className="min-h-[44px] px-3 rounded-xl bg-raised border border-line text-muted text-xs flex items-center gap-1.5 hover:text-fg hover:border-accent cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Unload
            </button>

            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="min-h-[44px] px-3 rounded-xl bg-raised border border-line text-fg text-xs flex items-center gap-1.5 hover:border-accent cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> {copied ? 'Copied' : 'Copy numbers'}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
