export const PULSE_SCALE_MIN = 1;
export const PULSE_SCALE_MAX = 10;
export const PULSE_SCALE_DEFAULT: PulseScore = 5;

export type PulseScore = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const PULSE_SCALE_VALUES: ReadonlyArray<PulseScore> = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
];

export function clampPulseScore(value: number): PulseScore {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < PULSE_SCALE_MIN) {
    return PULSE_SCALE_MIN;
  }
  if (rounded > PULSE_SCALE_MAX) {
    return PULSE_SCALE_MAX;
  }
  return rounded as PulseScore;
}

export function getPulseLabel(value: number): string {
  const score = clampPulseScore(value);
  if (score <= 2) return 'Very low';
  if (score <= 4) return 'Low';
  if (score <= 6) return 'Okay';
  if (score <= 8) return 'Good';
  return 'Very good';
}

export function formatPartnerPulse(
  mood: number,
  energy: number,
  socialBattery: number
): string {
  return `Mood ${clampPulseScore(mood)}/10, Energy ${clampPulseScore(energy)}/10, Battery ${clampPulseScore(socialBattery)}/10`;
}
