/**
 * Shared on-device ML Web Worker.
 *
 * Design rules:
 * - Dynamically imports @huggingface/transformers ONLY inside this worker so the
 *   main application bundle does not include the transformers runtime.
 * - Keeps at most ONE model pipeline loaded in memory at a time. Switching
 *   between semantic search (multilingual-e5-small) and Bangla sentiment
 *   explicitly disposes the previous pipeline first.
 */

export type OnDeviceModelKind = 'embedding' | 'sentiment';

export interface WorkerProgressMessage {
  type: 'progress';
  requestId: number;
  phase: 'download' | 'init' | 'ready';
  file?: string;
  progress?: number;
  loadedBytes?: number;
  totalBytes?: number;
}

export type OnDeviceWorkerRequest =
  | {
      type: 'load';
      requestId: number;
      modelKind: OnDeviceModelKind;
      modelId: string;
      dtype?: 'q8' | 'fp32';
    }
  | {
      type: 'embed';
      requestId: number;
      modelId: string;
      dtype?: 'q8' | 'fp32';
      texts: string[];
    }
  | {
      type: 'sentiment';
      requestId: number;
      modelId: string;
      dtype?: 'q8' | 'fp32';
      texts: string[];
    }
  | {
      type: 'unload';
      requestId: number;
    };

export interface SentimentPrediction {
  label: 'positive' | 'neutral' | 'negative';
  score: number;
  probabilities: {
    positive: number;
    neutral: number;
    negative: number;
  };
}

export type OnDeviceWorkerResponse =
  | WorkerProgressMessage
  | {
      type: 'load_done';
      requestId: number;
      modelKind: OnDeviceModelKind;
      modelId: string;
      loadMs: number;
    }
  | {
      type: 'embed_done';
      requestId: number;
      vectors: number[][];
      loadMs: number;
      inferMs: number;
    }
  | {
      type: 'sentiment_done';
      requestId: number;
      predictions: SentimentPrediction[];
      loadMs: number;
      inferMs: number;
    }
  | {
      type: 'unload_done';
      requestId: number;
    }
  | {
      type: 'error';
      requestId: number;
      message: string;
    };

interface DisposablePipeline {
  dispose?: () => Promise<void> | void;
  (input: string | string[], options?: Record<string, unknown>): Promise<unknown>;
}

interface ActiveState {
  kind: OnDeviceModelKind;
  modelId: string;
  dtype: 'q8' | 'fp32';
  pipe: DisposablePipeline;
}

let active: ActiveState | null = null;

async function disposeActive(): Promise<void> {
  if (!active) return;
  const current = active;
  active = null;
  if (typeof current.pipe.dispose === 'function') {
    await current.pipe.dispose();
  }
}

function normalizeLabel(rawLabel: string): 'positive' | 'neutral' | 'negative' {
  const lower = rawLabel.toLowerCase();
  if (lower.includes('pos') || lower === 'label_2' || lower === '2') return 'positive';
  if (lower.includes('neg') || lower === 'label_0' || lower === '0') return 'negative';
  return 'neutral';
}

function extractVectors(output: unknown, batchSize: number): number[][] {
  if (output && typeof output === 'object' && 'tolist' in output) {
    const fn = (output as { tolist: () => unknown }).tolist;
    if (typeof fn === 'function') {
      const list = fn.call(output);
      if (Array.isArray(list)) {
        if (list.length > 0 && typeof list[0] === 'number') {
          return [list as number[]];
        }
        return (list as number[][]).slice(0, batchSize);
      }
    }
  }
  throw new Error('Unexpected embedding tensor output from runtime.');
}

async function ensurePipeline(
  requestId: number,
  kind: OnDeviceModelKind,
  modelId: string,
  dtype: 'q8' | 'fp32',
  post: (msg: OnDeviceWorkerResponse) => void
): Promise<{ pipe: DisposablePipeline; loadMs: number }> {
  if (active && active.kind === kind && active.modelId === modelId && active.dtype === dtype) {
    return { pipe: active.pipe, loadMs: 0 };
  }

  // Strictly one model loaded at a time.
  await disposeActive();

  const started = performance.now();
  post({
    type: 'progress',
    requestId,
    phase: 'init',
    progress: 0,
  });

  const transformers = await import('@huggingface/transformers');
  const task = kind === 'embedding' ? 'feature-extraction' : 'text-classification';

  const pipelineFn = transformers.pipeline as unknown as (
    t: string,
    id: string,
    opts: Record<string, unknown>
  ) => Promise<DisposablePipeline>;

  const pipe = await pipelineFn(task, modelId, {
    dtype,
    progress_callback: (info: Record<string, unknown>) => {
      const progress = typeof info.progress === 'number' ? info.progress : undefined;
      const loaded = typeof info.loaded === 'number' ? info.loaded : undefined;
      const total = typeof info.total === 'number' ? info.total : undefined;
      const file = typeof info.file === 'string' ? info.file : undefined;
      post({
        type: 'progress',
        requestId,
        phase: progress !== undefined && progress >= 100 ? 'ready' : 'download',
        file,
        progress,
        loadedBytes: loaded,
        totalBytes: total,
      });
    },
  });

  const loadMs = Math.round(performance.now() - started);
  active = { kind, modelId, dtype, pipe };
  return { pipe, loadMs };
}

function handleMessage(
  req: OnDeviceWorkerRequest,
  post: (msg: OnDeviceWorkerResponse) => void
): void {
  void (async () => {
    try {
      if (req.type === 'unload') {
        await disposeActive();
        post({ type: 'unload_done', requestId: req.requestId });
        return;
      }

      const dtype = req.dtype ?? 'q8';

      if (req.type === 'load') {
        const { loadMs } = await ensurePipeline(req.requestId, req.modelKind, req.modelId, dtype, post);
        post({
          type: 'load_done',
          requestId: req.requestId,
          modelKind: req.modelKind,
          modelId: req.modelId,
          loadMs,
        });
        return;
      }

      if (req.type === 'embed') {
        const { pipe, loadMs } = await ensurePipeline(req.requestId, 'embedding', req.modelId, dtype, post);
        const inferStart = performance.now();
        const out = await pipe(req.texts, { pooling: 'mean', normalize: true });
        const vectors = extractVectors(out, req.texts.length);
        const inferMs = Math.round(performance.now() - inferStart);
        post({ type: 'embed_done', requestId: req.requestId, vectors, loadMs, inferMs });
        return;
      }

      if (req.type === 'sentiment') {
        const { pipe, loadMs } = await ensurePipeline(req.requestId, 'sentiment', req.modelId, dtype, post);
        const inferStart = performance.now();
        const predictions: SentimentPrediction[] = [];
        for (const text of req.texts) {
          const raw = await pipe(text, { top_k: 3 });
          const rows = Array.isArray(raw) ? (raw as Array<{ label: string; score: number }>) : [];
          const probabilities = { positive: 0, neutral: 0, negative: 0 };
          let topLabel: 'positive' | 'neutral' | 'negative' = 'neutral';
          let topScore = -1;
          for (const row of rows) {
            const norm = normalizeLabel(String(row.label ?? 'neutral'));
            const score = Number(row.score ?? 0);
            probabilities[norm] = score;
            if (score > topScore) {
              topScore = score;
              topLabel = norm;
            }
          }
          predictions.push({
            label: topLabel,
            score: Math.max(0, topScore),
            probabilities,
          });
        }
        const inferMs = Math.round(performance.now() - inferStart);
        post({ type: 'sentiment_done', requestId: req.requestId, predictions, loadMs, inferMs });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'On-device model worker error.';
      post({ type: 'error', requestId: req.requestId, message });
    }
  })();
}

if (typeof self !== 'undefined' && typeof postMessage === 'function') {
  self.onmessage = (event: MessageEvent<OnDeviceWorkerRequest>) => {
    handleMessage(event.data, (reply) => {
      self.postMessage(reply);
    });
  };
}
