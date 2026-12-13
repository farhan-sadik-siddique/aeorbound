import { describe, expect, it } from 'vitest';
import { daysUntilNextOccurrence } from './dates';

describe('daysUntilNextOccurrence', () => {
  it('counts days remaining for a non-recurring future date', () => {
    expect(daysUntilNextOccurrence('2026-12-20', false, '2026-12-14')).toBe(6);
  });

  it('returns 0 when a non-recurring date is today', () => {
    expect(daysUntilNextOccurrence('2026-12-14', false, '2026-12-14')).toBe(0);
  });

  it('returns negative days for a non-recurring past date', () => {
    expect(daysUntilNextOccurrence('2026-12-10', false, '2026-12-14')).toBe(-4);
  });

  it('counts days until a recurring date later in the current year', () => {
    expect(daysUntilNextOccurrence('2022-12-25', true, '2026-12-14')).toBe(11);
  });

  it('returns 0 when a recurring date falls on today', () => {
    expect(daysUntilNextOccurrence('2021-12-14', true, '2026-12-14')).toBe(0);
  });

  it('wraps recurring dates that already passed this year to next year', () => {
    expect(daysUntilNextOccurrence('2023-12-10', true, '2026-12-14')).toBe(361);
    expect(daysUntilNextOccurrence('2023-01-10', true, '2026-12-14')).toBe(27);
  });
});
