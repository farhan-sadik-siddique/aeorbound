import { useCallback, useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

export type GameBroadcastEvent = 'session_updated';

interface UseGamesChannelOptions {
  coupleId: string;
  onSignal: (sessionId?: string) => void;
}

/**
 * Private couple-scoped Broadcast channel for lightweight turn pings.
 * Sends sessionId only (zero hidden coordinates, zero DB publication).
 */
export function useGamesChannel({ coupleId, onSignal }: UseGamesChannelOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const onSignalRef = useRef(onSignal);

  useEffect(() => {
    onSignalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    if (!coupleId) return;

    const channel = supabase.channel(`games-${coupleId}`, {
      config: {
        private: true,
        broadcast: { self: false },
      },
    });

    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'session_updated' }, (msg) => {
        const sid =
          msg?.payload && typeof msg.payload.sessionId === 'string'
            ? msg.payload.sessionId
            : undefined;
        onSignalRef.current(sid);
      })
      .subscribe();

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [coupleId]);

  const notifySessionUpdated = useCallback((sessionId?: string) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event: 'session_updated',
      payload: {
        sessionId: sessionId ?? null,
        at: Date.now(),
      },
    });
  }, []);

  return { notifySessionUpdated };
}
