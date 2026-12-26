import { classifyReplayConflict, type ReplayErrorLike } from './actions';
import {
  clearOfflineDb,
  getAllOutboxEntries,
  getCacheEntry,
  getOutboxEntry,
  putCacheEntry,
  putOutboxEntry,
  type OutboxEntry,
  type OutboxOpType,
} from './offlineDb';

const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 5 * 60 * 1_000;
const MAX_RETRY_ATTEMPTS = 8;

export function computeBackoffMs(attempts: number): number {
  const safeAttempts = Math.max(0, attempts);
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** safeAttempts);
}

export function generateClientOpId(): string {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function enqueueOutboxOp(params: {
  clientOpId?: string;
  opType: OutboxOpType;
  payload: Record<string, unknown>;
  nowMs?: number;
}): Promise<OutboxEntry> {
  const clientOpId = params.clientOpId ?? generateClientOpId();
  const existing = await getOutboxEntry(clientOpId);
  if (existing) {
    return existing;
  }

  const nowMs = params.nowMs ?? Date.now();
  const entry: OutboxEntry = {
    client_op_id: clientOpId,
    op_type: params.opType,
    payload: params.payload,
    created_at: nowMs,
    attempts: 0,
    status: 'pending',
    next_retry_at: nowMs,
    last_error: null,
    conflict_reason: null,
  };
  await putOutboxEntry(entry);
  return entry;
}

/**
 * Resets any operations stuck in 'inflight' after a tab crash mid-replay
 * back to 'pending' so they replay idempotently on the next reconnect.
 */
export async function recoverInflightOps(): Promise<number> {
  const all = await getAllOutboxEntries();
  let recovered = 0;
  for (const op of all) {
    if (op.status === 'inflight') {
      await putOutboxEntry({
        ...op,
        status: 'pending',
        next_retry_at: 0,
      });
      recovered += 1;
    }
  }
  return recovered;
}

export interface ReplaySummary {
  attempted: number;
  synced: number;
  retried: number;
  conflicted: number;
  failed: number;
  skipped: number;
}

export type OutboxExecutor = (op: OutboxEntry) => Promise<void>;

function toErrorLike(err: unknown): ReplayErrorLike {
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    return {
      code: typeof rec.code === 'string' ? rec.code : undefined,
      status: typeof rec.status === 'number' ? rec.status : undefined,
      message: err instanceof Error ? err.message : String(rec.message ?? err),
    };
  }
  return { message: String(err) };
}

export async function replayOutbox(
  executor: OutboxExecutor,
  options: { nowMs?: number; maxAttempts?: number } = {}
): Promise<ReplaySummary> {
  const nowMs = options.nowMs ?? Date.now();
  const maxAttempts = options.maxAttempts ?? MAX_RETRY_ATTEMPTS;

  const entries = await getAllOutboxEntries();
  const summary: ReplaySummary = {
    attempted: 0,
    synced: 0,
    retried: 0,
    conflicted: 0,
    failed: 0,
    skipped: 0,
  };

  for (const op of entries) {
    if (op.status !== 'pending' || op.next_retry_at > nowMs) {
      summary.skipped += 1;
      continue;
    }

    summary.attempted += 1;
    const inflight: OutboxEntry = {
      ...op,
      status: 'inflight',
      attempts: op.attempts + 1,
    };
    await putOutboxEntry(inflight);

    try {
      await executor(inflight);
      await putOutboxEntry({
        ...inflight,
        status: 'synced',
        last_error: null,
        conflict_reason: null,
      });
      summary.synced += 1;
    } catch (rawErr) {
      const err = toErrorLike(rawErr);
      const conflictReason = classifyReplayConflict(op.op_type, err);
      if (conflictReason) {
        await putOutboxEntry({
          ...inflight,
          status: 'conflict',
          last_error: err.message,
          conflict_reason: conflictReason,
        });
        summary.conflicted += 1;
      } else if (inflight.attempts >= maxAttempts) {
        await putOutboxEntry({
          ...inflight,
          status: 'failed',
          last_error: err.message,
        });
        summary.failed += 1;
      } else {
        await putOutboxEntry({
          ...inflight,
          status: 'pending',
          last_error: err.message,
          next_retry_at: nowMs + computeBackoffMs(inflight.attempts - 1),
        });
        summary.retried += 1;
      }
    }
  }

  return summary;
}

export async function getPendingOutboxCount(): Promise<number> {
  try {
    const entries = await getAllOutboxEntries();
    return entries.filter(
      (op) => op.status === 'pending' || op.status === 'inflight' || op.status === 'conflict'
    ).length;
  } catch {
    return 0;
  }
}

export async function getConflictOutboxEntries(): Promise<OutboxEntry[]> {
  try {
    const entries = await getAllOutboxEntries();
    return entries.filter((op) => op.status === 'conflict');
  } catch {
    return [];
  }
}

export interface SwrResult<T> {
  data: T | null;
  source: 'network' | 'cache' | 'empty';
  stale: boolean;
}

/**
 * Stale-while-revalidate helper backed by IndexedDB.
 * Returns cached ciphertext-only rows immediately when available, and refreshes
 * from the network in the background (or synchronously when no cache exists).
 */
export async function readWithSwrCache<T>(
  cacheKey: string,
  table: string,
  fetcher: () => Promise<T>,
  options: {
    onRevalidated?: (fresh: T) => void;
    nowMs?: number;
  } = {}
): Promise<SwrResult<T>> {
  let cachedValue: T | null = null;
  try {
    const cached = await getCacheEntry<T>(cacheKey);
    if (cached) cachedValue = cached.value;
  } catch {
    cachedValue = null;
  }

  if (cachedValue !== null) {
    void fetcher()
      .then(async (fresh) => {
        await putCacheEntry(cacheKey, table, fresh, options.nowMs ?? Date.now());
        options.onRevalidated?.(fresh);
      })
      .catch(() => {
        // Keep cached value silently when offline or refresh fails.
      });
    return { data: cachedValue, source: 'cache', stale: true };
  }

  try {
    const fresh = await fetcher();
    await putCacheEntry(cacheKey, table, fresh, options.nowMs ?? Date.now());
    return { data: fresh, source: 'network', stale: false };
  } catch {
    return { data: null, source: 'empty', stale: false };
  }
}

export { clearOfflineDb };
