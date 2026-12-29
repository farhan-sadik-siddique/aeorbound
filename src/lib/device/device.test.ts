import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAppBadgeSafe, setAppBadgeSafe } from './appBadge';
import { triggerHaptic } from './haptics';

describe('feature-detected device helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('no-ops cleanly when Badging API is absent', async () => {
    const origNav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
    });
    expect(await setAppBadgeSafe(3)).toBe(false);
    expect(await clearAppBadgeSafe()).toBe(false);
    Object.defineProperty(globalThis, 'navigator', {
      value: origNav,
      configurable: true,
    });
  });

  it('calls setAppBadge and clearAppBadge when supported', async () => {
    const origNav = globalThis.navigator;
    const setAppBadge = vi.fn(async () => undefined);
    const clearAppBadge = vi.fn(async () => undefined);
    Object.defineProperty(globalThis, 'navigator', {
      value: { setAppBadge, clearAppBadge },
      configurable: true,
    });
    expect(await setAppBadgeSafe(2)).toBe(true);
    expect(setAppBadge).toHaveBeenCalledWith(2);
    expect(await setAppBadgeSafe(0)).toBe(true);
    expect(clearAppBadge).toHaveBeenCalledTimes(1);
    Object.defineProperty(globalThis, 'navigator', {
      value: origNav,
      configurable: true,
    });
  });

  it('no-ops haptics safely when navigator.vibrate is missing', () => {
    const origNav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
    });
    expect(triggerHaptic('light')).toBe(false);
    Object.defineProperty(globalThis, 'navigator', {
      value: origNav,
      configurable: true,
    });
  });
});
