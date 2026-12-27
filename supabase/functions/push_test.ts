import {
  DEFAULT_PRIVATE_PUSH_BODY,
  DEFAULT_PUSH_TITLE,
  buildPushPayload,
  constantTimeEquals,
  dispatchToSubscriptions,
  isAllowedPushEndpoint,
  isPushPrefEnabled,
  isValidPushKind,
} from './_shared/payload.ts';

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

Deno.test('default lock-screen payload hides names and content', () => {
  const kinds = [
    'signal',
    'letter_unlock',
    'daily_answer',
    'repair_revisit',
    'message',
    'call',
  ] as const;
  for (const kind of kinds) {
    assertEquals(isValidPushKind(kind), true, 'kind should be valid');
    const payload = buildPushPayload(kind, false);
    assertEquals(payload.title, DEFAULT_PUSH_TITLE, 'title must stay Aeorbound');
    assertEquals(payload.body, DEFAULT_PRIVATE_PUSH_BODY, 'default body must stay generic');
  }
});

Deno.test('showDetails payload uses generic kind labels only', () => {
  const signalPayload = buildPushPayload('signal', true);
  assertEquals(signalPayload.title, 'Aeorbound', 'title stays Aeorbound');
  assertEquals(signalPayload.body, 'You received a signal.', 'signal label is generic');

  const repairPayload = buildPushPayload('repair_revisit', true);
  assertEquals(repairPayload.body, 'A revisit day is here.', 'repair label is generic');

  const messagePayload = buildPushPayload('message', true);
  assertEquals(messagePayload.body, 'New message', 'message label is strictly generic');

  const callPayload = buildPushPayload('call', true);
  assertEquals(callPayload.body, 'Incoming call', 'call label is strictly generic');
});

Deno.test('isPushPrefEnabled defaults message and call to true', () => {
  assertEquals(isPushPrefEnabled('message', null), true, 'message default true');
  assertEquals(isPushPrefEnabled('call', null), true, 'call default true');
  assertEquals(isPushPrefEnabled('message', { message_enabled: false }), false, 'message opt-out');
  assertEquals(isPushPrefEnabled('call', { call_enabled: false }), false, 'call opt-out');
});

Deno.test('endpoint validator enforces https scheme', () => {
  assertEquals(isAllowedPushEndpoint('https://push.example.invalid/send'), true, 'https allowed');
  assertEquals(isAllowedPushEndpoint('http://push.example.invalid/send'), false, 'http blocked');
});

Deno.test('dispatchToSubscriptions sends private payload and prunes 404/410', async () => {
  const capturedPayloads: string[] = [];
  const outcomes = await dispatchToSubscriptions(
    [
      { id: 's1', endpoint: 'https://push.example.invalid/1', p256dh: 'k1', auth: 'a1' },
      { id: 's2', endpoint: 'https://push.example.invalid/2', p256dh: 'k2', auth: 'a2' },
      { id: 's3', endpoint: 'https://push.example.invalid/3', p256dh: 'k3', auth: 'a3' },
      { id: 's4', endpoint: 'https://push.example.invalid/4', p256dh: 'k4', auth: 'a4' },
    ],
    'letter_unlock',
    false,
    async (sub, payloadJson) => {
      capturedPayloads.push(payloadJson);
      if (sub.id === 's1') return { statusCode: 201 };
      if (sub.id === 's2') return { statusCode: 404 };
      if (sub.id === 's3') return { statusCode: 410 };
      return { statusCode: 503 };
    }
  );

  assertEquals(outcomes[0].status, 'sent', '201 maps to sent');
  assertEquals(outcomes[1].status, 'pruned', '404 maps to pruned');
  assertEquals(outcomes[2].status, 'pruned', '410 maps to pruned');
  assertEquals(outcomes[3].status, 'failed', '503 maps to failed');
  assertEquals(
    capturedPayloads[0],
    JSON.stringify({ title: 'Aeorbound', body: 'You have something new', tag: 'letter_unlock' }),
    'payload must match private default'
  );
});

Deno.test('constantTimeEquals matches identical strings and rejects mismatches or length differences', async () => {
  assertEquals(await constantTimeEquals('Bearer secret-token', 'Bearer secret-token'), true, 'equal strings match');
  assertEquals(await constantTimeEquals('Bearer secret-token', 'Bearer secret-tokeN'), false, 'single-char mismatch rejected');
  assertEquals(await constantTimeEquals('Bearer short', 'Bearer much-longer-token'), false, 'different lengths rejected');
  assertEquals(await constantTimeEquals('', 'Bearer secret-token'), false, 'empty string rejected');
});
