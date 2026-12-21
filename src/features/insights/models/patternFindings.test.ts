import { describe, expect, it } from 'vitest';
import parity from '../../../../shared/parity/pattern_findings.json';
import {
  runPatternFindings,
  type HypothesisDatasetInput,
} from './patternFindings';

describe('patternFindings exact PCG32 parity with Python reference', () => {
  it('matches every hypothesis status, effect size, CI, raw p, adjusted q, and statement', () => {
    const got = runPatternFindings(
      parity.datasets as Record<string, HypothesisDatasetInput>,
      {
        seed: parity.seed,
        permutations: parity.permutations,
        bootstrapResamples: parity.bootstrap_resamples,
      }
    );
    expect(got).toHaveLength(parity.results.length);
    for (let i = 0; i < got.length; i++) {
      const a = got[i];
      const b = parity.results[i];
      expect(a.hypothesisId).toBe(b.hypothesis_id);
      expect(a.status).toBe(b.status);
      expect(a.nObs).toBe(b.n_obs);
      expect(a.statement).toBe(b.statement);
      if (b.effect === null) {
        expect(a.effect).toBeNull();
        expect(a.pRaw).toBeNull();
        expect(a.pAdj).toBeNull();
      } else {
        expect(Math.abs((a.effect ?? 0) - b.effect)).toBeLessThanOrEqual(
          parity.effect_tolerance
        );
        expect(Math.abs((a.ciLow ?? 0) - (b.ci_low ?? 0))).toBeLessThanOrEqual(
          parity.effect_tolerance
        );
        expect(Math.abs((a.ciHigh ?? 0) - (b.ci_high ?? 0))).toBeLessThanOrEqual(
          parity.effect_tolerance
        );
        expect(Math.abs((a.pRaw ?? 0) - (b.p_raw ?? 0))).toBeLessThanOrEqual(
          parity.p_tolerance
        );
        expect(Math.abs((a.pAdj ?? 0) - (b.p_adj ?? 0))).toBeLessThanOrEqual(
          parity.p_tolerance
        );
      }
    }
  });
});
