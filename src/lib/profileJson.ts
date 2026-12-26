import type { KnowMeData, PhaseKey, PhasePlaybooks } from '../types';
import type { Json } from '../types/database';

const KNOW_ME_KEYS: ReadonlyArray<keyof KnowMeData> = [
  'favorite_food',
  'coffee_order',
  'favorite_flowers',
  'favorite_color',
  'comfort_movie_song',
  'love_language',
  'ring_size',
  'clothing_size',
  'shoe_size',
  'allergies',
  'extra_notes',
];

const PHASE_KEYS: ReadonlyArray<PhaseKey> = [
  'menstrual',
  'follicular',
  'ovulatory',
  'luteal',
];

export function knowMeToJson(input: KnowMeData): { [key: string]: Json } {
  const out: { [key: string]: Json } = {};
  for (const key of KNOW_ME_KEYS) {
    const value = input[key];
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

export function phasePlaybooksToJson(input: PhasePlaybooks): { [key: string]: Json } {
  const out: { [key: string]: Json } = {};
  for (const phase of PHASE_KEYS) {
    const item = input[phase];
    if (
      item &&
      typeof item.vibe === 'string' &&
      typeof item.cravings === 'string' &&
      typeof item.helps === 'string' &&
      typeof item.avoid === 'string'
    ) {
      out[phase] = {
        vibe: item.vibe,
        cravings: item.cravings,
        helps: item.helps,
        avoid: item.avoid,
      };
    }
  }
  return out;
}
