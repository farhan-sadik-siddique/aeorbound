import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  subscribePrivateChannel,
  type PrivateChannelController,
} from '../../lib/realtimeAuth';
import { supabase } from '../../lib/supabase';
import {
  isValidWatchPayload,
  type WatchEventName,
  type WatchMode,
  type WatchPartnerStatus,
  type WatchSyncPayload,
} from './watchTypes';

interface UseWatchChannelOptions {
  coupleId: string;
  userId: string;
  enabled: boolean;
  onRemoteEvent: (event: WatchEventName, payload: WatchSyncPayload) => void;
}

export interface WatchPresenceMeta {
  userId: string;
  mode: WatchMode;
  fileName: string | null;
  fileSize: number | null;
  ready: boolean;
}

const WATCH_EVENTS: ReadonlyArray<WatchEventName> = [
  'watch_load',
  'watch_play',
  'watch_pause',
  'watch_seek',
  'watch_rate',
  'watch_state_request',
  'watch_state_snapshot',
];

/**
 * Private couple-scoped Realtime Broadcast + Presence hook on `watch-<couple_id>`.
 * Completely inert when `enabled === false` (for example in #demo mode).
 * Awaits Realtime JWT auth before subscribing and retries on transient errors.
 */
export function useWatchChannel({
  coupleId,
  userId,
  enabled,
  onRemoteEvent,
}: UseWatchChannelOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const controllerRef = useRef<PrivateChannelController | null>(null);
  const onEventRef = useRef(onRemoteEvent);
  const [connected, setConnected] = useState(false);
  const [partnerStatus, setPartnerStatus] = useState<WatchPartnerStatus>({
    present: false,
    mode: null,
    fileName: null,
    fileSize: null,
    ready: false,
  });

  useEffect(() => {
    onEventRef.current = onRemoteEvent;
  }, [onRemoteEvent]);

  const sendWatchEvent = useCallback(
    (event: WatchEventName, payload: WatchSyncPayload) => {
      const channel = channelRef.current;
      if (!channel || !controllerRef.current?.isSubscribed()) return;
      void channel.send({
        type: 'broadcast',
        event,
        payload,
      });
    },
    []
  );

  const trackPresence = useCallback((meta: Omit<WatchPresenceMeta, 'userId'>) => {
    const channel = channelRef.current;
    if (!channel || !controllerRef.current?.isSubscribed()) return;
    void channel.track({
      userId,
      ...meta,
    });
  }, [userId]);

  useEffect(() => {
    if (!enabled || !coupleId || !userId) {
      setConnected(false);
      return;
    }

    const controller = subscribePrivateChannel({
      createChannel: () => {
        const channel = supabase.channel(`watch-${coupleId}`, {
          config: {
            private: true,
            broadcast: { self: false },
            presence: { key: userId },
          },
        });

        for (const evt of WATCH_EVENTS) {
          channel.on('broadcast', { event: evt }, ({ payload }) => {
            if (!isValidWatchPayload(payload)) return;
            if (payload.senderId === userId) return;
            onEventRef.current(evt, payload);
          });
        }

        channel.on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<WatchPresenceMeta>();
          let found: WatchPresenceMeta | null = null;
          for (const [key, entries] of Object.entries(state)) {
            if (key === userId) continue;
            const latest = entries[entries.length - 1];
            if (latest && latest.userId !== userId) {
              found = latest;
              break;
            }
          }
          if (found) {
            setPartnerStatus({
              present: true,
              mode: found.mode ?? null,
              fileName: found.fileName ?? null,
              fileSize: typeof found.fileSize === 'number' ? found.fileSize : null,
              ready: Boolean(found.ready),
            });
          } else {
            setPartnerStatus({
              present: false,
              mode: null,
              fileName: null,
              fileSize: null,
              ready: false,
            });
          }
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
  }, [coupleId, enabled, userId]);

  return { connected, partnerStatus, sendWatchEvent, trackPresence };
}
