import { describe, expect, it } from 'vitest';
import { niceTicks } from './niceTicks';

describe('niceTicks', () => {
  it('produces clean evenly spaced ticks covering the input range', () => {
    const ticks = niceTicks(1, 10, 5);
    expect(ticks[0]).toBeLessThanOrEqual(1);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(10);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    const step = ticks[1] - ticks[0];
    for (let i = 1; i < ticks.length; i++) {
      expect(Number((ticks[i] - ticks[i - 1]).toFixed(6))).toBe(Number(step.toFixed(6)));
    }
  });

  it('handles equal min and max values without throwing', () => {
    const zero = niceTicks(0, 0, 4);
    expect(zero.length).toBeGreaterThanOrEqual(2);
    expect(zero[0]).toBeLessThan(0);
    expect(zero[zero.length - 1]).toBeGreaterThan(0);

    const five = niceTicks(5, 5, 4);
    expect(five[0]).toBeLessThan(5);
    expect(five[five.length - 1]).toBeGreaterThan(5);
  });

  it('handles decimal ranges cleanly', () => {
    const ticks = niceTicks(0.1, 0.87, 5);
    expect(ticks[0]).toBeLessThanOrEqual(0.1);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(0.87);
  });
});
