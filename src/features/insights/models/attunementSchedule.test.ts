import { describe, expect, it } from 'vitest';
import parity from '../../../../shared/parity/attunement_schedule.json';
import { fitHalfLifePosterior } from './attunementSchedule';

describe('attunementSchedule parity with Python reference', () => {
  it('matches posterior mean/median half-life and next interval across golden cases', () => {
    for (const c of parity.cases) {
      const obs = c.observations.map((o) => ({
        elapsedDays: o.elapsed_days,
        correct: o.correct,
      }));
      const out = fitHalfLifePosterior(obs, {
        targetRetention: parity.target_retention,
        guessProb: parity.guess_prob,
        slipProb: parity.slip_prob,
        grid: parity.grid_days,
      });
      expect(Math.abs(out.posteriorMeanH - c.posterior_mean_h)).toBeLessThanOrEqual(
        parity.h_tolerance
      );
      expect(Math.abs(out.posteriorMedianH - c.posterior_median_h)).toBeLessThanOrEqual(
        parity.h_tolerance
      );
      expect(out.nextIntervalDays).toBe(c.next_interval_days);
    }
  });
});
