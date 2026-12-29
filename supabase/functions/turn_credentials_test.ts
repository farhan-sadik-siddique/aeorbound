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

Deno.test('returns static TURN credentials with STUN prepended for static and expressturn providers', async () => {
  const result = await resolveTurnCredentials({
    provider: 'static',
    staticUrls: ' turn:free.expressturn.com:3478?transport=udp , , turns:free.expressturn.com:5349?transport=tcp ',
    staticUsername: ' user-123 ',
    staticCredential: ' pass-456 ',
  });

  assertEquals(result.provider, 'static', 'provider');
  assertEquals(result.relayAvailable, true, 'relayAvailable');
  assertEquals(result.ttlSeconds, DEFAULT_TURN_TTL_SECONDS, 'ttlSeconds');
  assertEquals(result.warning, null, 'no warning');
  assertEquals(result.iceServers.length, 2, 'STUN entry plus static relay entry');
  assertEquals(hasTurnRelay([result.iceServers[0]]), false, 'STUN prepended first');
  assertEquals(hasTurnRelay([result.iceServers[1]]), true, 'TURN relay second');
  assertEquals(
    JSON.stringify(result.iceServers[1].urls),
    JSON.stringify([
      'turn:free.expressturn.com:3478?transport=udp',
      'turns:free.expressturn.com:5349?transport=tcp',
    ]),
    'trimmed non-empty urls'
  );
  assertEquals(result.iceServers[1].username, 'user-123', 'trimmed username');
  assertEquals(result.iceServers[1].credential, 'pass-456', 'trimmed credential');

  const aliasResult = await resolveTurnCredentials({
    provider: 'expressturn',
    staticUrls: 'turn:relay.example.com:3478',
    staticUsername: 'alias-user',
    staticCredential: 'alias-pass',
  });
  assertEquals(aliasResult.provider, 'static', 'expressturn maps to static');
  assertEquals(aliasResult.relayAvailable, true, 'expressturn relayAvailable');

  const autoResult = await resolveTurnCredentials({
    staticUrls: 'turns:relay.example.com:5349',
    staticUsername: 'auto-user',
    staticCredential: 'auto-pass',
  });
  assertEquals(autoResult.provider, 'static', 'auto-detects static');
  assertEquals(autoResult.relayAvailable, true, 'auto-detect relayAvailable');
});

Deno.test('falls back to STUN when static TURN env vars are incomplete', async () => {
  const missingCred = await resolveTurnCredentials({
    provider: 'static',
    staticUrls: 'turn:free.expressturn.com:3478',
    staticUsername: 'only-user',
  });
  assertEquals(missingCred.provider, 'stun_fallback', 'missing credential provider');
  assertEquals(missingCred.relayAvailable, false, 'missing credential relayAvailable');
  assertEquals(missingCred.warning !== null, true, 'missing credential warning');

  const emptyUrls = await resolveTurnCredentials({
    provider: 'static',
    staticUrls: ' , , ',
    staticUsername: 'u',
    staticCredential: 'p',
  });
  assertEquals(emptyUrls.provider, 'stun_fallback', 'empty urls provider');
  assertEquals(emptyUrls.relayAvailable, false, 'empty urls relayAvailable');
});

Deno.test('rejects invalid or STUN-only static TURN URLs and falls back to STUN', async () => {
  const invalidUrls = await resolveTurnCredentials({
    provider: 'static',
    staticUrls: 'https://evil.example.com,javascript:alert(1)',
    staticUsername: 'u',
    staticCredential: 'p',
  });
  assertEquals(invalidUrls.provider, 'stun_fallback', 'invalid urls provider');
  assertEquals(invalidUrls.relayAvailable, false, 'invalid urls relayAvailable');
  assertEquals(invalidUrls.warning !== null, true, 'invalid urls warning');

  const stunOnly = await resolveTurnCredentials({
    provider: 'static',
    staticUrls: 'stun:stun.example.com:3478',
    staticUsername: 'u',
    staticCredential: 'p',
  });
  assertEquals(stunOnly.provider, 'stun_fallback', 'stun-only provider');
  assertEquals(stunOnly.relayAvailable, false, 'stun-only relayAvailable');
});

