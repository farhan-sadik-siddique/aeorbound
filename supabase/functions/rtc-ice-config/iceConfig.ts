import {
  DEFAULT_TURN_TTL_SECONDS,
  PUBLIC_STUN_ICE_SERVERS,
  hasTurnRelay,
  sanitizeIceServers,
  type IceServerEntry,
} from '../_shared/turnCredentials.ts';

export interface RtcIceEnvConfig {
  turnUrls?: string;
  turnUsername?: string;
  turnCredential?: string;
}

export interface RtcIceConfigResult {
  iceServers: IceServerEntry[];
  relayAvailable: boolean;
  ttlSeconds: number;
  provider: 'stun' | 'stun_turn';
  warning: string | null;
}

/**
 * Builds WebRTC ICE server config for couple-scoped Co-Play calls.
 * Always includes public Google STUN servers so Dev works with zero secrets.
 * Appends TURN relay servers only when TURN_URLS, TURN_USERNAME, and
 * TURN_CREDENTIAL are all configured and contain a valid turn:/turns: URL.
 */
export function buildRtcIceConfig(env: RtcIceEnvConfig): RtcIceConfigResult {
  const stunServers: IceServerEntry[] = PUBLIC_STUN_ICE_SERVERS.map((entry) => ({
    urls: Array.isArray(entry.urls) ? [...entry.urls] : entry.urls,
  }));

  const rawUrls = (env.turnUrls ?? '')
    .split(',')
    .map((u) => u.trim())
    .filter((u) => u.length > 0);
  const username = env.turnUsername?.trim() ?? '';
  const credential = env.turnCredential?.trim() ?? '';

  if (rawUrls.length === 0 && !username && !credential) {
    return {
      iceServers: stunServers,
      relayAvailable: false,
      ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
      provider: 'stun',
      warning:
        'Relay fallback (TURN) is not configured. Calls use STUN only and may fail on strict networks.',
    };
  }

  if (rawUrls.length === 0 || !username || !credential) {
    return {
      iceServers: stunServers,
      relayAvailable: false,
      ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
      provider: 'stun',
      warning:
        'TURN server secrets are incomplete. Falling back to STUN only.',
    };
  }

  const relayServers = sanitizeIceServers([{ urls: rawUrls, username, credential }]);
  if (!hasTurnRelay(relayServers)) {
    return {
      iceServers: stunServers,
      relayAvailable: false,
      ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
      provider: 'stun',
      warning:
        'TURN_URLS contained no valid turn: or turns: server. Falling back to STUN only.',
    };
  }

  return {
    iceServers: [...stunServers, ...relayServers],
    relayAvailable: true,
    ttlSeconds: DEFAULT_TURN_TTL_SECONDS,
    provider: 'stun_turn',
    warning: null,
  };
}
