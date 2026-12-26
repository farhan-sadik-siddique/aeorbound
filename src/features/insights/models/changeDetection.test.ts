import { describe, expect, it } from 'vitest';
import parity from '../../../../shared/parity/change_detection.json';
import { bocpdDetect } from './changeDetection';

describe('changeDetection parity with Python BOCPD reference', () => {
  it('matches detected indices, run-length probabilities, and neutral wording', () => {
    for (const c of parity.cases) {
      const out = bocpdDetect(c.series, {
        metricLabel: 'energy',
        hazardLambda: parity.hazard_lambda,
        cpProbThreshold: parity.cp_prob_threshold,
      });
      expect(out.detectedIndices).toEqual(c.detected_indices);
      expect(out.statement).toBe(c.statement);
      expect(out.cpProbabilities).toHaveLength(c.cp_probabilities.length);
      for (let i = 0; i < out.cpProbabilities.length; i++) {
        expect(Math.abs(out.cpProbabilities[i] - c.cp_probabilities[i])).toBeLessThanOrEqual(
          parity.prob_tolerance
        );
      }
    }
  });
});
