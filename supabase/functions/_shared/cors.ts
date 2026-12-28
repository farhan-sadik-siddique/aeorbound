const DEFAULT_ALLOWED_ORIGINS = new Set<string>([
  'https://aeorbound.vercel.app',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
]);

const VERCEL_PREVIEW_ORIGIN_RE = /^https:\/\/aeorbound(?:-[a-z0-9-]+)?\.vercel\.app$/;

function parseExtraOrigins(extraAllowedOrigins?: string): Set<string> {
  const out = new Set<string>();
  if (!extraAllowedOrigins) return out;
  for (const part of extraAllowedOrigins.split(',')) {
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      out.add(trimmed);
    }
  }
  return out;
}

export function isAllowedOrigin(
  origin: string | null,
  extraAllowedOrigins?: string
): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  if (trimmed.length === 0) return false;
  if (DEFAULT_ALLOWED_ORIGINS.has(trimmed)) return true;
  if (VERCEL_PREVIEW_ORIGIN_RE.test(trimmed)) return true;
  const extra = parseExtraOrigins(extraAllowedOrigins);
  return extra.has(trimmed);
}

/**
 * Builds CORS headers for browser-invoked Supabase Edge Functions.
 * Only reflects exact allowlisted origins in Access-Control-Allow-Origin.
 */
export function buildCorsHeaders(
  origin: string | null,
  extraAllowedOrigins?: string
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };

  if (origin && isAllowedOrigin(origin, extraAllowedOrigins)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

/**
 * Returns a 204 preflight response with CORS headers for OPTIONS requests,
 * or null for all other HTTP methods.
 */
export function handleCorsPreflight(
  req: Request,
  extraAllowedOrigins?: string
): Response | null {
  if (req.method !== 'OPTIONS') {
    return null;
  }
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(req.headers.get('Origin'), extraAllowedOrigins),
  });
}
