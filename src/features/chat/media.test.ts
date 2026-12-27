import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  decryptAttachmentBytes,
  decryptChatMessage,
  encryptAttachmentBytes,
  encryptChatMessage,
  generateKeyBundle,
  importUnlockedKeyMaterial,
} from '../../lib/crypto';
import {
  assertCiphertextOnlyValue,
  clearOfflineDb,
  getCachedMedia,
  purgeExpiredChatMedia,
  putCachedMedia,
  type CachedCiphertextMedia,
} from '../../lib/offline';
import { shouldAllowServiceWorkerCache } from '../../lib/pwa/cachePolicy';
import {
  DEFAULT_CHAT_TTL_MS,
  deleteAttachmentsByMessage,
  parsePostgresIntervalMs,
  runChatCleanup,
  selectOrphanPaths,
  type ExpiredMessageRef,
} from '../../../supabase/functions/_shared/chatCleanup';
import {
  DEFAULT_PRIVATE_PUSH_BODY,
  buildPushPayload,
  isPushPrefEnabled,
  isValidPushKind,
} from '../../../supabase/functions/_shared/payload';
import {
  CHAT_MEDIA_BUCKET_LIMIT_BYTES,
  CHAT_MEDIA_MAX_PLAINTEXT_BYTES,
  buildAttachmentStoragePath,
  classifyMessageKindFromMime,
  computeSignedUrlExpiresInSeconds,
  fileExtensionForAudioMime,
  pickSupportedAudioRecorderMime,
  validateEncryptedSize,
  validateMediaFileSize,
} from './mediaUtils';

describe('Stage 3 encrypted media, caching, cleanup, and push helpers', () => {
  beforeEach(async () => {
    await clearOfflineDb();
  });

  it('enforces exact 20 MB client limit and 20 MB + 1 KB bucket limit', () => {
    expect(CHAT_MEDIA_MAX_PLAINTEXT_BYTES).toBe(20 * 1024 * 1024);
    expect(CHAT_MEDIA_BUCKET_LIMIT_BYTES).toBe(20972544);

    expect(validateMediaFileSize(0)).toEqual({ ok: false, reason: 'empty' });
    expect(validateMediaFileSize(1)).toEqual({ ok: true, reason: null });
    expect(validateMediaFileSize(CHAT_MEDIA_MAX_PLAINTEXT_BYTES)).toEqual({
      ok: true,
      reason: null,
    });
    expect(validateMediaFileSize(CHAT_MEDIA_MAX_PLAINTEXT_BYTES + 1)).toEqual({
      ok: false,
      reason: 'too_large',
    });

    // Plaintext at 20 MB + 16-byte AES-GCM tag fits comfortably within 20 MB + 1 KB.
    expect(validateEncryptedSize(CHAT_MEDIA_MAX_PLAINTEXT_BYTES + 16)).toBe(true);
    expect(validateEncryptedSize(CHAT_MEDIA_BUCKET_LIMIT_BYTES)).toBe(true);
    expect(validateEncryptedSize(CHAT_MEDIA_BUCKET_LIMIT_BYTES + 1)).toBe(false);
  });

  it('encrypts raw attachment bytes with fresh key/IV, binds AAD, and wraps metadata inside E2EE message', async () => {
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

    const coupleId = '11111111-1111-1111-1111-111111111111';
    const messageId = '22222222-2222-2222-2222-222222222222';
    const attachmentId = '33333333-3333-3333-3333-333333333333';

    const original = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]);
    const enc = await encryptAttachmentBytes(original, { attachmentId, messageId, coupleId });

    // Raw encrypted output adds strictly the 16-byte AES-GCM auth tag (never base64 expanded).
    expect(enc.ciphertextBytes).toBeInstanceOf(Uint8Array);
    expect(enc.ciphertextBytes.byteLength).toBe(original.byteLength + 16);

    // Fresh IV and fresh key on second encryption of identical bytes.
    const enc2 = await encryptAttachmentBytes(original, { attachmentId, messageId, coupleId });
    expect(enc2.iv).not.toBe(enc.iv);
    expect(enc2.fileKey).not.toBe(enc.fileKey);

    // Wrap metadata (filename, mimeType, size, key) inside parent message E2EE payload.
    const msgPayload = await encryptChatMessage(
      {
        text: 'Sunset photo',
        attachment: {
          attachmentId,
          fileKey: enc.fileKey,
          filename: 'secret-sunset.webp',
          mimeType: 'image/webp',
          sizeBytes: original.byteLength,
          encryptedSizeBytes: enc.ciphertextBytes.byteLength,
          durationSec: null,
        },
      },
      {
        messageId,
        coupleId,
        senderId: 'u1',
        recipientId: 'u2',
        kind: 'image',
        senderPublicJwk: senderKeys.identityPublicJwk,
        recipientPublicJwk: recipientKeys.identityPublicJwk,
      }
    );
    expect(msgPayload.ciphertext).not.toContain('secret-sunset');
    expect(msgPayload.ciphertext).not.toContain('webp');

    const recipientMsg = await decryptChatMessage(
      msgPayload,
      recipientKeys.identityPrivateKey,
      'recipient',
      { messageId, coupleId, senderId: 'u1', recipientId: 'u2', kind: 'image' }
    );
    expect(recipientMsg.attachment?.filename).toBe('secret-sunset.webp');

    const decryptedBytes = await decryptAttachmentBytes(enc.ciphertextBytes, {
      fileKey: recipientMsg.attachment!.fileKey,
      iv: enc.iv,
      attachmentId,
      messageId,
      coupleId,
    });
    expect(Array.from(decryptedBytes)).toEqual(Array.from(original));

    // Outsider cannot decrypt parent message to recover file key.
    await expect(
      decryptChatMessage(msgPayload, outsiderKeys.identityPrivateKey, 'recipient', {
        messageId,
        coupleId,
        senderId: 'u1',
        recipientId: 'u2',
        kind: 'image',
      })
    ).rejects.toThrow();

    // Tampered byte fails GCM verification.
    const tampered = enc.ciphertextBytes.slice();
    tampered[0] ^= 0xff;
    await expect(
      decryptAttachmentBytes(tampered, {
        fileKey: enc.fileKey,
        iv: enc.iv,
        attachmentId,
        messageId,
        coupleId,
      })
    ).rejects.toThrow();

    // Swapping AAD fails GCM verification.
    await expect(
      decryptAttachmentBytes(enc.ciphertextBytes, {
        fileKey: enc.fileKey,
        iv: enc.iv,
        attachmentId: '44444444-4444-4444-4444-444444444444',
        messageId,
        coupleId,
      })
    ).rejects.toThrow();
  });

  it('guards IndexedDB chat_media with ciphertext-only check, caches until expiry, and purges cleanly', async () => {
    const now = 1_700_000_000_000;
    const rawCt = new Uint8Array([10, 20, 30, 40]).buffer;

    // Plaintext fields and missing binary buffer must be rejected.
    expect(() =>
      assertCiphertextOnlyValue('attachments', {
        id: 'a1',
        iv: 'AAAA',
        ciphertext_bytes: rawCt,
        filename: 'leaked.jpg',
      })
    ).toThrow(/plaintext/i);
    expect(() =>
      assertCiphertextOnlyValue('attachments', {
        id: 'a1',
        iv: 'AAAA',
        ciphertext_bytes: 'base64-not-allowed',
      })
    ).toThrow(/ciphertext_bytes/i);

    const live: CachedCiphertextMedia = {
      id: 'att-live',
      message_id: 'm1',
      couple_id: 'c1',
      storage_path: 'c1/m1/att-live',
      iv: 'AAAAAAAAAAAAAAAA',
      size_bytes: 4,
      ciphertext_bytes: rawCt,
      expires_at: new Date(now + 60_000).toISOString(),
      expires_at_ms: now + 60_000,
    };
    const expiringSoon: CachedCiphertextMedia = {
      ...live,
      id: 'att-soon',
      storage_path: 'c1/m1/att-soon',
      expires_at: new Date(now + 5_000).toISOString(),
      expires_at_ms: now + 5_000,
    };

    await putCachedMedia(live, now);
    await putCachedMedia(expiringSoon, now);

    expect((await getCachedMedia('att-live', now))?.id).toBe('att-live');
    expect((await getCachedMedia('att-soon', now))?.id).toBe('att-soon');

    const purged = await purgeExpiredChatMedia(now + 10_000);
    expect(purged).toBe(1);
    expect(await getCachedMedia('att-soon', now + 10_000)).toBeUndefined();
    expect((await getCachedMedia('att-live', now + 10_000))?.id).toBe('att-live');

    // Sign-out clearOfflineDb clears encrypted media cache too.
    await clearOfflineDb();
    expect(await getCachedMedia('att-live', now + 10_000)).toBeUndefined();
  });

  it('bounds signed URLs to remaining message lifetime, picks iOS audio fallback, and blocks SW storage caching', () => {
    const now = 1_700_000_000_000;
    expect(computeSignedUrlExpiresInSeconds(now - 1000, now)).toBe(0);
    expect(computeSignedUrlExpiresInSeconds(now, now)).toBe(0);
    expect(computeSignedUrlExpiresInSeconds(now + 45_500, now)).toBe(45);
    expect(computeSignedUrlExpiresInSeconds(now + 10_800_000, now)).toBe(3600);

    expect(
      pickSupportedAudioRecorderMime((m) => m === 'audio/webm;codecs=opus')
    ).toBe('audio/webm;codecs=opus');
    expect(
      pickSupportedAudioRecorderMime((m) => m === 'audio/mp4')
    ).toBe('audio/mp4');
    expect(fileExtensionForAudioMime('audio/mp4')).toBe('m4a');
    expect(fileExtensionForAudioMime('audio/webm;codecs=opus')).toBe('webm');

    expect(classifyMessageKindFromMime('image/webp')).toBe('image');
    expect(classifyMessageKindFromMime('video/mp4')).toBe('video');
    expect(classifyMessageKindFromMime('audio/webm')).toBe('audio');
    expect(classifyMessageKindFromMime('application/pdf')).toBe('file');

    expect(buildAttachmentStoragePath('AAA', 'BBB', 'CCC')).toBe('aaa/bbb/ccc');

    // Service worker must never cache chat-media storage URLs.
    expect(
      shouldAllowServiceWorkerCache(
        'https://example.supabase.co/storage/v1/object/sign/chat-media/c/m/a?token=xyz',
        false
      )
    ).toBe(false);
    expect(
      shouldAllowServiceWorkerCache('https://app.invalid/storage/v1/object/chat-media/c/m/a', true)
    ).toBe(false);
    expect(
      shouldAllowServiceWorkerCache('https://app.invalid/functions/v1/chat-push', true)
    ).toBe(false);
  });

  it('orchestrates Storage-first cleanup with retry-on-failure and TTL-based orphan sweep', async () => {
    expect(parsePostgresIntervalMs('03:00:00')).toBe(3 * 3_600_000);
    expect(parsePostgresIntervalMs('00:02:00')).toBe(2 * 60_000);
    expect(parsePostgresIntervalMs('2 minutes')).toBe(2 * 60_000);
    expect(parsePostgresIntervalMs('invalid')).toBe(DEFAULT_CHAT_TTL_MS);

    const nowIso = '2026-12-27T12:00:00.000Z';
    const nowMs = Date.parse(nowIso);
    const twoMin = 120_000;
    const callOrder: string[] = [];

    const expired: ExpiredMessageRef[] = [
      { id: 'm-text', couple_id: 'c1', kind: 'text' },
      { id: 'm-ok', couple_id: 'c1', kind: 'image' },
      { id: 'm-fail', couple_id: 'c1', kind: 'video' },
    ];
    const objects = [
      { path: 'c1/orphan-old/a1', createdAtMs: nowMs - twoMin - 5_000 },
      { path: 'c1/tracked-old/a2', createdAtMs: nowMs - twoMin - 5_000 },
      { path: 'c1/orphan-fresh/a3', createdAtMs: nowMs - 10_000 },
    ];
    expect(selectOrphanPaths(objects, new Set(['c1/tracked-old/a2']), nowMs, twoMin)).toEqual([
      'c1/orphan-old/a1',
    ]);

    const res = await runChatCleanup(
      {
        getChatTtlMs: async () => twoMin,
        listExpiredMessages: async () => {
          callOrder.push('list');
          return expired;
        },
        deleteAttachmentsForMessages: async () => {
          callOrder.push('storage');
          return deleteAttachmentsByMessage(
            [
              { message_id: 'm-ok', storage_path: 'c1/m-ok/a-ok' },
              { message_id: 'm-fail', storage_path: 'c1/m-fail/a-fail' },
            ],
            async (paths) =>
              paths[0] === 'c1/m-fail/a-fail'
                ? { deleted: [], failed: [...paths] }
                : { deleted: [...paths], failed: [] }
          );
        },
        deleteMessagesByIds: async (ids) => {
          callOrder.push(`db:${ids.join(',')}`);
          return ids.length;
        },
        listStorageObjects: async () => objects,
        findExistingAttachmentPaths: async () => new Set(['c1/tracked-old/a2']),
        removeStoragePaths: async (paths) => {
          callOrder.push(`orphans:${paths.join(',')}`);
          return { deleted: [...paths], failed: [] };
        },
      },
      nowIso
    );

    expect(callOrder).toEqual([
      'list',
      'storage',
      'db:m-text,m-ok',
      'orphans:c1/orphan-old/a1',
    ]);
    expect(res.messagesDeleted).toBe(2);
    expect(res.messagesDeferredForRetry).toBe(1);
    expect(res.orphansDeleted).toBe(1);
    expect(res.attachmentsDeleted).toBe(1);
  });

  it('builds strictly generic edge push payloads for message and call kinds', () => {
    expect(isValidPushKind('message')).toBe(true);
    expect(isValidPushKind('call')).toBe(true);
    expect(buildPushPayload('message', false).body).toBe(DEFAULT_PRIVATE_PUSH_BODY);
    expect(buildPushPayload('message', true).body).toBe('New message');
    expect(buildPushPayload('call', false).body).toBe(DEFAULT_PRIVATE_PUSH_BODY);
    expect(buildPushPayload('call', true).body).toBe('Incoming call');
    expect(isPushPrefEnabled('message', null)).toBe(true);
    expect(isPushPrefEnabled('call', null)).toBe(true);
    expect(isPushPrefEnabled('message', { message_enabled: false })).toBe(false);
  });
});
