import { describe, expect, it, vi } from 'vitest';
import { createSharedTicker } from './ticker';

function createFakeEnv() {
  let currentMs = 1_000_000;
  let hidden = false;
  let nextId = 1;
  let visibilityHandler: (() => void) | null = null;
  const activeTimers = new Map<number, { fn: () => void; ms: number }>();
  const setIntervalSpy = vi.fn((fn: () => void, ms: number): number => {
    const id = nextId++;
    activeTimers.set(id, { fn, ms });
    return id;
  });
  const clearIntervalSpy = vi.fn((id: number) => {
    activeTimers.delete(id);
  });

  return {
    env: {
      now: () => currentMs,
      setInterval: setIntervalSpy,
      clearInterval: clearIntervalSpy,
      isHidden: () => hidden,
      onVisibilityChange: (handler: () => void) => {
        visibilityHandler = handler;
        return () => {
          visibilityHandler = null;
        };
      },
    },
    advance(ms: number) {
      currentMs += ms;
      for (const timer of activeTimers.values()) {
        timer.fn();
      }
    },
    setHidden(nextHidden: boolean) {
      hidden = nextHidden;
      visibilityHandler?.();
    },
    get activeTimerCount() {
      return activeTimers.size;
    },
    setIntervalSpy,
    clearIntervalSpy,
  };
}

describe('createSharedTicker', () => {
  it('shares a single interval across multiple subscribers and cleans up on unsubscribe', () => {
    const fake = createFakeEnv();
    const ticker = createSharedTicker<number>(fake.env);
    const listenerA = vi.fn();
    const listenerB = vi.fn();

    const unsubA = ticker.subscribe(listenerA);
    const unsubB = ticker.subscribe(listenerB);

    expect(ticker.getSubscriberCount()).toBe(2);
    expect(fake.setIntervalSpy).toHaveBeenCalledTimes(1);
    expect(fake.activeTimerCount).toBe(1);

    fake.advance(1000);
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(1);
    expect(ticker.getSnapshot()).toBe(1_001_000);

    unsubA();
    expect(ticker.getSubscriberCount()).toBe(1);
    expect(fake.clearIntervalSpy).toHaveBeenCalledTimes(0);

    unsubB();
    expect(ticker.getSubscriberCount()).toBe(0);
    expect(fake.clearIntervalSpy).toHaveBeenCalledTimes(1);
    expect(fake.activeTimerCount).toBe(0);
  });

  it('pauses when tab is hidden and re-syncs immediately on return', () => {
    const fake = createFakeEnv();
    const ticker = createSharedTicker<number>(fake.env);
    const listener = vi.fn();

    const unsub = ticker.subscribe(listener);
    expect(fake.activeTimerCount).toBe(1);

    fake.setHidden(true);
    expect(fake.activeTimerCount).toBe(0);

    // Advance wall clock while hidden (no interval fires)
    fake.advance(60_000);
    expect(listener).toHaveBeenCalledTimes(0);

    // Return to visible: emits immediately with synced timestamp and restarts interval
    fake.setHidden(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(ticker.getSnapshot()).toBe(1_060_000);
    expect(fake.activeTimerCount).toBe(1);

    unsub();
    expect(fake.activeTimerCount).toBe(0);
  });
});
