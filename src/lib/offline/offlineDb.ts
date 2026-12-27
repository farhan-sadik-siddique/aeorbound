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
export const OFFLINE_DB_VERSION = 3;
const OUTBOX_STORE = 'outbox';
const CACHE_STORE = 'cache';
const CHAT_MESSAGES_STORE = 'chat_messages';
const CHAT_MEDIA_STORE = 'chat_media';

export interface CachedCiphertextMessage {
  id: string;
  couple_id: string;
  sender_id: string;
  kind: string;
  ciphertext: string;
  iv: string;
  key_version: number;
  sender_envelope: unknown;
  recipient_envelope: unknown;
  reply_to: string | null;
  created_at: string;
  expires_at: string;
  expires_at_ms: number;
  read_at: string | null;
}

export interface CachedCiphertextMedia {
  id: string; // attachment id
  message_id: string;
  couple_id: string;
  storage_path: string;
  iv: string;
  size_bytes: number;
  ciphertext_bytes: ArrayBuffer;
  expires_at: string;
  expires_at_ms: number;
}

const PLAINTEXT_FIELDS_BY_ENCRYPTED_TABLE: Record<string, ReadonlyArray<string>> = {
  vault_items: ['title', 'link', 'budget', 'occasion', 'notes'],
  sealed_letters: ['title', 'body'],
  messages: ['text', 'body', 'plaintext', 'message', 'content'],
  attachments: [
    'filename',
    'mime_type',
    'mimeType',
    'plaintext',
    'dataUrl',
    'blob',
    'text',
    'caption',
    'duration',
    'durationSec',
  ],
};

function isBinaryBuffer(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return true;
  return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
}

function assertNoPlaintextOnEncryptedRow(table: string, row: unknown): void {
  const fields = PLAINTEXT_FIELDS_BY_ENCRYPTED_TABLE[table];
  if (!fields || !row || typeof row !== 'object') return;
  const rec = row as Record<string, unknown>;
  if (table === 'messages') {
    for (const field of fields) {
      const val = rec[field];
      if (val !== null && val !== undefined && val !== '') {
        throw new Error(
          `Refusing to cache decrypted plaintext field "${field}" on messages row.`
        );
      }
    }
    if (typeof rec.ciphertext !== 'string' || rec.ciphertext.length === 0) {
      throw new Error('Refusing to cache messages row without ciphertext.');
    }
    if (typeof rec.iv !== 'string' || rec.iv.length === 0) {
      throw new Error('Refusing to cache messages row without iv.');
    }
    return;
  }
  if (table === 'attachments') {
    for (const field of fields) {
      const val = rec[field];
      if (val !== null && val !== undefined && val !== '') {
        throw new Error(
          `Refusing to cache decrypted plaintext field "${field}" on attachments row.`
        );
      }
    }
    if (typeof rec.iv !== 'string' || rec.iv.length === 0) {
      throw new Error('Refusing to cache attachments row without iv.');
    }
    if (!isBinaryBuffer(rec.ciphertext_bytes)) {
      throw new Error('Refusing to cache attachments row without raw binary ciphertext_bytes.');
    }
    return;
  }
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
 * Enforces the ciphertext-only invariant for offline cache, chat_messages, chat_media, and outbox records.
 * Encrypted vault_items, sealed_letters, messages, and attachments rows may only be persisted offline
 * without decrypted plaintext content fields.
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
      if (!db.objectStoreNames.contains(CHAT_MESSAGES_STORE)) {
        const chatStore = db.createObjectStore(CHAT_MESSAGES_STORE, { keyPath: 'id' });
        chatStore.createIndex('by_expires_at', 'expires_at_ms', { unique: false });
        chatStore.createIndex('by_couple_id', 'couple_id', { unique: false });
      }
      if (!db.objectStoreNames.contains(CHAT_MEDIA_STORE)) {
        const mediaStore = db.createObjectStore(CHAT_MEDIA_STORE, { keyPath: 'id' });
        mediaStore.createIndex('by_expires_at', 'expires_at_ms', { unique: false });
        mediaStore.createIndex('by_couple_id', 'couple_id', { unique: false });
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

/**
 * Stores a ciphertext-only chat message row in IndexedDB (Layer 3 cache).
 * Expired rows and any row carrying plaintext fields are rejected.
 */
export async function putChatMessages(
  messages: ReadonlyArray<CachedCiphertextMessage>,
  nowMs = Date.now()
): Promise<void> {
  if (typeof indexedDB === 'undefined' || messages.length === 0) return;
  assertCiphertextOnlyValue('messages', messages);
  const live = messages.filter((m) => m.expires_at_ms > nowMs);
  if (live.length === 0) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CHAT_MESSAGES_STORE, 'readwrite');
    const store = tx.objectStore(CHAT_MESSAGES_STORE);
    for (const msg of live) {
      store.put(msg);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not persist ciphertext chat messages.'));
    };
  });
}

export async function getChatMessagesForCouple(
  coupleId: string,
  nowMs = Date.now()
): Promise<CachedCiphertextMessage[]> {
  if (typeof indexedDB === 'undefined') return [];
  const rows = await runTx<CachedCiphertextMessage[]>('readonly', CHAT_MESSAGES_STORE, (store) =>
    store.index('by_couple_id').getAll(coupleId) as IDBRequest<CachedCiphertextMessage[]>
  );
  return (rows ?? [])
    .filter((m) => m.expires_at_ms > nowMs)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/**
 * Deletes every cached chat message whose expires_at_ms <= nowMs from IndexedDB.
 */
export async function purgeExpiredChatMessages(nowMs = Date.now()): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  const db = await openOfflineDb();
  return new Promise<number>((resolve, reject) => {
    let removed = 0;
    const tx = db.transaction(CHAT_MESSAGES_STORE, 'readwrite');
    const store = tx.objectStore(CHAT_MESSAGES_STORE);
    const index = store.index('by_expires_at');
    const range = IDBKeyRange.upperBound(nowMs);
    const cursorReq = index.openCursor(range);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        removed += 1;
        cursor.continue();
      }
    };
    cursorReq.onerror = () => {
      reject(cursorReq.error ?? new Error('Could not purge expired chat messages.'));
    };
    tx.oncomplete = () => {
      db.close();
      resolve(removed);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Expired chat purge transaction failed.'));
    };
  });
}

/**
 * Stores encrypted raw media bytes in IndexedDB (Layer 3 cache).
 * Expired entries and any object carrying plaintext fields are rejected.
 */
export async function putCachedMedia(
  entry: CachedCiphertextMedia,
  nowMs = Date.now()
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  assertCiphertextOnlyValue('attachments', entry);
  if (!Number.isFinite(entry.expires_at_ms) || entry.expires_at_ms <= nowMs) return;
  await runTx<IDBValidKey>('readwrite', CHAT_MEDIA_STORE, (store) => store.put(entry));
}

export async function getCachedMedia(
  attachmentId: string,
  nowMs = Date.now()
): Promise<CachedCiphertextMedia | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  const row = await runTx<CachedCiphertextMedia | undefined>('readonly', CHAT_MEDIA_STORE, (store) =>
    store.get(attachmentId) as IDBRequest<CachedCiphertextMedia | undefined>
  );
  if (!row || !Number.isFinite(row.expires_at_ms) || row.expires_at_ms <= nowMs) {
    return undefined;
  }
  return row;
}

/**
 * Deletes every cached encrypted media object whose expires_at_ms <= nowMs.
 */
export async function purgeExpiredChatMedia(nowMs = Date.now()): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  const db = await openOfflineDb();
  return new Promise<number>((resolve, reject) => {
    let removed = 0;
    const tx = db.transaction(CHAT_MEDIA_STORE, 'readwrite');
    const store = tx.objectStore(CHAT_MEDIA_STORE);
    const index = store.index('by_expires_at');
    const range = IDBKeyRange.upperBound(nowMs);
    const cursorReq = index.openCursor(range);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        removed += 1;
        cursor.continue();
      }
    };
    cursorReq.onerror = () => {
      reject(cursorReq.error ?? new Error('Could not purge expired chat media.'));
    };
    tx.oncomplete = () => {
      db.close();
      resolve(removed);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Expired chat media purge transaction failed.'));
    };
  });
}

export async function clearOfflineDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [OUTBOX_STORE, CACHE_STORE, CHAT_MESSAGES_STORE, CHAT_MEDIA_STORE],
      'readwrite'
    );
    tx.objectStore(OUTBOX_STORE).clear();
    tx.objectStore(CACHE_STORE).clear();
    tx.objectStore(CHAT_MESSAGES_STORE).clear();
    tx.objectStore(CHAT_MEDIA_STORE).clear();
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
