export const CHAT_MEDIA_BUCKET = 'chat-media';
export const CHAT_MEDIA_MAX_PLAINTEXT_BYTES = 20 * 1024 * 1024; // 20 MB (20,971,520 bytes)
export const CHAT_MEDIA_BUCKET_LIMIT_BYTES = CHAT_MEDIA_MAX_PLAINTEXT_BYTES + 1024; // 20 MB + 1 KB (20,972,544 bytes)
export const CHAT_MEDIA_MAX_IMAGE_EDGE = 1600;
export const CHAT_MEDIA_IMAGE_QUALITY = 0.82;
export const CHAT_MEDIA_MAX_SIGNED_URL_SECONDS = 3600;

export type ChatMediaKind = 'image' | 'video' | 'audio' | 'file';

export interface MediaSizeCheckResult {
  ok: boolean;
  reason: 'empty' | 'too_large' | null;
}

/**
 * Enforces the 20 MB plaintext limit BEFORE client-side encryption or upload.
 */
export function validateMediaFileSize(sizeBytes: number): MediaSizeCheckResult {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, reason: 'empty' };
  }
  if (sizeBytes > CHAT_MEDIA_MAX_PLAINTEXT_BYTES) {
    return { ok: false, reason: 'too_large' };
  }
  return { ok: true, reason: null };
}

/**
 * Verifies raw ciphertext byte length fits within the chat-media bucket limit (20 MB + 1 KB).
 */
export function validateEncryptedSize(encryptedBytes: number): boolean {
  return (
    Number.isFinite(encryptedBytes) &&
    encryptedBytes > 0 &&
    encryptedBytes <= CHAT_MEDIA_BUCKET_LIMIT_BYTES
  );
}

export function classifyMessageKindFromMime(mimeType: string): ChatMediaKind {
  const lower = mimeType.toLowerCase();
  if (lower.startsWith('image/')) return 'image';
  if (lower.startsWith('video/')) return 'video';
  if (lower.startsWith('audio/')) return 'audio';
  return 'file';
}

export function buildAttachmentStoragePath(
  coupleId: string,
  messageId: string,
  attachmentId: string
): string {
  return `${coupleId.toLowerCase()}/${messageId.toLowerCase()}/${attachmentId.toLowerCase()}`;
}

/**
 * Clamps Supabase Storage signed URL lifetime so it NEVER outlives the
 * parent message's remaining expires_at window. Returns 0 when already expired.
 */
export function computeSignedUrlExpiresInSeconds(
  expiresAtMs: number,
  nowMs = Date.now(),
  maxSeconds = CHAT_MEDIA_MAX_SIGNED_URL_SECONDS
): number {
  if (!Number.isFinite(expiresAtMs) || !Number.isFinite(nowMs)) return 0;
  const remainingSec = Math.floor((expiresAtMs - nowMs) / 1000);
  if (remainingSec <= 0) return 0;
  return Math.min(remainingSec, maxSeconds);
}

const VOICE_RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
] as const;

/**
 * Selects WebM/Opus when available, falling back to MP4/AAC for iOS Safari.
 */
export function pickSupportedAudioRecorderMime(
  isTypeSupported: (mime: string) => boolean
): string {
  for (const candidate of VOICE_RECORDER_MIME_CANDIDATES) {
    try {
      if (isTypeSupported(candidate)) return candidate;
    } catch {
      // Ignore browser quirks when probing MIME support.
    }
  }
  return '';
}

export function fileExtensionForAudioMime(mimeType: string): string {
  return mimeType.toLowerCase().includes('mp4') ? 'm4a' : 'webm';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(durationSec: number): string {
  const safe = Math.max(0, Math.round(durationSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function replaceExtension(filename: string, newExt: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0) return `${filename}.${newExt}`;
  return `${filename.slice(0, idx)}.${newExt}`;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses raster photos client-side via Canvas to WebP (with JPEG fallback)
 * before encryption. Leaves animated GIFs, SVGs, videos, audio, and generic files untouched.
 */
export async function compressPhotoIfEligible(file: File): Promise<File> {
  const mime = file.type.toLowerCase();
  if (!mime.startsWith('image/') || mime === 'image/gif' || mime === 'image/svg+xml') {
    return file;
  }
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const maxDim = Math.max(bitmap.width, bitmap.height);
    const scale = maxDim > CHAT_MEDIA_MAX_IMAGE_EDGE ? CHAT_MEDIA_MAX_IMAGE_EDGE / maxDim : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    // Prefer WebP; fall back to JPEG when WebP encoding is unavailable.
    let blob = await canvasToBlob(canvas, 'image/webp', CHAT_MEDIA_IMAGE_QUALITY);
    let outMime = 'image/webp';
    let outExt = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', CHAT_MEDIA_IMAGE_QUALITY);
      outMime = 'image/jpeg';
      outExt = 'jpg';
    }

    if (!blob || blob.size === 0 || blob.size >= file.size) {
      return file;
    }

    return new File([blob], replaceExtension(file.name, outExt), {
      type: outMime,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
