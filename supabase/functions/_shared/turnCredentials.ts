export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export type TurnProviderName = 'metered' | 'cloudflare' | 'static' | 'stun_fallback';

export interface TurnCredentialsResult {
  iceServers: IceServerEntry[];
  provider: TurnProviderName;
  relayAvailable: boolean;
  ttlSeconds: number;
  warning: string | null;
}

export interface TurnEnvConfig {
  provider?: string;
  meteredDomain?: string;
  meteredApiKey?: string;
  cloudflareKeyId?: string;
  cloudflareApiToken?: string;
  staticUrls?: string;
  staticUsername?: string;
  staticCredential?: string;
}

export const DEFAULT_TURN_TTL_SECONDS = 3600;

export const PUBLIC_STUN_ICE_SERVERS: ReadonlyArray<IceServerEntry> = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

const ICE_URL_SCHEME_RE = /^(stun|stuns|turn|turns):/i;
const HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const CF_KEY_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

export function normalizeMeteredDomain(raw: string | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith('https://')) cleaned = cleaned.slice('https://'.length);
  if (cleaned.startsWith('http://')) cleaned = cleaned.slice('http://'.length);
  cleaned = cleaned.split('/')[0] ?? '';
  cleaned = cleaned.split(':')[0] ?? '';
  if (!cleaned || !HOSTNAME_RE.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeIceServers(raw: unknown): IceServerEntry[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  const out: IceServerEntry[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawUrls = obj.urls;
    let urls: string | string[] | null = null;

    if (typeof rawUrls === 'string' && ICE_URL_SCHEME_RE.test(rawUrls.trim())) {
      urls = rawUrls.trim();
    } else if (Array.isArray(rawUrls)) {
      const valid = rawUrls
        .filter((u): u is string => typeof u === 'string' && ICE_URL_SCHEME_RE.test(u.trim()))
        .map((u) => u.trim());
      if (valid.length > 0) urls = valid;
    }

    if (!urls) continue;
    const entry: IceServerEntry = { urls };
    if (typeof obj.username === 'string' && obj.username.length > 0) {
      entry.username = obj.username;
    }
    if (typeof obj.credential === 'string' && obj.credential.length > 0) {
      entry.credential = obj.credential;
    }
    out.push(entry);
  }

  return out;
}

export function hasTurnRelay(servers: ReadonlyArray<IceServerEntry>): boolean {
  for (const server of servers) {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    if (urls.some((u) => /^turns?:/i.test(u.trim()))) {
      return true;
    }
  }
  return false;
}

export function stunFallbackResult(warning: string): TurnCredentialsResult {
  return {
    iceServers: PUBLIC_STUN_ICE_SERVERS.map((s) => ({
      urls: Array.isArray(s.urls) ? [...s.urls] : s.urls,
    })),
    provider: 'stun_fallback',
    relayAvailable: false,
    ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
    warning,
  };
}

function selectProvider(env: TurnEnvConfig): 'metered' | 'cloudflare' | 'static' | null {
  const explicit = (env.provider ?? '').trim().toLowerCase();
  if (explicit === 'metered') return 'metered';
  if (explicit === 'cloudflare') return 'cloudflare';
  if (explicit === 'static' || explicit === 'expressturn') return 'static';
  if (explicit === 'none' || explicit === 'stun') return null;

  // Auto-detect if TURN_PROVIDER is omitted but provider env vars are present.
  if (env.meteredDomain?.trim() && env.meteredApiKey?.trim()) return 'metered';
  if (env.cloudflareKeyId?.trim() && env.cloudflareApiToken?.trim()) return 'cloudflare';
  if (
    env.staticUrls?.trim() &&
    env.staticUsername?.trim() &&
    env.staticCredential?.trim()
  ) {
    return 'static';
  }
  return null;
}

/**
 * Fetches short-lived ICE/TURN credentials server-side from Metered, Cloudflare,
 * or static TURN server env vars (such as ExpressTURN), falling back cleanly to
 * public STUN when TURN env vars are absent, invalid, or unreachable.
 * Never returns API keys, tokens, or account domains to the caller.
 */
export async function resolveTurnCredentials(
  env: TurnEnvConfig,
  fetchFn: typeof fetch = fetch
): Promise<TurnCredentialsResult> {
  const provider = selectProvider(env);
  if (!provider) {
    return stunFallbackResult(
      'TURN relay is not configured yet. Calls use STUN only and may fail across strict NATs or mobile networks.'
    );
  }

  if (provider === 'static') {
    const urls = (env.staticUrls ?? '')
      .split(',')
      .map((u) => u.trim())
      .filter((u) => u.length > 0);
    const username = env.staticUsername?.trim() ?? '';
    const credential = env.staticCredential?.trim() ?? '';

    if (urls.length === 0 || !username || !credential) {
      return stunFallbackResult(
        'Static TURN environment variables are incomplete. Falling back to STUN only.'
      );
    }

    const relayServers = sanitizeIceServers([{ urls, username, credential }]);
    if (!hasTurnRelay(relayServers)) {
      return stunFallbackResult(
        'Static TURN URLs contained no valid turn: or turns: relay. Falling back to STUN only.'
      );
    }

    const stunServers: IceServerEntry[] = PUBLIC_STUN_ICE_SERVERS.map((s) => ({
      urls: Array.isArray(s.urls) ? [...s.urls] : s.urls,
    }));

    return {
      iceServers: [...stunServers, ...relayServers],
      provider: 'static',
      relayAvailable: true,
      ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
      warning: null,
    };
  }

  if (provider === 'metered') {
    const domain = normalizeMeteredDomain(env.meteredDomain);
    const apiKey = env.meteredApiKey?.trim() ?? '';
    if (!domain || !apiKey) {
      return stunFallbackResult(
        'Metered TURN environment variables are incomplete. Falling back to STUN only.'
      );
    }

    try {
      const endpoint = `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
      const res = await fetchFn(endpoint, { method: 'GET' });
      if (!res.ok) {
        return stunFallbackResult(
          'TURN relay credential request failed. Falling back to STUN only.'
        );
      }
      const data = await res.json();
      const iceServers = sanitizeIceServers(data);
      if (iceServers.length === 0) {
        return stunFallbackResult(
          'TURN relay returned no valid ICE servers. Falling back to STUN only.'
        );
      }
      const relayAvailable = hasTurnRelay(iceServers);
      return {
        iceServers,
        provider: relayAvailable ? 'metered' : 'stun_fallback',
        relayAvailable,
        ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
        warning: relayAvailable
          ? null
          : 'TURN provider returned STUN-only servers without relay fallback.',
      };
    } catch {
      return stunFallbackResult(
        'TURN relay provider could not be reached. Falling back to STUN only.'
      );
    }
  }

  // provider === 'cloudflare'
  const keyId = env.cloudflareKeyId?.trim() ?? '';
  const apiToken = env.cloudflareApiToken?.trim() ?? '';
  if (!CF_KEY_ID_RE.test(keyId) || !apiToken) {
    return stunFallbackResult(
      'Cloudflare TURN environment variables are incomplete. Falling back to STUN only.'
    );
  }

  try {
    const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`;
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ttl: DEFAULT_TURN_TTL_SECONDS }),
    });
    if (!res.ok) {
      return stunFallbackResult(
        'TURN relay credential request failed. Falling back to STUN only.'
      );
    }
    const data = (await res.json()) as Record<string, unknown>;
    const iceServers = sanitizeIceServers(data?.iceServers);
    if (iceServers.length === 0) {
      return stunFallbackResult(
        'TURN relay returned no valid ICE servers. Falling back to STUN only.'
      );
    }
    const relayAvailable = hasTurnRelay(iceServers);
    return {
      iceServers,
      provider: relayAvailable ? 'cloudflare' : 'stun_fallback',
      relayAvailable,
      ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
      warning: relayAvailable
        ? null
        : 'TURN provider returned STUN-only servers without relay fallback.',
    };
  } catch {
    return stunFallbackResult(
      'TURN relay provider could not be reached. Falling back to STUN only.'
    );
  }
}
