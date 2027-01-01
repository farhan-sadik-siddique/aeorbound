import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isGamesMuted,
  playGameSound,
  setGamesMuted,
  subscribeGamesMuted,
  toggleGamesMuted,
} from './soundEngine';

describe('soundEngine mute state and Web Audio fallback', () => {
  afterEach(() => {
    setGamesMuted(false);
    vi.restoreAllMocks();
  });

  it('persists mute state and notifies subscribers cleanly', () => {
    const listener = vi.fn();
    const unsub = subscribeGamesMuted(listener);

    setGamesMuted(true);
    expect(isGamesMuted()).toBe(true);
    expect(listener).toHaveBeenCalledWith(true);

    const toggled = toggleGamesMuted();
    expect(toggled).toBe(false);
    expect(isGamesMuted()).toBe(false);
    expect(listener).toHaveBeenCalledWith(false);

    unsub();
    setGamesMuted(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('safely no-ops when AudioContext is unavailable or muted', () => {
    const sounds = [
      'dice',
      'step',
      'dig',
      'pingHot',
      'pingWarm',
      'pingCold',
      'hit',
      'coin',
      'cardFlip',
      'capture',
      'wheelTick',
      'win',
    ] as const;

    setGamesMuted(true);
    for (const s of sounds) {
      expect(() => playGameSound(s)).not.toThrow();
    }

    setGamesMuted(false);
    for (const s of sounds) {
      expect(() => playGameSound(s)).not.toThrow();
    }
  });
});
