export interface UrlApiLike {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
}

export interface TrackedMediaUrl {
  id: string;
  url: string;
  expiresAtMs: number;
}

/**
 * Deterministic registry for decrypted `blob:` object URLs.
 * Ensures object URLs are always revoked on lightbox close, unmount, or message TTL expiry.
 */
export class MediaUrlRegistry {
  private readonly entries = new Map<string, TrackedMediaUrl>();
  private readonly urlApi: UrlApiLike;

  constructor(urlApi: UrlApiLike = URL) {
    this.urlApi = urlApi;
  }

  register(id: string, blob: Blob, expiresAtMs: number): string {
    this.revoke(id);
    const url = this.urlApi.createObjectURL(blob);
    this.entries.set(id, { id, url, expiresAtMs });
    return url;
  }

  get(id: string): string | null {
    return this.entries.get(id)?.url ?? null;
  }

  revoke(id: string): boolean {
    const existing = this.entries.get(id);
    if (!existing) return false;
    this.entries.delete(id);
    this.urlApi.revokeObjectURL(existing.url);
    return true;
  }

  revokeExpired(nowMs: number): string[] {
    const removed: string[] = [];
    for (const [id, entry] of this.entries) {
      if (!Number.isFinite(entry.expiresAtMs) || entry.expiresAtMs <= nowMs) {
        this.entries.delete(id);
        this.urlApi.revokeObjectURL(entry.url);
        removed.push(id);
      }
    }
    return removed;
  }

  revokeAll(): number {
    const count = this.entries.size;
    for (const entry of this.entries.values()) {
      this.urlApi.revokeObjectURL(entry.url);
    }
    this.entries.clear();
    return count;
  }

  get size(): number {
    return this.entries.size;
  }
}
