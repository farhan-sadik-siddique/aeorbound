import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { CHAT_TYPING_TIMEOUT_MS } from './chatTypes';

export type ChatBroadcastEvent = 'message_created' | 'reaction_changed' | 'read_receipt';

interface UseChatChannelOptions {
  coupleId: string;
  userId: string;
  onSignal: (event: ChatBroadcastEvent) => void;
}

/**
 * Ephemeral couple-scoped Realtime channel using Broadcast pings (zero plaintext,
 * zero DB publication) and Presence for typing indicators. Mirrors the lifecycle
 * cleanup pattern of useRealtimeSignals.ts.
 */
export function useChatChannel({ coupleId, userId, onSignal }: UseChatChannelOptions) {
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSignalRef = useRef(onSignal);

  useEffect(() => {
    onSignalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    if (!coupleId || !userId) return;

    const channel = supabase.channel(`chat-${coupleId}`, {
      config: {
        presence: { key: userId },
        broadcast: { self: false },
      },
    });

    channelRef.current = channel;

    const handlePing = (event: ChatBroadcastEvent) => () => {
      onSignalRef.current(event);
    };

    channel
      .on('broadcast', { event: 'message_created' }, handlePing('message_created'))
      .on('broadcast', { event: 'reaction_changed' }, handlePing('reaction_changed'))
      .on('broadcast', { event: 'read_receipt' }, handlePing('read_receipt'))
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ typing?: boolean }>();
        const otherEntries = Object.entries(state).filter(
          ([key, entries]) => key !== userId && entries.length > 0
        );
        const someoneElseOnline = otherEntries.length > 0;
        const someoneElseTyping = otherEntries.some(([, entries]) =>
          entries.some((entry) => Boolean(entry?.typing))
        );
        setPartnerOnline(someoneElseOnline);
        setPartnerTyping(someoneElseTyping);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({ typing: false });
        }
      });

    return () => {
      if (typingTimerRef.current !== null) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      channelRef.current = null;
      setPartnerOnline(false);
      setPartnerTyping(false);
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId]);

  const notifyEvent = useCallback((event: ChatBroadcastEvent) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event,
      payload: { at: Date.now() },
    });
  }, []);

  const setTyping = useCallback((isTyping: boolean) => {
    const channel = channelRef.current;
    if (!channel) return;
    if (typingTimerRef.current !== null) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    void channel.track({ typing: isTyping });
    if (isTyping) {
      typingTimerRef.current = setTimeout(() => {
        typingTimerRef.current = null;
        void channelRef.current?.track({ typing: false });
      }, CHAT_TYPING_TIMEOUT_MS);
    }
  }, []);

  return {
    partnerOnline,
    partnerTyping,
    notifyEvent,
    setTyping,
  };
}
