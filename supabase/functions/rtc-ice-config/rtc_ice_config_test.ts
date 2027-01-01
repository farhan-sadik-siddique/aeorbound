import { DEFAULT_TURN_TTL_SECONDS, hasTurnRelay } from '../_shared/turnCredentials.ts';
import { buildRtcIceConfig } from './iceConfig.ts';

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

Deno.test('returns default public Google STUN servers when TURN secrets are absent', () => {
  const cfg = buildRtcIceConfig({});
  assertEquals(cfg.provider, 'stun', 'provider');
  assertEquals(cfg.relayAvailable, false, 'relayAvailable');
  assertEquals(cfg.ttlSeconds, DEFAULT_TURN_TTL_SECONDS, 'ttlSeconds');
  assertEquals(cfg.iceServers.length, 1, 'single STUN entry');
  assertEquals(
    JSON.stringify(cfg.iceServers[0].urls),
    JSON.stringify(['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']),
    'default Google STUN URLs'
  );
  assertEquals(hasTurnRelay(cfg.iceServers), false, 'no relay when unconfigured');
  assertEquals(cfg.warning !== null && cfg.warning.length > 0, true, 'warning present');
});

Deno.test('appends sanitized TURN servers when TURN_URLS, TURN_USERNAME, and TURN_CREDENTIAL are set', () => {
  const cfg = buildRtcIceConfig({
    turnUrls: ' turn:relay.example.com:3478?transport=udp , , turns:relay.example.com:5349?transport=tcp ',
    turnUsername: ' alice ',
    turnCredential: ' secret-pass ',
  });
  assertEquals(cfg.provider, 'stun_turn', 'provider');
  assertEquals(cfg.relayAvailable, true, 'relayAvailable');
  assertEquals(cfg.warning, null, 'no warning');
  assertEquals(cfg.iceServers.length, 2, 'STUN + TURN entries');
  assertEquals(hasTurnRelay([cfg.iceServers[0]]), false, 'STUN first');
  assertEquals(hasTurnRelay([cfg.iceServers[1]]), true, 'TURN second');
  assertEquals(cfg.iceServers[1].username, 'alice', 'trimmed username');
  assertEquals(cfg.iceServers[1].credential, 'secret-pass', 'trimmed credential');
});

Deno.test('falls back to STUN only when TURN secrets are incomplete or invalid', () => {
  const incomplete = buildRtcIceConfig({
    turnUrls: 'turn:relay.example.com:3478',
    turnUsername: 'alice',
  });
  assertEquals(incomplete.provider, 'stun', 'incomplete falls back');
  assertEquals(incomplete.relayAvailable, false, 'incomplete relayAvailable');
  assertEquals(JSON.stringify(incomplete).includes('alice'), false, 'never leaks partial username');

  const invalid = buildRtcIceConfig({
    turnUrls: 'https://bad.example.com,javascript:alert(1)',
    turnUsername: 'alice',
    turnCredential: 'secret',
  });
  assertEquals(invalid.provider, 'stun', 'invalid URL falls back');
  assertEquals(invalid.relayAvailable, false, 'invalid relayAvailable');
  assertEquals(JSON.stringify(invalid).includes('secret'), false, 'never leaks credential on error');

  const stunOnly = buildRtcIceConfig({
    turnUrls: 'stun:stun.example.com:3478',
    turnUsername: 'alice',
    turnCredential: 'secret',
  });
  assertEquals(stunOnly.provider, 'stun', 'stun-only URL falls back');
  assertEquals(stunOnly.relayAvailable, false, 'stun-only relayAvailable');
});
