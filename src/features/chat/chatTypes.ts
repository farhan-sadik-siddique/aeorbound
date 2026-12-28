import type { ChatAttachmentMeta } from '../../lib/crypto';
import type { CachedCiphertextMessage } from '../../lib/offline';
import type { ChatAttachmentRow, ChatMessageRow, MessageReactionRow } from '../../types';

export const CHAT_REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '🙏', '👍'] as const;
export type ChatReactionEmoji = (typeof CHAT_REACTION_EMOJIS)[number];

export const CHAT_PURGE_INTERVAL_MS = 15_000;
export const CHAT_TYPING_TIMEOUT_MS = 4_000;
export const CHAT_MAX_TEXT_LENGTH = 2_000;

export interface DecryptedChatMessage {
  id: string;
  coupleId: string;
  senderId: string;
  kind: string;
  text: string | null;
  attachmentMeta?: ChatAttachmentMeta | null;
  attachmentRow?: ChatAttachmentRow | null;
  decryptFailed: boolean;
  replyTo: string | null;
  createdAt: string;
  expiresAt: string;
  expiresAtMs: number;
  readAt: string | null;
}

export interface GroupedReaction {
  emoji: ChatReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export function isExpired(expiresAtMs: number, nowMs = Date.now()): boolean {
  return !Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs;
}

/**
 * Layer 3 memory filter: drops any message whose expires_at <= nowMs.
 */
export function filterUnexpiredMessages<T extends { expiresAtMs: number }>(
  messages: ReadonlyArray<T>,
  nowMs = Date.now()
): T[] {
  return messages.filter((m) => !isExpired(m.expiresAtMs, nowMs));
}

export function filterUnexpiredCachedRows(
  rows: ReadonlyArray<CachedCiphertextMessage>,
  nowMs = Date.now()
): CachedCiphertextMessage[] {
  return rows.filter((r) => !isExpired(r.expires_at_ms, nowMs));
}

export function toCachedCiphertextMessage(row: ChatMessageRow): CachedCiphertextMessage {
  return {
    id: row.id,
    couple_id: row.couple_id,
    sender_id: row.sender_id,
    kind: row.kind,
    ciphertext: row.ciphertext,
    iv: row.iv,
    key_version: row.key_version,
    sender_envelope: row.sender_envelope,
    recipient_envelope: row.recipient_envelope,
    reply_to: row.reply_to,
    created_at: row.created_at,
    expires_at: row.expires_at,
    expires_at_ms: Date.parse(row.expires_at),
    read_at: row.read_at,
  };
}

export function groupReactionsByMessage(
  reactions: ReadonlyArray<MessageReactionRow>,
  myUserId: string,
  liveMessageIds: ReadonlySet<string>
): Map<string, GroupedReaction[]> {
  const byMsg = new Map<string, Map<ChatReactionEmoji, { count: number; reactedByMe: boolean }>>();

  for (const row of reactions) {
    if (!liveMessageIds.has(row.message_id)) continue;
    if (!(CHAT_REACTION_EMOJIS as ReadonlyArray<string>).includes(row.emoji)) continue;
    const emoji = row.emoji as ChatReactionEmoji;
    let emojiMap = byMsg.get(row.message_id);
    if (!emojiMap) {
      emojiMap = new Map();
      byMsg.set(row.message_id, emojiMap);
    }
    const existing = emojiMap.get(emoji) ?? { count: 0, reactedByMe: false };
    existing.count += 1;
    if (row.user_id === myUserId) existing.reactedByMe = true;
    emojiMap.set(emoji, existing);
  }

  const out = new Map<string, GroupedReaction[]>();
  for (const [msgId, emojiMap] of byMsg.entries()) {
    const items: GroupedReaction[] = [];
    for (const emoji of CHAT_REACTION_EMOJIS) {
      const entry = emojiMap.get(emoji);
      if (entry) {
        items.push({ emoji, count: entry.count, reactedByMe: entry.reactedByMe });
      }
    }
    out.set(msgId, items);
  }
  return out;
}

export function formatRemainingParts(
  expiresAtMs: number,
  nowMs = Date.now()
): { mode: 'soon' | 'min' | 'hr_min'; hours: number; minutes: number } {
  const diffMs = Math.max(0, expiresAtMs - nowMs);
  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes <= 1) {
    return { mode: 'soon', hours: 0, minutes: 0 };
  }
  if (totalMinutes < 60) {
    return { mode: 'min', hours: 0, minutes: totalMinutes };
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return { mode: 'hr_min', hours, minutes };
}
