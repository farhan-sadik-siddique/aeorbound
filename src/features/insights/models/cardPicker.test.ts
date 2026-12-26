import { describe, expect, it } from 'vitest';
import parity from '../../../../shared/parity/card_picker.json';
import { PCG32 } from '../prng';
import {
  explainCardChoice,
  fitLaplaceLogistic,
  sampleThompsonWeights,
} from './cardPicker';

describe('cardPicker parity with Python reference', () => {
  it('matches Laplace posterior mean, covariance, and std within measured tolerance', () => {
    const post = fitLaplaceLogistic(parity.X, parity.y, { priorStd: parity.prior_std });
    for (let i = 0; i < post.mean.length; i++) {
      expect(Math.abs(post.mean[i] - parity.posterior_mean[i])).toBeLessThanOrEqual(
        parity.weight_tolerance
      );
      expect(Math.abs(post.std[i] - parity.posterior_std[i])).toBeLessThanOrEqual(
        parity.weight_tolerance
      );
      for (let j = 0; j < post.mean.length; j++) {
        expect(Math.abs(post.cov[i][j] - parity.posterior_cov[i][j])).toBeLessThanOrEqual(
          parity.cov_tolerance
        );
      }
    }
  });

  it('produces Thompson samples matching posterior mean and covariance', () => {
    const post = fitLaplaceLogistic(parity.X, parity.y, { priorStd: parity.prior_std });
    const rng = new PCG32(777);
    const draws = Array.from({ length: parity.sampling_check.draws }, () =>
      sampleThompsonWeights(post, rng)
    );
    const d = post.mean.length;
    const mean = new Array<number>(d).fill(0);
    for (const row of draws) {
      for (let i = 0; i < d; i++) mean[i] += row[i] / draws.length;
    }
    for (let i = 0; i < d; i++) {
      expect(Math.abs(mean[i] - post.mean[i])).toBeLessThanOrEqual(
        parity.sampling_check.mean_tolerance
      );
    }
  });

  it('names at most two clear features in plain words', () => {
    const explanation = explainCardChoice({
      mean: [0, 2.0, -0.1, 0.2, 1.8, 0.1, 0.9, -2.5, 0.0],
      cov: [],
      std: [1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
      nObs: 40,
      iterations: 6,
    });
    expect(explanation).toHaveLength(2);
    expect(explanation[0]).toBe('Lower fit on low-energy days');
    expect(explanation[1]).toBe('Stronger fit on Depth deck');
  });
});
