/**
 * Procedural Web Audio synthesizer for the Games Hub.
 * Zero external MP3/WAV files; synthesizes soft, cozy tactile sounds on demand.
 * Persists mute state in localStorage and gracefully no-ops when muted or unavailable.
 */

const MUTE_STORAGE_KEY = 'aeorbound_games_muted';

type SoundKind =
  | 'dice'
  | 'step'
  | 'dig'
  | 'pingHot'
  | 'pingWarm'
  | 'pingCold'
  | 'hit'
  | 'coin'
  | 'cardFlip'
  | 'capture'
  | 'wheelTick'
  | 'win';

let sharedCtx: AudioContext | null = null;

function readInitialMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let mutedState = readInitialMuted();
const muteListeners = new Set<(muted: boolean) => void>();

export function isGamesMuted(): boolean {
  return mutedState;
}

export function setGamesMuted(next: boolean): void {
  mutedState = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    }
  } catch {
    // Ignore storage failures in private browsing or restricted contexts.
  }
  muteListeners.forEach((listener) => listener(mutedState));
}

export function toggleGamesMuted(): boolean {
  const next = !mutedState;
  setGamesMuted(next);
  if (!next) {
    playGameSound('step');
  }
  return next;
}

export function subscribeGamesMuted(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0
): void {
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + Math.min(0.015, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playNoiseBurst(
  ctx: AudioContext,
  duration: number,
  filterFreq: number,
  gainPeak: number,
  delay = 0
): void {
  const start = ctx.currentTime + delay;
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i += 1) {
    channel[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.Q.setValueAtTime(1.4, start);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(start);
  source.stop(start + duration + 0.02);
}

export function playGameSound(kind: SoundKind): void {
  if (mutedState) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (kind) {
      case 'dice': {
        playNoiseBurst(ctx, 0.045, 920, 0.08, 0);
        playTone(ctx, 210, 140, 0.04, 'triangle', 0.05, 0.02);
        playNoiseBurst(ctx, 0.04, 1180, 0.07, 0.075);
        playTone(ctx, 250, 165, 0.04, 'triangle', 0.045, 0.09);
        playNoiseBurst(ctx, 0.05, 1020, 0.08, 0.155);
        playTone(ctx, 290, 190, 0.055, 'triangle', 0.055, 0.165);
        playTone(ctx, 360, 280, 0.075, 'sine', 0.06, 0.25);
        break;
      }
      case 'step': {
        playTone(ctx, 380, 240, 0.065, 'sine', 0.065, 0);
        break;
      }
      case 'dig': {
        playNoiseBurst(ctx, 0.09, 420, 0.11, 0);
        playTone(ctx, 160, 92, 0.09, 'triangle', 0.06, 0);
        break;
      }
      case 'pingHot': {
        playTone(ctx, 640, 740, 0.13, 'sine', 0.08, 0);
        playTone(ctx, 840, 960, 0.18, 'sine', 0.075, 0.09);
        break;
      }
      case 'pingWarm': {
        playTone(ctx, 510, 560, 0.15, 'sine', 0.065, 0);
        playTone(ctx, 610, 640, 0.14, 'triangle', 0.045, 0.09);
        break;
      }
      case 'pingCold': {
        playTone(ctx, 320, 240, 0.18, 'sine', 0.055, 0);
        break;
      }
      case 'hit': {
        playTone(ctx, 523.25, 523.25, 0.14, 'sine', 0.075, 0);
        playTone(ctx, 659.25, 659.25, 0.16, 'sine', 0.08, 0.07);
        playTone(ctx, 783.99, 783.99, 0.22, 'sine', 0.08, 0.14);
        playTone(ctx, 1046.5, 1046.5, 0.34, 'triangle', 0.06, 0.21);
        break;
      }
      case 'coin': {
        playTone(ctx, 880, 910, 0.09, 'sine', 0.065, 0);
        playTone(ctx, 1174.66, 1210, 0.18, 'sine', 0.07, 0.065);
        break;
      }
      case 'cardFlip': {
        playNoiseBurst(ctx, 0.065, 1800, 0.065, 0);
        playTone(ctx, 340, 520, 0.09, 'triangle', 0.04, 0.03);
        break;
      }
      case 'capture': {
        playTone(ctx, 440, 220, 0.12, 'sawtooth', 0.04, 0);
        playTone(ctx, 587.33, 293.66, 0.16, 'triangle', 0.065, 0.08);
        playTone(ctx, 659.25, 783.99, 0.2, 'sine', 0.06, 0.18);
        break;
      }
      case 'wheelTick': {
        playTone(ctx, 690, 420, 0.028, 'triangle', 0.04, 0);
        break;
      }
      case 'win': {
        playTone(ctx, 523.25, 523.25, 0.18, 'sine', 0.08, 0);
        playTone(ctx, 659.25, 659.25, 0.18, 'sine', 0.08, 0.11);
        playTone(ctx, 783.99, 783.99, 0.22, 'sine', 0.085, 0.22);
        playTone(ctx, 1046.5, 1046.5, 0.48, 'triangle', 0.09, 0.34);
        break;
      }
    }
  } catch {
    // Ignore Web Audio errors silently.
  }
}
