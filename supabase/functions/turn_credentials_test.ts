import {
  DEFAULT_TURN_TTL_SECONDS,
  hasTurnRelay,
  normalizeMeteredDomain,
  resolveTurnCredentials,
  sanitizeIceServers,
} from './_shared/turnCredentials.ts';

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

Deno.test('falls back cleanly to public STUN when TURN env vars are absent', async () => {
  const result = await resolveTurnCredentials({});
  assertEquals(result.provider, 'stun_fallback', 'provider');
  assertEquals(result.relayAvailable, false, 'relayAvailable');
  assertEquals(result.ttlSeconds, DEFAULT_TURN_TTL_SECONDS, 'ttlSeconds');
  assertEquals(result.iceServers.length >= 1, true, 'at least one STUN server');
  assertEquals(result.warning !== null && result.warning.length > 0, true, 'warning present');
});

Deno.test('normalizeMeteredDomain strips schemes/paths and blocks invalid hosts', () => {
  assertEquals(normalizeMeteredDomain('https://MyApp.Metered.Live/path'), 'myapp.metered.live', 'strip scheme and path');
  assertEquals(normalizeMeteredDomain('app.metered.live:443'), 'app.metered.live', 'strip port');
  assertEquals(normalizeMeteredDomain('localhost'), null, 'reject single label host');
  assertEquals(normalizeMeteredDomain('bad host with spaces'), null, 'reject spaces');
});

Deno.test('sanitizeIceServers keeps only valid stun/turn URLs and detects relay support', () => {
  const cleaned = sanitizeIceServers([
    { urls: 'https://evil.example/nope' },
    { urls: ['stun:stun.example:3478', 'javascript:alert(1)'] },
    { urls: 'turns:relay.example:5349', username: 'u', credential: 'p' },
  ]);
  assertEquals(cleaned.length, 2, 'drops invalid entry');
  assertEquals(hasTurnRelay(cleaned), true, 'detects turns relay');
  assertEquals(hasTurnRelay([cleaned[0]]), false, 'stun only has no relay');
});

Deno.test('fetches Metered TURN credentials server-side without exposing API key', async () => {
  let calledUrl = '';
  const result = await resolveTurnCredentials(
    {
      provider: 'metered',
      meteredDomain: 'aeorbound-dev.metered.live',
      meteredApiKey: 'secret-metered-key',
    },
    async (input) => {
      calledUrl = String(input);
      return new Response(
        JSON.stringify([
          { urls: 'stun:stun.relay.metered.ca:80' },
          {
            urls: 'turn:global.relay.metered.ca:80',
            username: 'ephemeral-user',
            credential: 'ephemeral-pass',
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  );

  assertEquals(
    calledUrl.startsWith('https://aeorbound-dev.metered.live/api/v1/turn/credentials?apiKey='),
    true,
    'calls Metered endpoint'
  );
  assertEquals(result.provider, 'metered', 'provider');
  assertEquals(result.relayAvailable, true, 'relayAvailable');
  assertEquals(result.warning, null, 'no warning');
  assertEquals(JSON.stringify(result).includes('secret-metered-key'), false, 'never leaks api key');
});

Deno.test('fetches Cloudflare TURN credentials when TURN_PROVIDER=cloudflare', async () => {
  let calledUrl = '';
  let calledAuth = '';
  const result = await resolveTurnCredentials(
    {
      provider: 'cloudflare',
      cloudflareKeyId: 'cf_key_12345678',
      cloudflareApiToken: 'secret-cf-token',
    },
    async (input, init) => {
      calledUrl = String(input);
      calledAuth = String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '');
      return new Response(
        JSON.stringify({
          iceServers: {
            urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp'],
            username: 'cf-user',
            credential: 'cf-pass',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
  );

  assertEquals(
    calledUrl,
    'https://rtc.live.cloudflare.com/v1/turn/keys/cf_key_12345678/credentials/generate-ice-servers',
    'calls Cloudflare endpoint'
  );
  assertEquals(calledAuth, 'Bearer secret-cf-token', 'sends bearer token server-side');
  assertEquals(result.provider, 'cloudflare', 'provider');
  assertEquals(result.relayAvailable, true, 'relayAvailable');
  assertEquals(result.warning, null, 'no warning');
  assertEquals(JSON.stringify(result).includes('secret-cf-token'), false, 'never leaks token');
});

Deno.test('falls back safely to STUN if upstream TURN provider errors', async () => {
  const result = await resolveTurnCredentials(
    {
      provider: 'metered',
      meteredDomain: 'aeorbound-dev.metered.live',
      meteredApiKey: 'secret-metered-key',
    },
    async () => new Response('upstream failure with secret-metered-key', { status: 502 })
  );

  assertEquals(result.provider, 'stun_fallback', 'provider');
  assertEquals(result.relayAvailable, false, 'relayAvailable');
  assertEquals(JSON.stringify(result).includes('secret-metered-key'), false, 'never leaks secret');
});
