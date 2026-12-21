import type { SearchDocument } from './bm25';
import { isAllowlistedSource } from './sources';

const DB_NAME = 'aeorbound_search_index_v1';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

export interface SearchStorageAdapter {
  getAll(): Promise<SearchDocument[]>;
  putMany(docs: ReadonlyArray<SearchDocument>): Promise<void>;
  deleteMany(keys: ReadonlyArray<string>): Promise<void>;
  clear(): Promise<void>;
}

export interface IndexSyncSummary {
  upserted: number;
  removed: number;
  unchanged: number;
  rejected: number;
  total: number;
}

export function makeDocumentKey(sourceTable: string, sourceId: string): string {
  return `${sourceTable}:${sourceId}`;
}

export function createMemorySearchStorage(): SearchStorageAdapter {
  const map = new Map<string, SearchDocument>();
  return {
    async getAll() {
      return [...map.values()];
    },
    async putMany(docs) {
      for (const doc of docs) map.set(doc.key, doc);
    },
    async deleteMany(keys) {
      for (const key of keys) map.delete(key);
    },
    async clear() {
      map.clear();
    },
  };
}

function openSearchDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open search index storage.'));
  });
}

export function createIndexedDbSearchStorage(): SearchStorageAdapter {
  if (typeof indexedDB === 'undefined') {
    return createMemorySearchStorage();
  }

  return {
    async getAll() {
      const db = await openSearchDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as SearchDocument[]) ?? []);
        req.onerror = () => reject(req.error ?? new Error('Failed to read search index.'));
      });
    },
    async putMany(docs) {
      if (docs.length === 0) return;
      const db = await openSearchDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const doc of docs) store.put(doc);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to update search index.'));
      });
    },
    async deleteMany(keys) {
      if (keys.length === 0) return;
      const db = await openSearchDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const key of keys) store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to prune search index.'));
      });
    },
    async clear() {
      const db = await openSearchDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear search index.'));
      });
    },
  };
}

/**
 * Incrementally synchronizes on-device search documents by updatedAt timestamp.
 * Strictly rejects any document whose sourceTable is not on SEARCH_ALLOWLIST.
 */
export async function syncSearchIndex(
  storage: SearchStorageAdapter,
  incomingDocs: ReadonlyArray<SearchDocument>
): Promise<IndexSyncSummary> {
  const existing = await storage.getAll();
  const existingByKey = new Map(existing.map((d) => [d.key, d]));
  const seenKeys = new Set<string>();
  const toPut: SearchDocument[] = [];
  let unchanged = 0;
  let rejected = 0;

  for (const doc of incomingDocs) {
    if (!isAllowlistedSource(doc.sourceTable)) {
      rejected += 1;
      continue;
    }
    const key = doc.key || makeDocumentKey(doc.sourceTable, doc.sourceId);
    const normalizedDoc: SearchDocument = { ...doc, key };
    seenKeys.add(key);

    const prev = existingByKey.get(key);
    if (prev && prev.updatedAt === normalizedDoc.updatedAt) {
      unchanged += 1;
    } else {
      toPut.push(normalizedDoc);
    }
  }

  const toDelete: string[] = [];
  for (const key of existingByKey.keys()) {
    if (!seenKeys.has(key)) toDelete.push(key);
  }

  await storage.putMany(toPut);
  await storage.deleteMany(toDelete);

  return {
    upserted: toPut.length,
    removed: toDelete.length,
    unchanged,
    rejected,
    total: seenKeys.size,
  };
}
