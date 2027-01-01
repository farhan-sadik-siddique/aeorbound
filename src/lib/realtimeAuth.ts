import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type RealtimeStatus = 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR';

export interface RealtimeAuthClient {
  auth: {
    getSession: () => Promise<{
      data: { session: { access_token?: string | null } | null };
    }>;
  };
  realtime: {
    setAuth: (token?: string | null) => Promise<unknown> | unknown;
  };
}

export const REALTIME_RETRY_DELAYS_MS: ReadonlyArray<number> = [1500, 3000, 6000, 12000];

/**
 * Ensures the Supabase Realtime WebSocket client holds the active user JWT
 * before joining any `private: true` channel. Falls back to `setAuth()` with
 * no argument if session access_token is unavailable.
 */
export async function ensureRealtimeAuth(
  client: RealtimeAuthClient = supabase
): Promise<boolean> {
  try {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      await client.realtime.setAuth(token);
      return true;
    }
    await client.realtime.setAuth();
    return false;
  } catch {
    return false;
  }
}

/**
 * Pushes a freshly issued or refreshed JWT into Supabase Realtime so
 * long-lived private WebSocket subscriptions stay authorized past expiry.
 */
export function syncRealtimeAuthToken(
  accessToken: string | null | undefined,
  client: Pick<RealtimeAuthClient, 'realtime'> = supabase
): void {
  if (!accessToken) return;
  try {
    void client.realtime.setAuth(accessToken);
  } catch {
    // Non-fatal: individual channels re-run ensureRealtimeAuth() before subscribing.
  }
}

export interface PrivateChannelSubscriptionOptions {
  /** Creates and registers event listeners on a fresh private channel. */
  createChannel: () => RealtimeChannel;
  /** Called whenever subscription readiness changes. */
  onSubscribedChange?: (subscribed: boolean, status: RealtimeStatus | 'IDLE') => void;
  /** Optional hook to expose the active channel ref for sending broadcasts. */
  onChannelChange?: (channel: RealtimeChannel | null) => void;
  /** Injectable auth refresher (defaults to ensureRealtimeAuth). */
  ensureAuth?: () => Promise<boolean>;
  /** Injectable channel cleanup (defaults to supabase.removeChannel). */
  removeChannel?: (channel: RealtimeChannel) => Promise<unknown> | unknown;
  /** Backoff delays for CHANNEL_ERROR / TIMED_OUT retries. */
  retryDelaysMs?: ReadonlyArray<number>;
  /** Injectable timer functions for deterministic unit tests. */
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface PrivateChannelController {
  isSubscribed: () => boolean;
  waitUntilSubscribed: (timeoutMs?: number) => Promise<boolean>;
  dispose: () => void;
}

/**
 * Manages a single `private: true` Supabase Realtime channel lifecycle:
 * 1. Awaits `ensureRealtimeAuth()` BEFORE creating or subscribing the channel.
 * 2. Guards against unmount mid-await with a `cancelled` flag.
 * 3. Tracks `SUBSCRIBED` readiness so callers avoid REST-fallback sends.
 * 4. On `CHANNEL_ERROR` or `TIMED_OUT`, cleans up and retries with bounded
 *    exponential backoff (`1.5s, 3s, 6s, 12s`).
 */
export function subscribePrivateChannel(
  options: PrivateChannelSubscriptionOptions
): PrivateChannelController {
  const ensureAuth = options.ensureAuth ?? (() => ensureRealtimeAuth());
  const removeChannel = options.removeChannel ?? ((ch) => supabase.removeChannel(ch));
  const retryDelaysMs = options.retryDelaysMs ?? REALTIME_RETRY_DELAYS_MS;
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));

  let cancelled = false;
  let subscribed = false;
  let attempt = 0;
  let activeChannel: RealtimeChannel | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const waiters = new Set<(ready: boolean) => void>();

  const resolveWaiters = (ready: boolean) => {
    for (const resolve of waiters) resolve(ready);
    waiters.clear();
  };

  const cleanupChannel = () => {
    if (activeChannel) {
      const ch = activeChannel;
      activeChannel = null;
      options.onChannelChange?.(null);
      void removeChannel(ch);
    }
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimer(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleRetry = () => {
    if (cancelled || retryTimer !== null) return;
    if (attempt >= retryDelaysMs.length) {
      resolveWaiters(false);
      return;
    }
    const delay = retryDelaysMs[attempt];
    attempt += 1;
    retryTimer = setTimer(() => {
      retryTimer = null;
      if (!cancelled) {
        void connect();
      }
    }, delay);
  };

  const connect = async () => {
    if (cancelled) return;
    await ensureAuth();
    if (cancelled) return;

    cleanupChannel();
    const channel = options.createChannel();
    activeChannel = channel;
    options.onChannelChange?.(channel);

    channel.subscribe((status) => {
      if (cancelled || activeChannel !== channel) return;
      const typedStatus = status as RealtimeStatus;

      if (typedStatus === 'SUBSCRIBED') {
        subscribed = true;
        attempt = 0;
        clearRetryTimer();
        options.onSubscribedChange?.(true, 'SUBSCRIBED');
        resolveWaiters(true);
        return;
      }

      if (typedStatus === 'CHANNEL_ERROR' || typedStatus === 'TIMED_OUT') {
        subscribed = false;
        options.onSubscribedChange?.(false, typedStatus);
        cleanupChannel();
        scheduleRetry();
        return;
      }

      if (typedStatus === 'CLOSED') {
        subscribed = false;
        options.onSubscribedChange?.(false, 'CLOSED');
      }
    });
  };

  void connect();

  return {
    isSubscribed: () => subscribed,
    waitUntilSubscribed: (timeoutMs = 3500) => {
      if (subscribed) return Promise.resolve(true);
      if (cancelled) return Promise.resolve(false);
      return new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (ready: boolean) => {
          if (settled) return;
          settled = true;
          clearTimer(timeoutId);
          waiters.delete(done);
          resolve(ready);
        };
        const timeoutId = setTimer(() => done(false), timeoutMs);
        waiters.add(done);
      });
    },
    dispose: () => {
      if (cancelled) return;
      cancelled = true;
      subscribed = false;
      clearRetryTimer();
      resolveWaiters(false);
      cleanupChannel();
      options.onSubscribedChange?.(false, 'IDLE');
    },
  };
}
