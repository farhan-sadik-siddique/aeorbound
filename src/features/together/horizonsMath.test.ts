import { describe, expect, it } from 'vitest';
import {
  computeBucketSwap,
  computeFundProgress,
  formatMinorMoney,
  getCurrencyDigits,
  parseMoneyToMinor,
} from './horizonsMath';

describe('Horizons money helpers', () => {
  it('detects currency minor-unit digits accurately', () => {
    expect(getCurrencyDigits('BDT')).toBe(2);
    expect(getCurrencyDigits('USD')).toBe(2);
    expect(getCurrencyDigits('JPY')).toBe(0);
    expect(getCurrencyDigits('KWD')).toBe(3);
  });

  it('parses decimal strings without floating-point drift and rejects invalid input', () => {
    expect(parseMoneyToMinor('19.99', 'USD')).toBe(1999);
    expect(parseMoneyToMinor('1,250.5', 'BDT')).toBe(125050);
    expect(parseMoneyToMinor('500', 'JPY')).toBe(500);
    expect(parseMoneyToMinor('1.234', 'KWD')).toBe(1234);
    expect(parseMoneyToMinor('-12.50', 'BDT', { allowNegative: true })).toBe(-1250);

    expect(parseMoneyToMinor('-12.50', 'BDT')).toBeNull();
    expect(parseMoneyToMinor('12.5', 'JPY')).toBeNull();
    expect(parseMoneyToMinor('12.345', 'USD')).toBeNull();
    expect(parseMoneyToMinor('abc', 'BDT')).toBeNull();
    expect(parseMoneyToMinor('', 'BDT')).toBeNull();
  });

  it('formats minor units using Intl.NumberFormat with matching digits', () => {
    expect(formatMinorMoney(1999, 'USD')).toContain('19.99');
    expect(formatMinorMoney(500, 'JPY')).toContain('500');
    expect(formatMinorMoney(1234, 'KWD')).toContain('1.234');
    expect(formatMinorMoney(125050, 'BDT')).toContain('1,250.50');
  });
});

describe('Horizons fund progress math', () => {
  it('ignores soft-deleted rows and computes progress and estimate', () => {
    const progress = computeFundProgress(
      120000, // 1,200.00
      [
        { amount_minor: 30000, contributed_on: '2026-10-20', deleted_at: null },
        { amount_minor: 30000, contributed_on: '2026-11-20', deleted_at: null },
        { amount_minor: 50000, contributed_on: '2026-11-25', deleted_at: '2026-11-26T00:00:00Z' },
      ],
      '2026-12-20'
    );
    expect(progress.savedMinor).toBe(60000);
    expect(progress.remainingMinor).toBe(60000);
    expect(progress.percent).toBe(50);
    expect(progress.avgMonthlyMinor).toBeGreaterThan(0);
    // 2026-10-20 to 2026-12-20 is 61 days (~2.004 months), so ceil(remaining / avgMonthly) = 3 months
    expect(progress.estimatedFinishIso).toBe('2027-03-20');
  });

  it('caps percent at 100 and clears estimate when goal is reached or empty', () => {
    expect(computeFundProgress(10000, [], '2026-12-20')).toEqual({
      savedMinor: 0,
      remainingMinor: 10000,
      percent: 0,
      avgMonthlyMinor: null,
      estimatedFinishIso: null,
    });

    const reached = computeFundProgress(
      10000,
      [{ amount_minor: 15000, contributed_on: '2026-12-01', deleted_at: null }],
      '2026-12-20'
    );
    expect(reached.percent).toBe(100);
    expect(reached.remainingMinor).toBe(0);
    expect(reached.estimatedFinishIso).toBeNull();
  });

  it('swaps bucket positions safely and ignores out-of-bounds moves', () => {
    const items = [
      { id: 'a', position: 1 },
      { id: 'b', position: 2 },
      { id: 'c', position: 3 },
    ];
    expect(computeBucketSwap(items, 0, 'up')).toEqual([]);
    expect(computeBucketSwap(items, 2, 'down')).toEqual([]);
    expect(computeBucketSwap(items, 1, 'up')).toEqual([
      { id: 'b', position: 1 },
      { id: 'a', position: 2 },
    ]);
    expect(computeBucketSwap(items, 1, 'down')).toEqual([
      { id: 'b', position: 3 },
      { id: 'c', position: 2 },
    ]);
  });
});
