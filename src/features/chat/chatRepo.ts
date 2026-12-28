import { supabase } from '../../lib/supabase';
import {
  decryptAttachmentBytes,
  encryptAttachmentBytes,
  encryptChatMessage,
  type ChatAttachmentMeta,
  type UnlockedKeyMaterial,
} from '../../lib/crypto';
import { getCachedMedia, putCachedMedia } from '../../lib/offline';
import { triggerChatMessagePush } from '../../lib/push/pushClient';
import type { ChatAttachmentRow, ChatMessageRow, MessageReactionRow } from '../../types';
import type { Json } from '../../types/database';
import type { ChatReactionEmoji } from './chatTypes';
import {
  CHAT_MEDIA_BUCKET,
  CHAT_MEDIA_MAX_PLAINTEXT_BYTES,
  buildAttachmentStoragePath,
  classifyMessageKindFromMime,
  compressPhotoIfEligible,
  computeSignedUrlExpiresInSeconds,
  validateEncryptedSize,
  validateMediaFileSize,
} from './mediaUtils';

export async function fetchActiveMessages(coupleId: string): Promise<ChatMessageRow[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as ChatMessageRow[];
}

export async function fetchActiveAttachments(coupleId: string): Promise<ChatAttachmentRow[]> {
  const { data, error } = await supabase
    .from('attachments')
    .select('*')
    .eq('couple_id', coupleId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as ChatAttachmentRow[];
}

export async function fetchActiveReactions(coupleId: string): Promise<MessageReactionRow[]> {
  const { data, error } = await supabase
    .from('message_reactions')
    .select('*')
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: true })
    .limit(500);

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as MessageReactionRow[];
}

export async function sendEncryptedTextMessage(params: {
  coupleId: string;
  senderId: string;
  recipientId: string;
  text: string;
  replyTo: string | null;
  keys: UnlockedKeyMaterial;
  recipientPublicJwk: JsonWebKey;
}): Promise<ChatMessageRow> {
  const messageId = crypto.randomUUID();
  const encrypted = await encryptChatMessage(
    { text: params.text },
    {
      messageId,
      coupleId: params.coupleId,
      senderId: params.senderId,
      recipientId: params.recipientId,
      kind: 'text',
      senderPublicJwk: params.keys.identityPublicJwk,
      recipientPublicJwk: params.recipientPublicJwk,
    }
  );

  // created_at, expires_at, and read_at are unconditionally overwritten server-side by trigger.
  const { data, error } = await supabase
    .from('messages')
    .insert({
      id: messageId,
      couple_id: params.coupleId,
      sender_id: params.senderId,
      kind: 'text',
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      key_version: encrypted.key_version,
      sender_envelope: encrypted.sender_envelope as unknown as NonNullable<Json>,
      recipient_envelope: encrypted.recipient_envelope as unknown as NonNullable<Json>,
      reply_to: params.replyTo,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Could not store encrypted message.');
  }

  void triggerChatMessagePush(data.id);
  return data as ChatMessageRow;
}

/**
 * Validates size (<= 20 MB before encryption), optionally compresses photos
 * via Canvas to WebP/JPEG, encrypts raw bytes with AES-256-GCM + fresh per-file
 * key & IV (never base64), uploads raw binary Blob to private chat-media bucket,
 * stores encrypted metadata inside the message E2EE payload, and registers the
 * opaque attachments row.
 */
export async function sendEncryptedMediaMessage(params: {
  coupleId: string;
  senderId: string;
  recipientId: string;
  file: File;
  caption: string;
  durationSec?: number | null;
  replyTo: string | null;
  keys: UnlockedKeyMaterial;
  recipientPublicJwk: JsonWebKey;
}): Promise<{ message: ChatMessageRow; attachment: ChatAttachmentRow }> {
  // Check raw file size BEFORE compression/encryption so huge files fail fast.
  const initialCheck = validateMediaFileSize(params.file.size);
  if (!initialCheck.ok) {
    throw new Error(
      initialCheck.reason === 'too_large'
        ? `File exceeds the ${CHAT_MEDIA_MAX_PLAINTEXT_BYTES / (1024 * 1024)} MB limit.`
        : 'Selected file is empty.'
    );
  }

  const preparedFile = await compressPhotoIfEligible(params.file);
  const preparedCheck = validateMediaFileSize(preparedFile.size);
  if (!preparedCheck.ok) {
    throw new Error(
      preparedCheck.reason === 'too_large'
        ? `File exceeds the ${CHAT_MEDIA_MAX_PLAINTEXT_BYTES / (1024 * 1024)} MB limit.`
        : 'Selected file is empty.'
    );
  }

  const messageId = crypto.randomUUID();
  const attachmentId = crypto.randomUUID();
  const storagePath = buildAttachmentStoragePath(params.coupleId, messageId, attachmentId);
  const kind = classifyMessageKindFromMime(preparedFile.type || params.file.type);

  const plaintextBuffer = await preparedFile.arrayBuffer();
  const plaintextBytes = new Uint8Array(plaintextBuffer);

  const encryptedMedia = await encryptAttachmentBytes(plaintextBytes, {
    attachmentId,
    messageId,
    coupleId: params.coupleId,
  });

  if (!validateEncryptedSize(encryptedMedia.ciphertextBytes.byteLength)) {
    throw new Error('Encrypted file exceeds the bucket size limit.');
  }

  // Upload raw encrypted binary bytes directly (never base64).
  const encryptedBlob = new Blob([encryptedMedia.ciphertextBytes], {
    type: 'application/octet-stream',
  });
  const { error: uploadError } = await supabase.storage
    .from(CHAT_MEDIA_BUCKET)
    .upload(storagePath, encryptedBlob, {
      contentType: 'application/octet-stream',
      upsert: false,
    });
  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const attachmentMeta: ChatAttachmentMeta = {
    attachmentId,
    fileKey: encryptedMedia.fileKey,
    filename: preparedFile.name || 'file',
    mimeType: preparedFile.type || 'application/octet-stream',
    sizeBytes: plaintextBytes.byteLength,
    encryptedSizeBytes: encryptedMedia.ciphertextBytes.byteLength,
    durationSec: params.durationSec ?? null,
  };

  const encryptedMessage = await encryptChatMessage(
    { text: params.caption.trim(), attachment: attachmentMeta },
    {
      messageId,
      coupleId: params.coupleId,
      senderId: params.senderId,
      recipientId: params.recipientId,
      kind,
      senderPublicJwk: params.keys.identityPublicJwk,
      recipientPublicJwk: params.recipientPublicJwk,
    }
  );

  const { data: msgData, error: msgError } = await supabase
    .from('messages')
    .insert({
      id: messageId,
      couple_id: params.coupleId,
      sender_id: params.senderId,
      kind,
      ciphertext: encryptedMessage.ciphertext,
      iv: encryptedMessage.iv,
      key_version: encryptedMessage.key_version,
      sender_envelope: encryptedMessage.sender_envelope as unknown as NonNullable<Json>,
      recipient_envelope: encryptedMessage.recipient_envelope as unknown as NonNullable<Json>,
      reply_to: params.replyTo,
    })
    .select('*')
    .single();

  if (msgError || !msgData) {
    throw new Error(msgError?.message ?? 'Could not store encrypted media message.');
  }

  const { data: attData, error: attError } = await supabase
    .from('attachments')
    .insert({
      id: attachmentId,
      message_id: messageId,
      couple_id: params.coupleId,
      storage_path: storagePath,
      iv: encryptedMedia.iv,
      size_bytes: encryptedMedia.ciphertextBytes.byteLength,
    })
    .select('*')
    .single();

  if (attError || !attData) {
    throw new Error(attError?.message ?? 'Could not register encrypted attachment.');
  }

  const attachmentRow = attData as ChatAttachmentRow;
  const expiresAtMs = Date.parse(attachmentRow.expires_at);
  await putCachedMedia(
    {
      id: attachmentRow.id,
      message_id: attachmentRow.message_id,
      couple_id: attachmentRow.couple_id,
      storage_path: attachmentRow.storage_path,
      iv: attachmentRow.iv,
      size_bytes: attachmentRow.size_bytes,
      ciphertext_bytes: encryptedMedia.ciphertextBytes.slice().buffer,
      expires_at: attachmentRow.expires_at,
      expires_at_ms: expiresAtMs,
    },
    Date.now()
  ).catch(() => undefined);

  void triggerChatMessagePush(msgData.id);
  return { message: msgData as ChatMessageRow, attachment: attachmentRow };
}

/**
 * Loads encrypted media bytes from IndexedDB cache when unexpired, otherwise
 * requests a short-lived signed URL bounded strictly by the message's remaining
 * expires_at lifetime, downloads raw bytes, caches ciphertext-only in IndexedDB,
 * and decrypts into a fresh Blob in memory.
 */
export async function loadAndDecryptAttachment(params: {
  attachment: ChatAttachmentRow;
  meta: ChatAttachmentMeta;
  nowMs?: number;
}): Promise<Blob | null> {
  const nowMs = params.nowMs ?? Date.now();
  const expiresAtMs = Date.parse(params.attachment.expires_at);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    return null;
  }

  let ciphertextBuffer: ArrayBuffer | null = null;
  const cached = await getCachedMedia(params.attachment.id, nowMs).catch(() => undefined);
  if (cached) {
    ciphertextBuffer = cached.ciphertext_bytes;
  } else {
    const expiresInSec = computeSignedUrlExpiresInSeconds(expiresAtMs, nowMs);
    if (expiresInSec <= 0) return null;

    const { data: signed, error: signError } = await supabase.storage
      .from(CHAT_MEDIA_BUCKET)
      .createSignedUrl(params.attachment.storage_path, expiresInSec);
    if (signError || !signed?.signedUrl) {
      throw new Error(signError?.message ?? 'Could not create signed media URL.');
    }

    const res = await fetch(signed.signedUrl, { cache: 'no-store' });
    if (res.status === 404 || res.status === 400 || res.status === 403) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Media download failed (${res.status}).`);
    }
    ciphertextBuffer = await res.arrayBuffer();

    await putCachedMedia(
      {
        id: params.attachment.id,
        message_id: params.attachment.message_id,
        couple_id: params.attachment.couple_id,
        storage_path: params.attachment.storage_path,
        iv: params.attachment.iv,
        size_bytes: ciphertextBuffer.byteLength,
        ciphertext_bytes: ciphertextBuffer,
        expires_at: params.attachment.expires_at,
        expires_at_ms: expiresAtMs,
      },
      Date.now()
    ).catch(() => undefined);
  }

  const plaintextBytes = await decryptAttachmentBytes(new Uint8Array(ciphertextBuffer), {
    fileKey: params.meta.fileKey,
    iv: params.attachment.iv,
    attachmentId: params.attachment.id,
    messageId: params.attachment.message_id,
    coupleId: params.attachment.couple_id,
  });

  return new Blob([plaintextBytes], {
    type: params.meta.mimeType || 'application/octet-stream',
  });
}

export async function markMessagesRead(
  messageIds: ReadonlyArray<string>,
  nowIso = new Date().toISOString()
): Promise<void> {
  if (messageIds.length === 0) return;
  // Server trigger replaces read_at with server now() and preserves first read_at.
  const { error } = await supabase
    .from('messages')
    .update({ read_at: nowIso })
    .in('id', [...messageIds])
    .is('read_at', null);

  if (error) {
    throw new Error(error.message);
  }
}

export async function toggleMessageReaction(params: {
  coupleId: string;
  userId: string;
  messageId: string;
  emoji: ChatReactionEmoji;
  currentlyReacted: boolean;
}): Promise<void> {
  if (params.currentlyReacted) {
    const { error } = await supabase
      .from('message_reactions')
      .delete()
      .eq('message_id', params.messageId)
      .eq('user_id', params.userId)
      .eq('emoji', params.emoji);
    if (error) throw new Error(error.message);
    return;
  }

  const { error } = await supabase.from('message_reactions').insert({
    couple_id: params.coupleId,
    user_id: params.userId,
    message_id: params.messageId,
    emoji: params.emoji,
  });
  if (error) throw new Error(error.message);
}
