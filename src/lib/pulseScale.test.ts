import { describe, expect, it } from 'vitest';
import {
  PULSE_SCALE_DEFAULT,
  PULSE_SCALE_VALUES,
  clampPulseScore,
  formatPartnerPulse,
  getPulseLabel,
} from './pulseScale';

describe('pulseScale', () => {
  it('defaults to 5 and defines integers 1 through 10', () => {
    expect(PULSE_SCALE_DEFAULT).toBe(5);
    expect(PULSE_SCALE_VALUES).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('maps each score band to its plain word label', () => {
    expect(getPulseLabel(1)).toBe('Very low');
    expect(getPulseLabel(2)).toBe('Very low');
    expect(getPulseLabel(3)).toBe('Low');
    expect(getPulseLabel(4)).toBe('Low');
    expect(getPulseLabel(5)).toBe('Okay');
    expect(getPulseLabel(6)).toBe('Okay');
    expect(getPulseLabel(7)).toBe('Good');
    expect(getPulseLabel(8)).toBe('Good');
    expect(getPulseLabel(9)).toBe('Very good');
    expect(getPulseLabel(10)).toBe('Very good');
  });

  it('clamps out-of-range and non-finite inputs safely', () => {
    expect(clampPulseScore(0)).toBe(1);
    expect(clampPulseScore(-4)).toBe(1);
    expect(clampPulseScore(12)).toBe(10);
    expect(clampPulseScore(6.6)).toBe(7);
    expect(clampPulseScore(Number.NaN)).toBe(1);
  });

  it('formats partner pulse summary on the 1 to 10 scale', () => {
    expect(formatPartnerPulse(7, 6, 4)).toBe('Mood 7/10, Energy 6/10, Battery 4/10');
  });
});
