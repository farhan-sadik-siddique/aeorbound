import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  activeKeySession,
  decryptChatMessage,
  fetchPartnerPublicKey,
  type ChatAttachmentMeta,
  type ChatMessageKind,
  type LetterKeyEnvelope,
} from '../../lib/crypto';
import {
  getChatMessagesForCouple,
  purgeExpiredChatMedia,
  purgeExpiredChatMessages,
  putChatMessages,
  type CachedCiphertextMessage,
} from '../../lib/offline';
import type { ChatAttachmentRow, MessageReactionRow } from '../../types';
import {
  CHAT_PURGE_INTERVAL_MS,
  filterUnexpiredCachedRows,
  filterUnexpiredMessages,
  groupReactionsByMessage,
  toCachedCiphertextMessage,
  type ChatReactionEmoji,
  type DecryptedChatMessage,
} from './chatTypes';
import {
  fetchActiveAttachments,
  fetchActiveMessages,
  fetchActiveReactions,
  markMessagesRead,
  sendEncryptedMediaMessage,
  sendEncryptedTextMessage,
  toggleMessageReaction,
} from './chatRepo';
import { useChatChannel, type ChatBroadcastEvent } from './useChatChannel';

interface UseDisappearingChatOptions {
  coupleId: string;
  userId: string;
  partnerId: string;
}

async function decryptRows(
  rows: ReadonlyArray<CachedCiphertextMessage>,
  userId: string,
  partnerId: string,
  attachmentsByMessage: ReadonlyMap<string, ChatAttachmentRow>
): Promise<DecryptedChatMessage[]> {
  const keys = activeKeySession.getKeys();
  if (!keys) return [];

  const liveRows = filterUnexpiredCachedRows(rows, Date.now());
  const results: DecryptedChatMessage[] = [];

  for (const row of liveRows) {
    const isSender = row.sender_id === userId;
    const role: 'sender' | 'recipient' = isSender ? 'sender' : 'recipient';
    const senderId = isSender ? userId : partnerId;
    const recipientId = isSender ? partnerId : userId;

    let text: string | null = null;
    let attachmentMeta: ChatAttachmentMeta | null = null;
    let decryptFailed = false;

    try {
      const pt = await decryptChatMessage(
        {
          ciphertext: row.ciphertext,
          iv: row.iv,
          key_version: row.key_version,
          sender_envelope: row.sender_envelope as LetterKeyEnvelope,
          recipient_envelope: row.recipient_envelope as LetterKeyEnvelope,
        },
        keys.identityPrivateKey,
        role,
        {
          messageId: row.id,
          coupleId: row.couple_id,
          senderId,
          recipientId,
          kind: row.kind as ChatMessageKind,
        }
      );
      text = pt.text;
      attachmentMeta = pt.attachment ?? null;
    } catch {
      decryptFailed = true;
    }

    results.push({
      id: row.id,
      coupleId: row.couple_id,
      senderId: row.sender_id,
      kind: row.kind,
      text,
      attachmentMeta,
      attachmentRow: attachmentsByMessage.get(row.id) ?? null,
      decryptFailed,
      replyTo: row.reply_to,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      expiresAtMs: row.expires_at_ms,
      readAt: row.read_at,
    });
  }

  return results;
}

export function useDisappearingChat({ coupleId, userId, partnerId }: UseDisappearingChatOptions) {
  const [messages, setMessages] = useState<DecryptedChatMessage[]>([]);
  const [reactions, setReactions] = useState<MessageReactionRow[]>([]);
  const [partnerPublicJwk, setPartnerPublicJwk] = useState<JsonWebKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const keysUnlocked = activeKeySession.isUnlocked();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Layer 3 purge: wipe expired rows and encrypted media from React state, memory, and IndexedDB.
  const purgeExpired = useCallback(async () => {
    const cutoff = Date.now();
    if (mountedRef.current) {
      setNowMs(cutoff);
      setMessages((prev) => {
        const next = filterUnexpiredMessages(prev, cutoff);
        return next.length === prev.length ? prev : next;
      });
    }
    try {
      await Promise.allSettled([
        purgeExpiredChatMessages(cutoff),
        purgeExpiredChatMedia(cutoff),
      ]);
    } catch {
      // Never throw during background expiry purge.
    }
  }, []);

  const refresh = useCallback(async () => {
    await purgeExpired();
    if (!activeKeySession.isUnlocked()) {
      if (mountedRef.current) {
        setMessages([]);
        setReactions([]);
        setLoading(false);
      }
      return;
    }

    try {
      const [partnerKeyInfo, serverMessages, serverReactions, serverAttachments] = await Promise.all([
        fetchPartnerPublicKey().catch(() => null),
        fetchActiveMessages(coupleId),
        fetchActiveReactions(coupleId),
        fetchActiveAttachments(coupleId).catch(() => [] as ChatAttachmentRow[]),
      ]);

      const attachmentsByMessage = new Map<string, ChatAttachmentRow>();
      for (const att of serverAttachments) {
        attachmentsByMessage.set(att.message_id, att);
      }

      const cachedRows = filterUnexpiredCachedRows(
        serverMessages.map(toCachedCiphertextMessage),
        Date.now()
      );
      await putChatMessages(cachedRows, Date.now()).catch(() => undefined);

      const decrypted = await decryptRows(cachedRows, userId, partnerId, attachmentsByMessage);

      // Mark partner's unread unexpired messages as read on open/refresh.
      const unreadIds = decrypted
        .filter((m) => m.senderId !== userId && m.readAt === null)
        .map((m) => m.id);

      if (mountedRef.current) {
        setPartnerPublicJwk(partnerKeyInfo?.public_key ?? null);
        setMessages(decrypted);
        setReactions(serverReactions);
        setError(null);
      }

      if (unreadIds.length > 0) {
        await markMessagesRead(unreadIds).catch(() => undefined);
        const refreshed = await fetchActiveMessages(coupleId).catch(() => null);
        if (refreshed && mountedRef.current) {
          const updatedRows = filterUnexpiredCachedRows(
            refreshed.map(toCachedCiphertextMessage),
            Date.now()
          );
          await putChatMessages(updatedRows, Date.now()).catch(() => undefined);
          setMessages(await decryptRows(updatedRows, userId, partnerId, attachmentsByMessage));
        }
        notifyEventRef.current('read_receipt');
      }
    } catch (err) {
      // Fallback to unexpired ciphertext cache in IndexedDB when offline.
      try {
        const offlineRows = await getChatMessagesForCouple(coupleId, Date.now());
        if (mountedRef.current) {
          setMessages(await decryptRows(offlineRows, userId, partnerId, new Map()));
        }
      } catch {
        // Ignore IDB fallback errors.
      }
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Could not refresh chat.');
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [coupleId, partnerId, purgeExpired, userId]);

  const handleBroadcastSignal = useCallback(
    (_event: ChatBroadcastEvent) => {
      void refresh();
    },
    [refresh]
  );

  const { partnerOnline, partnerTyping, notifyEvent, setTyping } = useChatChannel({
    coupleId,
    userId,
    onSignal: handleBroadcastSignal,
  });

  const notifyEventRef = useRef(notifyEvent);
  useEffect(() => {
    notifyEventRef.current = notifyEvent;
  }, [notifyEvent]);

  // Initial load + active purge interval + visibility/focus/online restore purge.
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void purgeExpired();
    }, CHAT_PURGE_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    const handleRestore = () => {
      void refresh();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleRestore);
    window.addEventListener('online', handleRestore);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleRestore);
      window.removeEventListener('online', handleRestore);
    };
  }, [purgeExpired, refresh]);

  const sendText = useCallback(
    async (rawText: string, replyTo: string | null): Promise<boolean> => {
      const trimmed = rawText.trim();
      if (!trimmed) return false;
      const keys = activeKeySession.getKeys();
      if (!keys || !partnerPublicJwk) {
        setError('Encryption keys must be unlocked for both partners.');
        return false;
      }

      setSending(true);
      setError(null);
      try {
        await sendEncryptedTextMessage({
          coupleId,
          senderId: userId,
          recipientId: partnerId,
          text: trimmed,
          replyTo,
          keys,
          recipientPublicJwk: partnerPublicJwk,
        });
        setTyping(false);
        notifyEvent('message_created');
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send message.');
        return false;
      } finally {
        if (mountedRef.current) setSending(false);
      }
    },
    [coupleId, notifyEvent, partnerId, partnerPublicJwk, refresh, setTyping, userId]
  );

  const sendMedia = useCallback(
    async (
      file: File,
      caption: string,
      replyTo: string | null,
      durationSec?: number | null
    ): Promise<boolean> => {
      const keys = activeKeySession.getKeys();
      if (!keys || !partnerPublicJwk) {
        setError('Encryption keys must be unlocked for both partners.');
        return false;
      }

      setUploadingMedia(true);
      setSending(true);
      setError(null);
      try {
        await sendEncryptedMediaMessage({
          coupleId,
          senderId: userId,
          recipientId: partnerId,
          file,
          caption,
          durationSec: durationSec ?? null,
          replyTo,
          keys,
          recipientPublicJwk: partnerPublicJwk,
        });
        setTyping(false);
        notifyEvent('message_created');
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send encrypted media.');
        return false;
      } finally {
        if (mountedRef.current) {
          setUploadingMedia(false);
          setSending(false);
        }
      }
    },
    [coupleId, notifyEvent, partnerId, partnerPublicJwk, refresh, setTyping, userId]
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: ChatReactionEmoji, currentlyReacted: boolean) => {
      setError(null);
      try {
        await toggleMessageReaction({
          coupleId,
          userId,
          messageId,
          emoji,
          currentlyReacted,
        });
        notifyEvent('reaction_changed');
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update reaction.');
      }
    },
    [coupleId, notifyEvent, refresh, userId]
  );

  const liveMessages = useMemo(
    () => filterUnexpiredMessages(messages, nowMs),
    [messages, nowMs]
  );

  const reactionsByMessage = useMemo(() => {
    const liveIds = new Set(liveMessages.map((m) => m.id));
    return groupReactionsByMessage(reactions, userId, liveIds);
  }, [liveMessages, reactions, userId]);

  return {
    messages: liveMessages,
    reactionsByMessage,
    keysUnlocked,
    hasPartnerKey: partnerPublicJwk !== null,
    partnerOnline,
    partnerTyping,
    loading,
    sending,
    uploadingMedia,
    error,
    setError,
    nowMs,
    refresh,
    sendText,
    sendMedia,
    toggleReaction,
    setTyping,
  };
}
