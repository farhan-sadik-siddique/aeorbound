import { describe, expect, it } from 'vitest';
import { summarizeToneTrend, type LocalToneScore } from './sentimentStore';

function makeScore(idx: number, pos: number, neu: number, neg: number): LocalToneScore {
  return {
    key: `u1:goodnight_notes:${idx}`,
    ownerId: 'u1',
    dateIso: `2026-06-${String(idx).padStart(2, '0')}`,
    positive: pos,
    neutral: neu,
    negative: neg,
    valence: pos - neg,
    modelId: 'test-model',
    scoredAtIso: '2026-06-20T00:00:00Z',
  };
}

describe('local tone trend summary', () => {
  it('returns unclear with empty or very small samples', () => {
    expect(summarizeToneTrend([]).directionLabel).toBe('unclear');
    const tiny = [makeScore(1, 0.8, 0.1, 0.1), makeScore(2, 0.7, 0.2, 0.1)];
    expect(summarizeToneTrend(tiny).directionLabel).toBe('unclear');
  });

  it('computes mean valence and 95% interval for positive trends', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((i) => makeScore(i, 0.8, 0.15, 0.05));
    const summary = summarizeToneTrend(rows);
    expect(summary.count).toBe(6);
    expect(summary.meanValence).toBeCloseTo(0.75, 2);
    expect(summary.ciLow).toBeGreaterThan(0.1);
    expect(summary.directionLabel).toBe('more positive lately');
  });

  it('reports steady when uncertainty interval spans zero', () => {
    const rows = [
      makeScore(1, 0.8, 0.1, 0.1),
      makeScore(2, 0.1, 0.1, 0.8),
      makeScore(3, 0.7, 0.2, 0.1),
      makeScore(4, 0.2, 0.2, 0.6),
      makeScore(5, 0.5, 0.4, 0.1),
      makeScore(6, 0.2, 0.3, 0.5),
    ];
    const summary = summarizeToneTrend(rows);
    expect(summary.ciLow).toBeLessThan(0);
    expect(summary.ciHigh).toBeGreaterThan(0);
    expect(summary.directionLabel).toBe('steady');
  });
});
