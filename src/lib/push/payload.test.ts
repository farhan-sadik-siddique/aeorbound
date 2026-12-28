import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRIVATE_PUSH_BODY,
  DEFAULT_PUSH_TITLE,
  assertNoPrivateContentInPayload,
  buildPushPayload,
  isAllowedPushEndpoint,
  shouldPrunePushStatus,
  type PushNotificationKind,
} from './payload';
import { urlBase64ToUint8Array } from './pushClient';

const ALL_KINDS: ReadonlyArray<PushNotificationKind> = [
  'signal',
  'letter_unlock',
  'daily_answer',
  'repair_revisit',
  'message',
  'call',
];

describe('Web Push payload privacy and client helpers', () => {
  it('defaults to generic lock-screen title and body with zero private content', () => {
    for (const kind of ALL_KINDS) {
      const payload = buildPushPayload(kind, false);
      expect(payload.title).toBe(DEFAULT_PUSH_TITLE);
      expect(payload.body).toBe(DEFAULT_PRIVATE_PUSH_BODY);
      expect(payload.tag).toBe(kind);
      expect(() =>
        assertNoPrivateContentInPayload(payload, ['Mina', 'secret letter', 'strained talk', 'photo.webp'])
      ).not.toThrow();
    }
  });

  it('uses generic kind labels only even when showDetails is enabled', () => {
    for (const kind of ALL_KINDS) {
      const payload = buildPushPayload(kind, true);
      expect(payload.title).toBe('Aeorbound');
      expect(payload.body.length).toBeGreaterThan(5);
      expect(() =>
        assertNoPrivateContentInPayload(payload, ['Mina', 'Tariq', 'private note', 'repair note', 'secret.png'])
      ).not.toThrow();
    }
    expect(buildPushPayload('message', true).body).toBe('New message');
    expect(buildPushPayload('call', true).body).toBe('Incoming call');
  });

  it('validates HTTPS push endpoints and prunes only 404 or 410 responses', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('http://insecure.example/push')).toBe(false);
    expect(isAllowedPushEndpoint('javascript:alert(1)')).toBe(false);
    expect(shouldPrunePushStatus(404)).toBe(true);
    expect(shouldPrunePushStatus(410)).toBe(true);
    expect(shouldPrunePushStatus(500)).toBe(false);
    expect(shouldPrunePushStatus(201)).toBe(false);
  });

  it('decodes base64url VAPID public keys into bytes', () => {
    const bytes = urlBase64ToUint8Array('AQID');
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
  });
});
