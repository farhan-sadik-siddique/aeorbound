import type {
  OnDeviceModelKind,
  OnDeviceWorkerRequest,
  OnDeviceWorkerResponse,
  SentimentPrediction,
  WorkerProgressMessage,
} from './onDeviceWorker';

export const DEFAULT_EMBEDDING_MODEL_ID = 'Xenova/multilingual-e5-small';
export const DEFAULT_EMBEDDING_MODEL_KEY = 'multilingual-e5-small';
export const EMBEDDING_DIMENSION = 384;
export const EMBEDDING_ESTIMATED_MB = 135;

const OPT_IN_STORAGE_PREFIX = 'aeorbound_ml_optin_';

export interface ModelDiagnosticsSnapshot {
  activeModelKind: OnDeviceModelKind | null;
  activeModelId: string | null;
  lastLoadMs: number | null;
  lastInferMs: number | null;
  lastBatchCount: number | null;
  msPerItem: number | null;
  estimatedHeapMb: number | null;
  lastError: string | null;
  updatedAtIso: string | null;
}

export interface ProgressCallback {
  (progress: Omit<WorkerProgressMessage, 'type' | 'requestId'>): void;
}

interface PendingRequest {
  resolve: (msg: OnDeviceWorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: ProgressCallback;
}

function readDeviceHeapMb(): number | null {
  const perf = globalThis.performance as
    | (Performance & { memory?: { usedJSHeapSize?: number } })
    | undefined;
  const used = perf?.memory?.usedJSHeapSize;
  if (typeof used !== 'number' || !Number.isFinite(used)) return null;
  return Math.round((used / (1024 * 1024)) * 10) / 10;
}

export function isDeviceModelOptedIn(modelKey: 'semantic_search' | 'bangla_sentiment'): boolean {
  try {
    return globalThis.localStorage?.getItem(`${OPT_IN_STORAGE_PREFIX}${modelKey}`) === 'true';
  } catch {
    return false;
  }
}

export function setDeviceModelOptIn(
  modelKey: 'semantic_search' | 'bangla_sentiment',
  enabled: boolean
): void {
  try {
    if (enabled) {
      globalThis.localStorage?.setItem(`${OPT_IN_STORAGE_PREFIX}${modelKey}`, 'true');
    } else {
      globalThis.localStorage?.removeItem(`${OPT_IN_STORAGE_PREFIX}${modelKey}`);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export class OnDeviceModelManager {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private diagnostics: ModelDiagnosticsSnapshot = {
    activeModelKind: null,
    activeModelId: null,
    lastLoadMs: null,
    lastInferMs: null,
    lastBatchCount: null,
    msPerItem: null,
    estimatedHeapMb: null,
    lastError: null,
    updatedAtIso: null,
  };

  getDiagnostics(): ModelDiagnosticsSnapshot {
    return {
      ...this.diagnostics,
      estimatedHeapMb: readDeviceHeapMb(),
    };
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are not available in this environment.');
    }
    const w = new Worker(new URL('./onDeviceWorker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (event: MessageEvent<OnDeviceWorkerResponse>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.requestId);
      if (!entry) return;
      if (msg.type === 'progress') {
        entry.onProgress?.({
          phase: msg.phase,
          file: msg.file,
          progress: msg.progress,
          loadedBytes: msg.loadedBytes,
          totalBytes: msg.totalBytes,
        });
        return;
      }
      this.pending.delete(msg.requestId);
      if (msg.type === 'error') {
        this.diagnostics = {
          ...this.diagnostics,
          lastError: msg.message,
          updatedAtIso: new Date().toISOString(),
        };
        entry.reject(new Error(msg.message));
      } else {
        entry.resolve(msg);
      }
    };
    w.onerror = (event) => {
      const message = event.message || 'On-device worker terminated unexpectedly.';
      this.rejectAllAndReset(message);
    };
    this.worker = w;
    return w;
  }

  private rejectAllAndReset(reason: string): void {
    const oldPending = [...this.pending.values()];
    this.pending.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.diagnostics = {
      ...this.diagnostics,
      activeModelKind: null,
      activeModelId: null,
      lastError: reason,
      updatedAtIso: new Date().toISOString(),
    };
    for (const p of oldPending) {
      p.reject(new Error(reason));
    }
  }

  private send(
    req:
      | Omit<Extract<OnDeviceWorkerRequest, { type: 'load' }>, 'requestId'>
      | Omit<Extract<OnDeviceWorkerRequest, { type: 'embed' }>, 'requestId'>
      | Omit<Extract<OnDeviceWorkerRequest, { type: 'sentiment' }>, 'requestId'>
      | Omit<Extract<OnDeviceWorkerRequest, { type: 'unload' }>, 'requestId'>,
    onProgress?: ProgressCallback
  ): Promise<OnDeviceWorkerResponse> {
    let worker: Worker;
    try {
      worker = this.ensureWorker();
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error('Worker init failed.'));
    }
    const requestId = this.nextId++;
    const full = { ...req, requestId } as OnDeviceWorkerRequest;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, onProgress });
      worker.postMessage(full);
    });
  }

  cancel(): void {
    this.rejectAllAndReset('Download or inference cancelled by user.');
  }

  async unload(): Promise<void> {
    if (!this.worker) {
      this.diagnostics = {
        ...this.diagnostics,
        activeModelKind: null,
        activeModelId: null,
        updatedAtIso: new Date().toISOString(),
      };
      return;
    }
    try {
      await this.send({ type: 'unload' });
    } catch {
      // Force termination if polite unload fails.
      this.worker.terminate();
      this.worker = null;
    }
    this.diagnostics = {
      ...this.diagnostics,
      activeModelKind: null,
      activeModelId: null,
      updatedAtIso: new Date().toISOString(),
    };
  }

  async loadModel(
    modelKind: OnDeviceModelKind,
    modelId: string,
    onProgress?: ProgressCallback,
    dtype: 'q8' | 'fp32' = 'q8'
  ): Promise<{ loadMs: number }> {
    const res = await this.send(
      { type: 'load', modelKind, modelId, dtype },
      onProgress
    );
    if (res.type !== 'load_done') {
      throw new Error('Unexpected worker response while loading model.');
    }
    this.diagnostics = {
      ...this.diagnostics,
      activeModelKind: modelKind,
      activeModelId: modelId,
      lastLoadMs: res.loadMs > 0 ? res.loadMs : this.diagnostics.lastLoadMs,
      lastError: null,
      estimatedHeapMb: readDeviceHeapMb(),
      updatedAtIso: new Date().toISOString(),
    };
    return { loadMs: res.loadMs };
  }

  async embedTexts(
    texts: string[],
    options: {
      modelId?: string;
      dtype?: 'q8' | 'fp32';
      onProgress?: ProgressCallback;
    } = {}
  ): Promise<{ vectors: number[][]; loadMs: number; inferMs: number }> {
    const modelId = options.modelId ?? DEFAULT_EMBEDDING_MODEL_ID;
    const res = await this.send(
      { type: 'embed', modelId, dtype: options.dtype ?? 'q8', texts },
      options.onProgress
    );
    if (res.type !== 'embed_done') {
      throw new Error('Unexpected worker response while embedding text.');
    }
    const msPerItem =
      texts.length > 0 ? Math.round((res.inferMs / texts.length) * 10) / 10 : null;
    this.diagnostics = {
      ...this.diagnostics,
      activeModelKind: 'embedding',
      activeModelId: modelId,
      lastLoadMs: res.loadMs > 0 ? res.loadMs : this.diagnostics.lastLoadMs,
      lastInferMs: res.inferMs,
      lastBatchCount: texts.length,
      msPerItem,
      estimatedHeapMb: readDeviceHeapMb(),
      lastError: null,
      updatedAtIso: new Date().toISOString(),
    };
    return { vectors: res.vectors, loadMs: res.loadMs, inferMs: res.inferMs };
  }

  async classifySentiment(
    texts: string[],
    options: {
      modelId: string;
      dtype?: 'q8' | 'fp32';
      onProgress?: ProgressCallback;
    }
  ): Promise<{ predictions: SentimentPrediction[]; loadMs: number; inferMs: number }> {
    const res = await this.send(
      { type: 'sentiment', modelId: options.modelId, dtype: options.dtype ?? 'q8', texts },
      options.onProgress
    );
    if (res.type !== 'sentiment_done') {
      throw new Error('Unexpected worker response while scoring sentiment.');
    }
    const msPerItem =
      texts.length > 0 ? Math.round((res.inferMs / texts.length) * 10) / 10 : null;
    this.diagnostics = {
      ...this.diagnostics,
      activeModelKind: 'sentiment',
      activeModelId: options.modelId,
      lastLoadMs: res.loadMs > 0 ? res.loadMs : this.diagnostics.lastLoadMs,
      lastInferMs: res.inferMs,
      lastBatchCount: texts.length,
      msPerItem,
      estimatedHeapMb: readDeviceHeapMb(),
      lastError: null,
      updatedAtIso: new Date().toISOString(),
    };
    return { predictions: res.predictions, loadMs: res.loadMs, inferMs: res.inferMs };
  }
}

export const sharedOnDeviceModels = new OnDeviceModelManager();
export type { OnDeviceModelKind, SentimentPrediction };
