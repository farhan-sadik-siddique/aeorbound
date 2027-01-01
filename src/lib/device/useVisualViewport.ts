import { useEffect, useState } from 'react';

export interface VisualViewportMetrics {
  height: number;
  offsetTop: number;
  keyboardInset: number;
  isKeyboardOpen: boolean;
}

const KEYBOARD_THRESHOLD_PX = 100;

function readViewportMetrics(): VisualViewportMetrics {
  if (typeof window === 'undefined') {
    return { height: 0, offsetTop: 0, keyboardInset: 0, isKeyboardOpen: false };
  }
  const vv = window.visualViewport;
  if (!vv) {
    return {
      height: window.innerHeight,
      offsetTop: 0,
      keyboardInset: 0,
      isKeyboardOpen: false,
    };
  }
  const inset = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
  return {
    height: Math.round(vv.height),
    offsetTop: Math.round(vv.offsetTop),
    keyboardInset: inset,
    isKeyboardOpen: inset > KEYBOARD_THRESHOLD_PX,
  };
}

/**
 * Tracks `window.visualViewport` height and soft-keyboard inset so bottom bars
 * and drawers stay positioned above iOS Safari and Android Chrome keyboards.
 * Also mirrors `--vv-keyboard-inset` onto `document.documentElement`.
 */
export function useVisualViewport(): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>(() => readViewportMetrics());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;

    const update = () => {
      const next = readViewportMetrics();
      setMetrics(next);
      root.style.setProperty('--vv-keyboard-inset', `${next.keyboardInset}px`);
    };

    update();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
    }
    window.addEventListener('resize', update);

    return () => {
      if (vv) {
        vv.removeEventListener('resize', update);
        vv.removeEventListener('scroll', update);
      }
      window.removeEventListener('resize', update);
      root.style.removeProperty('--vv-keyboard-inset');
    };
  }, []);

  return metrics;
}
