import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  decryptChatMessage,
  encryptChatMessage,
  generateKeyBundle,
  importUnlockedKeyMaterial,
} from '../../lib/crypto';
import {
  assertCiphertextOnlyValue,
  clearOfflineDb,
  getChatMessagesForCouple,
  purgeExpiredChatMessages,
  putChatMessages,
  type CachedCiphertextMessage,
} from '../../lib/offline';
import { shouldAllowServiceWorkerCache } from '../../lib/pwa/cachePolicy';
import {
  filterUnexpiredMessages,
  formatRemainingParts,
  groupReactionsByMessage,
} from './chatTypes';

function flipFirstByteBase64(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  bytes[0] ^= 0xff;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

describe('Stage 2 E2EE disappearing chat', () => {
  beforeEach(async () => {
    await clearOfflineDb();
  });

  it('encrypts with dual-copy ECDH so both sender and recipient decrypt, and binds AAD metadata', async () => {
    const [senderBundle, recipientBundle, outsiderBundle] = await Promise.all([
      generateKeyBundle(),
      generateKeyBundle(),
      generateKeyBundle(),
    ]);
    const [senderKeys, recipientKeys, outsiderKeys] = await Promise.all([
      importUnlockedKeyMaterial(senderBundle),
      importUnlockedKeyMaterial(recipientBundle),
      importUnlockedKeyMaterial(outsiderBundle),
    ]);

    const meta = {
      messageId: 'msg-1',
      coupleId: 'couple-a',
      senderId: 'user-a1',
      recipientId: 'user-a2',
      kind: 'text' as const,
    };

    const encrypted = await encryptChatMessage(
      { text: 'Meet me at the rooftop at 8.' },
      {
        ...meta,
        senderPublicJwk: senderKeys.identityPublicJwk,
        recipientPublicJwk: recipientKeys.identityPublicJwk,
      }
    );

    // Ensure ciphertext does not contain plaintext.
    expect(encrypted.ciphertext).not.toContain('rooftop');

    const bySender = await decryptChatMessage(
      encrypted,
      senderKeys.identityPrivateKey,
      'sender',
      meta
    );
    const byRecipient = await decryptChatMessage(
      encrypted,
      recipientKeys.identityPrivateKey,
      'recipient',
      meta
    );
    expect(bySender.text).toBe('Meet me at the rooftop at 8.');
    expect(byRecipient.text).toBe('Meet me at the rooftop at 8.');

    // Outsider cannot decrypt either envelope.
    await expect(
      decryptChatMessage(encrypted, outsiderKeys.identityPrivateKey, 'recipient', meta)
    ).rejects.toThrow();

    // Tampered ciphertext fails authenticated decryption.
    await expect(
      decryptChatMessage(
        { ...encrypted, ciphertext: flipFirstByteBase64(encrypted.ciphertext) },
        recipientKeys.identityPrivateKey,
        'recipient',
        meta
      )
    ).rejects.toThrow();

    // Swapping AAD metadata (messageId, coupleId, or kind) fails decryption.
    await expect(
      decryptChatMessage(encrypted, recipientKeys.identityPrivateKey, 'recipient', {
        ...meta,
        messageId: 'msg-2',
      })
    ).rejects.toThrow();
    await expect(
      decryptChatMessage(encrypted, recipientKeys.identityPrivateKey, 'recipient', {
        ...meta,
        coupleId: 'couple-b',
      })
    ).rejects.toThrow();
    await expect(
      decryptChatMessage(encrypted, recipientKeys.identityPrivateKey, 'recipient', {
        ...meta,
        kind: 'image',
      })
    ).rejects.toThrow();

    // Fresh IV for identical plaintext.
    const encrypted2 = await encryptChatMessage(
      { text: 'Meet me at the rooftop at 8.' },
      {
        ...meta,
        senderPublicJwk: senderKeys.identityPublicJwk,
        recipientPublicJwk: recipientKeys.identityPublicJwk,
      }
    );
    expect(encrypted2.iv).not.toBe(encrypted.iv);
    expect(encrypted2.ciphertext).not.toBe(encrypted.ciphertext);
  });

  it('enforces ciphertext-only invariant and Layer 3 expiry purge in IndexedDB v2', async () => {
    const now = 1_700_000_000_000;

    // Plaintext fields must be rejected.
    expect(() =>
      assertCiphertextOnlyValue('messages', {
        id: 'm1',
        ciphertext: 'ct',
        iv: 'iv',
        text: 'leaked plaintext',
      })
    ).toThrow(/plaintext/i);
    expect(() =>
      assertCiphertextOnlyValue('messages', {
        id: 'm1',
        ciphertext: '',
        iv: 'iv',
      })
    ).toThrow(/ciphertext/i);

    const liveMsg: CachedCiphertextMessage = {
      id: 'm-live',
      couple_id: 'couple-a',
      sender_id: 'u1',
      kind: 'text',
      ciphertext: 'opaque-live',
      iv: 'AAAAAAAAAAAAAAAA',
      key_version: 1,
      sender_envelope: {},
      recipient_envelope: {},
      reply_to: null,
      created_at: new Date(now - 10_000).toISOString(),
      expires_at: new Date(now + 60_000).toISOString(),
      expires_at_ms: now + 60_000,
      read_at: null,
    };

    const expiredMsg: CachedCiphertextMessage = {
      ...liveMsg,
      id: 'm-expired',
      ciphertext: 'opaque-expired',
      created_at: new Date(now - 20_000).toISOString(),
      expires_at: new Date(now + 5_000).toISOString(),
      expires_at_ms: now + 5_000,
    };

    await putChatMessages([liveMsg, expiredMsg], now);
    expect((await getChatMessagesForCouple('couple-a', now)).map((m) => m.id)).toEqual([
      'm-expired',
      'm-live',
    ]);

    // Advance time past expiredMsg TTL -> purge deletes only expired row.
    const removed = await purgeExpiredChatMessages(now + 10_000);
    expect(removed).toBe(1);
    expect((await getChatMessagesForCouple('couple-a', now + 10_000)).map((m) => m.id)).toEqual([
      'm-live',
    ]);

    // Sign-out clearOfflineDb wipes remaining live messages too.
    await clearOfflineDb();
    expect(await getChatMessagesForCouple('couple-a', now + 10_000)).toEqual([]);
  });

  it('filters expired messages from memory, groups valid reactions, formats countdown, and blocks SW caching', () => {
    const now = 1_700_000_000_000;
    const live = filterUnexpiredMessages(
      [
        { id: '1', expiresAtMs: now - 1 },
        { id: '2', expiresAtMs: now },
        { id: '3', expiresAtMs: now + 5_000 },
        { id: '4', expiresAtMs: Number.NaN },
      ],
      now
    );
    expect(live.map((m) => m.id)).toEqual(['3']);

    const grouped = groupReactionsByMessage(
      [
        { id: 'r1', message_id: '3', couple_id: 'c', user_id: 'me', emoji: '❤️', created_at: '' },
        { id: 'r2', message_id: '3', couple_id: 'c', user_id: 'p', emoji: '❤️', created_at: '' },
        { id: 'r3', message_id: '3', couple_id: 'c', user_id: 'p', emoji: 'invalid', created_at: '' },
        { id: 'r4', message_id: '1', couple_id: 'c', user_id: 'me', emoji: '👍', created_at: '' },
      ],
      'me',
      new Set(['3'])
    );
    expect(grouped.get('3')).toEqual([{ emoji: '❤️', count: 2, reactedByMe: true }]);
    expect(grouped.has('1')).toBe(false);

    expect(formatRemainingParts(now + 30_000, now).mode).toBe('soon');
    expect(formatRemainingParts(now + 12 * 60_000, now)).toEqual({
      mode: 'min',
      hours: 0,
      minutes: 12,
    });
    expect(formatRemainingParts(now + 135 * 60_000, now)).toEqual({
      mode: 'hr_min',
      hours: 2,
      minutes: 15,
    });

    // Service worker must never cache chat endpoints.
    expect(shouldAllowServiceWorkerCache('https://app.invalid/rest/v1/messages', true)).toBe(false);
    expect(
      shouldAllowServiceWorkerCache('https://app.invalid/rest/v1/message_reactions', true)
    ).toBe(false);
    expect(shouldAllowServiceWorkerCache('https://app.invalid/realtime/v1/websocket', true)).toBe(
      false
    );
    expect(
      shouldAllowServiceWorkerCache('https://app.invalid/functions/v1/chat-cleanup', true)
    ).toBe(false);
  });
});
