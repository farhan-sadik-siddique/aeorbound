import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  subscribePrivateChannel,
  type PrivateChannelController,
} from '../../lib/realtimeAuth';
import { supabase } from '../../lib/supabase';

export type GameBroadcastEvent = 'session_updated';

interface UseGamesChannelOptions {
  coupleId: string;
  onSignal: (sessionId?: string) => void;
}

/**
 * Private couple-scoped Broadcast channel for lightweight turn pings.
 * Sends sessionId only (zero hidden coordinates, zero DB publication).
 * Awaits Realtime JWT auth before subscribing and retries on transient errors.
 */
export function useGamesChannel({ coupleId, onSignal }: UseGamesChannelOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const controllerRef = useRef<PrivateChannelController | null>(null);
  const onSignalRef = useRef(onSignal);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    onSignalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    if (!coupleId) {
      setConnected(false);
      return;
    }

    const controller = subscribePrivateChannel({
      createChannel: () => {
        const channel = supabase.channel(`games-${coupleId}`, {
          config: {
            private: true,
            broadcast: { self: false },
          },
        });
        channel.on('broadcast', { event: 'session_updated' }, (msg) => {
          const sid =
            msg?.payload && typeof msg.payload.sessionId === 'string'
              ? msg.payload.sessionId
              : undefined;
          onSignalRef.current(sid);
        });
        return channel;
      },
      onChannelChange: (channel) => {
        channelRef.current = channel;
      },
      onSubscribedChange: (subscribed) => {
        setConnected(subscribed);
      },
    });
    controllerRef.current = controller;

    return () => {
      controllerRef.current = null;
      channelRef.current = null;
      setConnected(false);
      controller.dispose();
    };
  }, [coupleId]);

  const notifySessionUpdated = useCallback((sessionId?: string) => {
    const channel = channelRef.current;
    if (!channel || !controllerRef.current?.isSubscribed()) return;
    void channel.send({
      type: 'broadcast',
      event: 'session_updated',
      payload: {
        sessionId: sessionId ?? null,
        at: Date.now(),
      },
    });
  }, []);

  return { connected, notifySessionUpdated };
}
