/**
 * Per-model Cache Storage inspection and deletion helpers.
 * Only public Hugging Face model weights live in Cache Storage (transformers-cache).
 * Private user embeddings, text, and Supabase responses are never written here.
 */

export interface CachedModelItem {
  id: string;
  cacheName: string;
  url: string;
  label: string;
  sizeBytes: number | null;
}

const KNOWN_MODEL_LABELS: ReadonlyArray<{ pattern: string; label: string }> = [
  { pattern: 'multilingual-e5-small', label: 'Semantic search (multilingual-e5-small)' },
  { pattern: 'banglabert', label: 'Bangla sentiment (BanglaBERT)' },
  { pattern: 'sentiment', label: 'Tone analysis model' },
];

export function labelForModelUrl(url: string): string {
  const lower = url.toLowerCase();
  for (const item of KNOWN_MODEL_LABELS) {
    if (lower.includes(item.pattern)) return item.label;
  }
  const parts = url.split('/');
  return parts[parts.length - 1] || 'Model asset';
}

export function isPublicModelCacheName(cacheName: string): boolean {
  const lower = cacheName.toLowerCase();
  return lower.includes('transformers') || lower.includes('onnx') || lower.includes('model');
}

export async function listCachedModels(): Promise<CachedModelItem[]> {
  if (typeof globalThis.caches === 'undefined') return [];
  const names = await globalThis.caches.keys();
  const items: CachedModelItem[] = [];

  for (const cacheName of names) {
    if (!isPublicModelCacheName(cacheName)) continue;
    const cache = await globalThis.caches.open(cacheName);
    const requests = await cache.keys();
    for (const req of requests) {
      let sizeBytes: number | null = null;
      try {
        const res = await cache.match(req);
        const len = res?.headers.get('content-length');
        if (len && /^\d+$/.test(len)) {
          sizeBytes = Number.parseInt(len, 10);
        }
      } catch {
        sizeBytes = null;
      }
      items.push({
        id: `${cacheName}::${req.url}`,
        cacheName,
        url: req.url,
        label: labelForModelUrl(req.url),
        sizeBytes,
      });
    }
  }

  return items;
}

export async function deleteCachedModelItem(item: CachedModelItem): Promise<boolean> {
  if (typeof globalThis.caches === 'undefined') return false;
  const cache = await globalThis.caches.open(item.cacheName);
  return cache.delete(item.url);
}

export async function clearAllCachedModels(): Promise<number> {
  if (typeof globalThis.caches === 'undefined') return 0;
  const names = await globalThis.caches.keys();
  let removed = 0;
  for (const name of names) {
    if (!isPublicModelCacheName(name)) continue;
    const deleted = await globalThis.caches.delete(name);
    if (deleted) removed += 1;
  }
  return removed;
}
