import { supabase } from '../../lib/supabase';
import { encryptChatMessage, type UnlockedKeyMaterial } from '../../lib/crypto';
import type { ChatMessageRow, MessageReactionRow } from '../../types';
import type { Json } from '../../types/database';
import type { ChatReactionEmoji } from './chatTypes';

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
  return data as ChatMessageRow;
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
