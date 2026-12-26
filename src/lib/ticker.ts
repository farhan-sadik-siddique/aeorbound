import { useSyncExternalStore } from 'react';

export interface TickerEnvironment<TTimerId = ReturnType<typeof globalThis.setInterval>> {
  now: () => number;
  setInterval: (fn: () => void, ms: number) => TTimerId;
  clearInterval: (id: TTimerId) => void;
  isHidden: () => boolean;
  onVisibilityChange?: (handler: () => void) => () => void;
}

export interface SharedTicker {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => number;
  getSubscriberCount: () => number;
}

const TICK_INTERVAL_MS = 1000;

export function createSharedTicker<TTimerId = ReturnType<typeof globalThis.setInterval>>(
  env: TickerEnvironment<TTimerId>
): SharedTicker {
  const listeners = new Set<() => void>();
  let snapshot = env.now();
  let intervalId: TTimerId | null = null;
  let removeVisibilityListener: (() => void) | null = null;

  function emit() {
    snapshot = env.now();
    for (const listener of listeners) {
      listener();
    }
  }

  function stopInterval() {
    if (intervalId !== null) {
      env.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function startInterval() {
    if (intervalId !== null || listeners.size === 0 || env.isHidden()) {
      return;
    }
    intervalId = env.setInterval(emit, TICK_INTERVAL_MS);
  }

  function handleVisibilityChange() {
    if (env.isHidden()) {
      stopInterval();
    } else {
      emit();
      startInterval();
    }
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (listeners.size === 1) {
      snapshot = env.now();
      if (env.onVisibilityChange) {
        removeVisibilityListener = env.onVisibilityChange(handleVisibilityChange);
      }
      startInterval();
    }

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stopInterval();
        if (removeVisibilityListener) {
          removeVisibilityListener();
          removeVisibilityListener = null;
        }
      }
    };
  }

  function getSnapshot(): number {
    return snapshot;
  }

  function getSubscriberCount(): number {
    return listeners.size;
  }

  return { subscribe, getSnapshot, getSubscriberCount };
}

const defaultEnv: TickerEnvironment = {
  now: () => Date.now(),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id),
  isHidden: () =>
    typeof document !== 'undefined' && document.visibilityState === 'hidden',
  onVisibilityChange: (handler) => {
    if (typeof document === 'undefined') {
      return () => {};
    }
    document.addEventListener('visibilitychange', handler);
    return () => {
      document.removeEventListener('visibilitychange', handler);
    };
  },
};

export const appTicker = createSharedTicker(defaultEnv);

/**
 * Subscribes to the single shared one-second ticker for the entire app.
 */
export function useNowMs(): number {
  return useSyncExternalStore(
    appTicker.subscribe,
    appTicker.getSnapshot,
    appTicker.getSnapshot
  );
}
