import thresholds from '../../../../shared/thresholds.json';
import { PCG32 } from '../prng';

export const CARD_PICKER_FEATURE_NAMES = [
  'intercept',
  'deck_depth',
  'deck_comfort',
  'deck_play',
  'intensity_centered',
  'has_matching_tag',
  'is_weekend',
  'low_energy',
  'days_since_shown_scaled',
] as const;

const FEATURE_LABELS: Record<string, string> = {
  deck_depth: 'Depth deck',
  deck_comfort: 'Comfort deck',
  deck_play: 'Play deck',
  intensity_centered: 'intensity level',
  has_matching_tag: 'shared tag',
  is_weekend: 'weekend timing',
  low_energy: 'low-energy days',
  days_since_shown_scaled: 'time since last shown',
};

export const CARD_PICKER_WARMUP = thresholds.card_picker.min_observations;

export interface CardPickerPosterior {
  mean: number[];
  cov: number[][];
  std: number[];
  nObs: number;
  iterations: number;
}

export function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-Math.min(z, 35));
    return 1 / (1 + ez);
  }
  const ez = Math.exp(Math.max(z, -35));
  return ez / (1 + ez);
}

function solveLinearSystem(A: ReadonlyArray<ReadonlyArray<number>>, b: ReadonlyArray<number>): number[] {
  const n = b.length;
  const aug = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(aug[r][col]);
      if (val > best) {
        best = val;
        pivot = r;
      }
    }
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const diag = aug[col][col] || 1e-12;
    for (let r = col + 1; r < n; r++) {
      const factor = aug[r][col] / diag;
      for (let c = col; c <= n; c++) {
        aug[r][c] -= factor * aug[col][c];
      }
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = aug[r][n];
    for (let c = r + 1; c < n; c++) {
      s -= aug[r][c] * x[c];
    }
    x[r] = s / (aug[r][r] || 1e-12);
  }
  return x;
}

function invertMatrix(A: ReadonlyArray<ReadonlyArray<number>>): number[][] {
  const n = A.length;
  const inv: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let col = 0; col < n; col++) {
    const e = new Array<number>(n).fill(0);
    e[col] = 1;
    const sol = solveLinearSystem(A, e);
    for (let row = 0; row < n; row++) {
      inv[row][col] = sol[row];
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const avg = 0.5 * (inv[i][j] + inv[j][i]);
      inv[i][j] = avg;
      inv[j][i] = avg;
    }
  }
  return inv;
}

function choleskyLower(mat: ReadonlyArray<ReadonlyArray<number>>): number[][] {
  const n = mat.length;
  const L: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = mat[i][j];
      for (let k = 0; k < j; k++) {
        s -= L[i][k] * L[j][k];
      }
      if (i === j) {
        L[i][j] = Math.sqrt(Math.max(s, 1e-12));
      } else {
        L[i][j] = s / L[j][j];
      }
    }
  }
  return L;
}

/**
 * TypeScript twin of ml/models/card_picker/model.py (fit_laplace_logistic).
 */
export function fitLaplaceLogistic(
  X: ReadonlyArray<ReadonlyArray<number>>,
  y: ReadonlyArray<number>,
  options: { priorStd?: number; maxIter?: number; tol?: number } = {}
): CardPickerPosterior {
  const priorStd = options.priorStd ?? 1.5;
  const maxIter = options.maxIter ?? 25;
  const tol = options.tol ?? 1e-8;
  const d = X.length > 0 ? X[0].length : CARD_PICKER_FEATURE_NAMES.length;
  const priorPrec = 1 / (priorStd * priorStd);

  if (X.length === 0) {
    const cov = Array.from({ length: d }, (_, i) =>
      Array.from({ length: d }, (_, j) => (i === j ? priorStd * priorStd : 0))
    );
    return {
      mean: new Array<number>(d).fill(0),
      cov,
      std: new Array<number>(d).fill(priorStd),
      nObs: 0,
      iterations: 0,
    };
  }

  let w = new Array<number>(d).fill(0);
  let iterations = 0;

  for (let step = 1; step <= maxIter; step++) {
    iterations = step;
    const grad = new Array<number>(d).fill(0);
    const hess: number[][] = Array.from({ length: d }, (_, i) =>
      Array.from({ length: d }, (_, j) => (i === j ? priorPrec : 0))
    );

    for (let j = 0; j < d; j++) grad[j] = priorPrec * w[j];

    for (let i = 0; i < X.length; i++) {
      const row = X[i];
      let z = 0;
      for (let j = 0; j < d; j++) z += row[j] * w[j];
      const p = sigmoid(z);
      const diff = p - y[i];
      const wt = Math.max(p * (1 - p), 1e-8);
      for (let j = 0; j < d; j++) {
        grad[j] += row[j] * diff;
        for (let k = j; k < d; k++) {
          hess[j][k] += row[j] * row[k] * wt;
        }
      }
    }
    for (let j = 0; j < d; j++) {
      for (let k = 0; k < j; k++) {
        hess[j][k] = hess[k][j];
      }
    }

    const delta = solveLinearSystem(hess, grad);
    let maxDelta = 0;
    w = w.map((val, idx) => {
      const ad = Math.abs(delta[idx]);
      if (ad > maxDelta) maxDelta = ad;
      return val - delta[idx];
    });
    if (maxDelta < tol) break;
  }

  const hess: number[][] = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (_, j) => (i === j ? priorPrec : 0))
  );
  for (let i = 0; i < X.length; i++) {
    const row = X[i];
    let z = 0;
    for (let j = 0; j < d; j++) z += row[j] * w[j];
    const p = sigmoid(z);
    const wt = Math.max(p * (1 - p), 1e-8);
    for (let j = 0; j < d; j++) {
      for (let k = j; k < d; k++) {
        hess[j][k] += row[j] * row[k] * wt;
      }
    }
  }
  for (let j = 0; j < d; j++) {
    for (let k = 0; k < j; k++) {
      hess[j][k] = hess[k][j];
    }
  }

  const cov = invertMatrix(hess);
  const std = cov.map((row, idx) => Math.sqrt(Math.max(row[idx], 1e-12)));
  return { mean: w, cov, std, nObs: y.length, iterations };
}

export function sampleThompsonWeights(posterior: CardPickerPosterior, rng: PCG32): number[] {
  const L = choleskyLower(posterior.cov);
  const d = posterior.mean.length;
  const z = Array.from({ length: d }, () => rng.nextNormal());
  return posterior.mean.map((m, i) => {
    let acc = m;
    for (let j = 0; j <= i; j++) acc += L[i][j] * z[j];
    return acc;
  });
}

export function explainCardChoice(posterior: CardPickerPosterior): string[] {
  // Names at most two features in plain words, and only when their effect is clear (|z| >= 1.5).
  const scored: Array<{ label: string; z: number; positive: boolean }> = [];
  for (let i = 1; i < CARD_PICKER_FEATURE_NAMES.length && i < posterior.mean.length; i++) {
    const key = CARD_PICKER_FEATURE_NAMES[i];
    const label = FEATURE_LABELS[key];
    if (!label) continue;
    const z = posterior.mean[i] / Math.max(posterior.std[i], 1e-8);
    if (Math.abs(z) >= 1.5) {
      scored.push({ label, z: Math.abs(z), positive: z > 0 });
    }
  }
  scored.sort((a, b) => b.z - a.z);
  return scored
    .slice(0, 2)
    .map((item) => (item.positive ? `Stronger fit on ${item.label}` : `Lower fit on ${item.label}`));
}
