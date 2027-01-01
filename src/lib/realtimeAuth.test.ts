import type { RealtimeChannel } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  REALTIME_RETRY_DELAYS_MS,
  ensureRealtimeAuth,
  subscribePrivateChannel,
  syncRealtimeAuthToken,
} from './realtimeAuth';

function makeFakeChannel() {
  let statusCb: ((status: string, err?: Error) => void) | null = null;
  const channel = {
    subscribe: vi.fn((cb: (status: string, err?: Error) => void) => {
      statusCb = cb;
      return channel;
    }),
  } as unknown as RealtimeChannel;
  return {
    channel,
    emitStatus: (status: string, err?: Error) => statusCb?.(status, err),
  };
}

describe('realtimeAuth helper and private channel lifecycle', () => {
  it('sets Realtime JWT from active session and falls back cleanly when missing', async () => {
    const setAuth = vi.fn(async () => {});
    const ok = await ensureRealtimeAuth({
      auth: { getSession: async () => ({ data: { session: { access_token: 'jwt-123' } } }) },
      realtime: { setAuth },
    });
    expect(ok).toBe(true);
    expect(setAuth).toHaveBeenCalledWith('jwt-123');

    const setAuthFallback = vi.fn(async () => {});
    const missing = await ensureRealtimeAuth({
      auth: { getSession: async () => ({ data: { session: null } }) },
      realtime: { setAuth: setAuthFallback },
    });
    expect(missing).toBe(false);
    expect(setAuthFallback).toHaveBeenCalledWith();
  });

  it('syncRealtimeAuthToken forwards valid tokens and ignores empty values', () => {
    const setAuth = vi.fn();
    syncRealtimeAuthToken('refreshed-jwt', { realtime: { setAuth } });
    syncRealtimeAuthToken(null, { realtime: { setAuth } });
    syncRealtimeAuthToken('', { realtime: { setAuth } });
    expect(setAuth).toHaveBeenCalledTimes(1);
    expect(setAuth).toHaveBeenCalledWith('refreshed-jwt');
  });

  it('awaits ensureRealtimeAuth strictly before creating or subscribing a channel', async () => {
    const events: string[] = [];
    let resolveAuth!: (ok: boolean) => void;
    const authPromise = new Promise<boolean>((r) => {
      resolveAuth = r;
    });
    const fake = makeFakeChannel();

    const controller = subscribePrivateChannel({
      ensureAuth: () => {
        events.push('auth-start');
        return authPromise.then((ok) => {
          events.push('auth-done');
          return ok;
        });
      },
      createChannel: () => {
        events.push('create');
        return fake.channel;
      },
      removeChannel: vi.fn(),
    });

    expect(events).toEqual(['auth-start']);
    expect(fake.channel.subscribe).not.toHaveBeenCalled();

    resolveAuth(true);
    await vi.waitFor(() => {
      expect(events).toEqual(['auth-start', 'auth-done', 'create']);
    });
    expect(fake.channel.subscribe).toHaveBeenCalledTimes(1);

    fake.emitStatus('SUBSCRIBED');
    expect(controller.isSubscribed()).toBe(true);
    expect(await controller.waitUntilSubscribed(50)).toBe(true);
    controller.dispose();
  });

  it('cancels subscription safely if disposed mid-auth', async () => {
    let resolveAuth!: (ok: boolean) => void;
    const createChannel = vi.fn(() => makeFakeChannel().channel);

    const controller = subscribePrivateChannel({
      ensureAuth: () =>
        new Promise<boolean>((r) => {
          resolveAuth = r;
        }),
      createChannel,
      removeChannel: vi.fn(),
    });

    controller.dispose();
    resolveAuth(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(createChannel).not.toHaveBeenCalled();
  });

  it('retries CHANNEL_ERROR and TIMED_OUT with bounded exponential backoff and re-runs auth', async () => {
    const channels: ReturnType<typeof makeFakeChannel>[] = [];
    const scheduled: Array<{ fn: () => void; ms: number }> = [];
    const ensureAuth = vi.fn(async () => true);
    const removeChannel = vi.fn();
    const statuses: string[] = [];

    const controller = subscribePrivateChannel({
      ensureAuth,
      removeChannel,
      retryDelaysMs: REALTIME_RETRY_DELAYS_MS,
      setTimer: (fn, ms) => {
        const entry = { fn, ms };
        scheduled.push(entry);
        return entry as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: vi.fn(),
      createChannel: () => {
        const fake = makeFakeChannel();
        channels.push(fake);
        return fake.channel;
      },
      onSubscribedChange: (_ready, status) => {
        statuses.push(status);
      },
    });

    await vi.waitFor(() => expect(channels).toHaveLength(1));

    // Trigger CHANNEL_ERROR -> retry #1 at 1500ms
    channels[0].emitStatus('CHANNEL_ERROR');
    expect(controller.isSubscribed()).toBe(false);
    expect(removeChannel).toHaveBeenCalledTimes(1);
    expect(scheduled[0].ms).toBe(1500);
    scheduled[0].fn();
    await vi.waitFor(() => expect(channels).toHaveLength(2));
    expect(ensureAuth).toHaveBeenCalledTimes(2);

    // Trigger TIMED_OUT -> retry #2 at 3000ms
    channels[1].emitStatus('TIMED_OUT');
    expect(scheduled[1].ms).toBe(3000);
    scheduled[1].fn();
    await vi.waitFor(() => expect(channels).toHaveLength(3));
    expect(ensureAuth).toHaveBeenCalledTimes(3);

    // Trigger two more failures -> 6000ms, 12000ms, then stop (bounded)
    channels[2].emitStatus('CHANNEL_ERROR');
    expect(scheduled[2].ms).toBe(6000);
    scheduled[2].fn();
    await vi.waitFor(() => expect(channels).toHaveLength(4));

    channels[3].emitStatus('CHANNEL_ERROR');
    expect(scheduled[3].ms).toBe(12000);
    scheduled[3].fn();
    await vi.waitFor(() => expect(channels).toHaveLength(5));

    const waiting = controller.waitUntilSubscribed(99999);
    channels[4].emitStatus('CHANNEL_ERROR');
    expect(await waiting).toBe(false);
    const retryTimers = scheduled.filter((t) => t.ms !== 99999);
    expect(retryTimers.map((t) => t.ms)).toEqual([1500, 3000, 6000, 12000]);
    expect(statuses).toContain('CHANNEL_ERROR');
    expect(statuses).toContain('TIMED_OUT');

    controller.dispose();
  });

  it('resolves waitUntilSubscribed when SUBSCRIBED arrives after initial call start', async () => {
    const fake = makeFakeChannel();
    const controller = subscribePrivateChannel({
      ensureAuth: async () => true,
      createChannel: () => fake.channel,
      removeChannel: vi.fn(),
    });

    await vi.waitFor(() => expect(fake.channel.subscribe).toHaveBeenCalledTimes(1));
    const waitPromise = controller.waitUntilSubscribed(2000);
    fake.emitStatus('SUBSCRIBED');
    expect(await waitPromise).toBe(true);
    controller.dispose();
  });
});
