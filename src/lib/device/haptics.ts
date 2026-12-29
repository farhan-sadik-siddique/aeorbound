export type HapticKind = 'light' | 'medium' | 'success';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  light: 10,
  medium: 20,
  success: [12, 40, 18],
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Tiny feature-detected vibration wrapper.
 * Safely no-ops on browsers without Vibration API (including iOS Safari)
 * and respects `prefers-reduced-motion`.
 */
export function triggerHaptic(kind: HapticKind = 'light'): boolean {
  if (prefersReducedMotion()) return false;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    return navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    return false;
  }
}
