interface BadgingNavigator {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

/**
 * Feature-detected App Badging helper.
 * Always resolves cleanly as a no-op when unsupported (for example Safari tabs or Firefox).
 */
export async function setAppBadgeSafe(count?: number): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & BadgingNavigator;
  if (typeof nav.setAppBadge !== 'function') return false;
  try {
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      await nav.setAppBadge(Math.floor(count));
    } else if (count === 0) {
      return await clearAppBadgeSafe();
    } else {
      await nav.setAppBadge();
    }
    return true;
  } catch {
    return false;
  }
}

export async function clearAppBadgeSafe(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & BadgingNavigator;
  if (typeof nav.clearAppBadge !== 'function') return false;
  try {
    await nav.clearAppBadge();
    return true;
  } catch {
    return false;
  }
}
