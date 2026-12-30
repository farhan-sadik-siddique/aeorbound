export const YOUTUBE_EMBED_ORIGIN = 'https://www.youtube-nocookie.com';
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Strictly extracts an exact 11-character YouTube video ID from supported
 * YouTube URL formats (watch?v=, youtu.be/, shorts/, live/, embed/) or a
 * bare 11-char ID. Rejects javascript:, arbitrary hosts, and malformed input.
 */
export function parseYouTubeVideoId(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_RE.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  let candidate: string | null = null;

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    candidate = seg;
  } else if (YOUTUBE_HOSTS.has(host)) {
    const path = parsed.pathname;
    if (path === '/watch' || path === '/watch/') {
      candidate = parsed.searchParams.get('v');
    } else {
      const parts = path.split('/').filter(Boolean);
      const prefix = parts[0];
      if (prefix === 'shorts' || prefix === 'live' || prefix === 'embed') {
        candidate = parts[1] ?? null;
      }
    }
  }

  if (!candidate || !YOUTUBE_ID_RE.test(candidate)) {
    return null;
  }
  return candidate;
}

/**
 * Builds a strict privacy-enhanced YouTube embed URL from a validated 11-char ID.
 * Returns null if videoId or origin is invalid.
 */
export function buildYouTubeEmbedUrl(videoId: string, origin: string): string | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  let safeOrigin = '';
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
      return null;
    }
    safeOrigin = parsedOrigin.origin;
  } catch {
    return null;
  }
  return `${YOUTUBE_EMBED_ORIGIN}/embed/${videoId}?enablejsapi=1&rel=0&playsinline=1&origin=${encodeURIComponent(safeOrigin)}`;
}
