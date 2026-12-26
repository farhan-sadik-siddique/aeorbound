export type OutboxOpType =
  | 'pulse_upsert'
  | 'goodnight_note_upsert'
  | 'bucket_crdt_op'
  | 'fund_contribution_upsert'
  | 'timeline_entry_upsert'
  | 'card_draw'
  | 'compass_pick'
  | 'reflection_draft_upsert';

export type OutboxStatus = 'pending' | 'inflight' | 'synced' | 'conflict' | 'failed';

export interface OutboxEntry {
  client_op_id: string;
  op_type: OutboxOpType;
  payload: Record<string, unknown>;
  created_at: number;
  attempts: number;
  status: OutboxStatus;
  next_retry_at: number;
  last_error: string | null;
  conflict_reason: string | null;
}

export interface CacheEntry<T = unknown> {
  cache_key: string;
  table: string;
  value: T;
  updated_at_ms: number;
}

export const OFFLINE_DB_NAME = 'aeorbound_offline_v1';
export const OFFLINE_DB_VERSION = 1;
const OUTBOX_STORE = 'outbox';
const CACHE_STORE = 'cache';

const PLAINTEXT_FIELDS_BY_ENCRYPTED_TABLE: Record<string, ReadonlyArray<string>> = {
  vault_items: ['title', 'link', 'budget', 'occasion', 'notes'],
  sealed_letters: ['title', 'body'],
};

function assertNoPlaintextOnEncryptedRow(table: string, row: unknown): void {
  const fields = PLAINTEXT_FIELDS_BY_ENCRYPTED_TABLE[table];
  if (!fields || !row || typeof row !== 'object') return;
  const rec = row as Record<string, unknown>;
  if (rec.encrypted !== true) return;
  for (const field of fields) {
    const val = rec[field];
    if (val !== null && val !== undefined && val !== '') {
      throw new Error(
        `Refusing to cache decrypted plaintext field "${field}" on encrypted ${table} row.`
      );
    }
  }
}

/**
 * Enforces the ciphertext-only invariant for offline cache and outbox records.
 * Encrypted vault_items and sealed_letters rows may only be persisted offline
 * with plaintext content fields cleared to null/undefined.
 */
export function assertCiphertextOnlyValue(table: string, value: unknown): void {
  if (!(table in PLAINTEXT_FIELDS_BY_ENCRYPTED_TABLE)) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoPlaintextOnEncryptedRow(table, item);
    }
    return;
  }
  assertNoPlaintextOnEncryptedRow(table, value);
}

export function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        const outbox = db.createObjectStore(OUTBOX_STORE, { keyPath: 'client_op_id' });
        outbox.createIndex('by_status', 'status', { unique: false });
        outbox.createIndex('by_created_at', 'created_at', { unique: false });
      }
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'cache_key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open offline IndexedDB store.'));
  });
}

function runTx<T>(
  mode: IDBTransactionMode,
  storeName: string,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Offline IndexedDB request failed.'));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('Offline IndexedDB transaction failed.'));
        };
      })
  );
}

export async function getOutboxEntry(clientOpId: string): Promise<OutboxEntry | undefined> {
  return runTx<OutboxEntry | undefined>('readonly', OUTBOX_STORE, (store) =>
    store.get(clientOpId) as IDBRequest<OutboxEntry | undefined>
  );
}

export async function putOutboxEntry(entry: OutboxEntry): Promise<void> {
  if (typeof entry.payload.table === 'string') {
    assertCiphertextOnlyValue(entry.payload.table, entry.payload);
  }
  await runTx<IDBValidKey>('readwrite', OUTBOX_STORE, (store) => store.put(entry));
}

export async function getAllOutboxEntries(): Promise<OutboxEntry[]> {
  const rows = await runTx<OutboxEntry[]>('readonly', OUTBOX_STORE, (store) =>
    store.getAll() as IDBRequest<OutboxEntry[]>
  );
  return (rows ?? []).sort((a, b) => {
    if (a.created_at !== b.created_at) return a.created_at - b.created_at;
    return a.client_op_id.localeCompare(b.client_op_id);
  });
}

export async function deleteOutboxEntry(clientOpId: string): Promise<void> {
  await runTx<undefined>('readwrite', OUTBOX_STORE, (store) => store.delete(clientOpId));
}

export async function getCacheEntry<T>(cacheKey: string): Promise<CacheEntry<T> | undefined> {
  return runTx<CacheEntry<T> | undefined>('readonly', CACHE_STORE, (store) =>
    store.get(cacheKey) as IDBRequest<CacheEntry<T> | undefined>
  );
}

export async function putCacheEntry<T>(
  cacheKey: string,
  table: string,
  value: T,
  updatedAtMs = Date.now()
): Promise<void> {
  assertCiphertextOnlyValue(table, value);
  const record: CacheEntry<T> = {
    cache_key: cacheKey,
    table,
    value,
    updated_at_ms: updatedAtMs,
  };
  await runTx<IDBValidKey>('readwrite', CACHE_STORE, (store) => store.put(record));
}

export async function clearOfflineDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([OUTBOX_STORE, CACHE_STORE], 'readwrite');
    tx.objectStore(OUTBOX_STORE).clear();
    tx.objectStore(CACHE_STORE).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not clear offline IndexedDB store.'));
    };
  });
}
