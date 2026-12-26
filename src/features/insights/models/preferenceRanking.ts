import thresholds from '../../../../shared/thresholds.json';

export interface RankedOption {
  itemId: string;
  score: number;
  std: number;
  probBeatsNext: number | null;
  label: 'clear lead' | 'too close to call' | null;
}

export interface PreferenceRankingOutput {
  items: RankedOption[];
  nChoices: number;
  nPairs: number;
  enoughData: boolean;
  iterations: number;
}

export const PREFERENCE_RANKING_MIN_CHOICES = thresholds.preference_ranking.min_choices;

function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-Math.min(z, 35));
    return 1 / (1 + ez);
  }
  const ez = Math.exp(Math.max(z, -35));
  return ez / (1 + ez);
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, max error < 1.5e-7). */
function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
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
    for (let row = 0; row < n; row++) inv[row][col] = sol[row];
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

/**
 * TypeScript twin of ml/models/preference_ranking/model.py (fit_bradley_terry).
 */
export function fitBradleyTerry(
  choices: ReadonlyArray<{ offered: ReadonlyArray<string>; chosen: string }>,
  options: { priorStd?: number; maxIter?: number; tol?: number } = {}
): PreferenceRankingOutput {
  const priorStd = options.priorStd ?? 1.5;
  const maxIter = options.maxIter ?? 40;
  const tol = options.tol ?? 1e-8;

  const itemSet = new Set<string>();
  for (const ch of choices) {
    itemSet.add(ch.chosen);
    for (const id of ch.offered) itemSet.add(id);
  }
  const items = [...itemSet].sort();
  const k = items.length;
  if (k === 0) {
    return { items: [], nChoices: choices.length, nPairs: 0, enoughData: false, iterations: 0 };
  }

  const idxMap = new Map(items.map((id, i) => [id, i]));
  const pairs: Array<[number, number]> = [];
  for (const ch of choices) {
    const wi = idxMap.get(ch.chosen)!;
    const seen = new Set<number>();
    for (const id of ch.offered) {
      const li = idxMap.get(id)!;
      if (li !== wi && !seen.has(li)) {
        seen.add(li);
        pairs.push([wi, li]);
      }
    }
  }

  const priorPrec = 1 / (priorStd * priorStd);
  let theta = new Array<number>(k).fill(0);
  let iterations = 0;

  for (let step = 1; step <= maxIter; step++) {
    iterations = step;
    const grad = theta.map((v) => priorPrec * v);
    const hess: number[][] = Array.from({ length: k }, (_, i) =>
      Array.from({ length: k }, (_, j) => (i === j ? priorPrec : 0))
    );
    for (const [wi, li] of pairs) {
      const p = sigmoid(theta[wi] - theta[li]);
      const wt = Math.max(p * (1 - p), 1e-8);
      grad[wi] -= 1 - p;
      grad[li] += 1 - p;
      hess[wi][wi] += wt;
      hess[li][li] += wt;
      hess[wi][li] -= wt;
      hess[li][wi] -= wt;
    }
    const delta = solveLinearSystem(hess, grad);
    let maxDelta = 0;
    theta = theta.map((v, i) => {
      const ad = Math.abs(delta[i]);
      if (ad > maxDelta) maxDelta = ad;
      return v - delta[i];
    });
    const mean = theta.reduce((a, b) => a + b, 0) / k;
    theta = theta.map((v) => v - mean);
    if (maxDelta < tol) break;
  }

  const hess: number[][] = Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (_, j) => (i === j ? priorPrec : 0))
  );
  for (const [wi, li] of pairs) {
    const p = sigmoid(theta[wi] - theta[li]);
    const wt = Math.max(p * (1 - p), 1e-8);
    hess[wi][wi] += wt;
    hess[li][li] += wt;
    hess[wi][li] -= wt;
    hess[li][wi] -= wt;
  }
  const cov = invertMatrix(hess);

  const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => {
    if (theta[b] !== theta[a]) return theta[b] - theta[a];
    return items[a] < items[b] ? -1 : items[a] > items[b] ? 1 : 0;
  });

  const ranked: RankedOption[] = order.map((idx, pos) => {
    const std = Math.sqrt(Math.max(cov[idx][idx], 1e-12));
    let probBeatsNext: number | null = null;
    let label: 'clear lead' | 'too close to call' | null = null;
    if (pos + 1 < order.length) {
      const nxt = order[pos + 1];
      const diffMean = theta[idx] - theta[nxt];
      const diffVar = cov[idx][idx] + cov[nxt][nxt] - 2 * cov[idx][nxt];
      const diffSd = Math.sqrt(Math.max(diffVar, 1e-12));
      probBeatsNext = normalCdf(diffMean / diffSd);
      label = probBeatsNext > 0.8 ? 'clear lead' : 'too close to call';
    }
    return { itemId: items[idx], score: theta[idx], std, probBeatsNext, label };
  });

  return {
    items: ranked,
    nChoices: choices.length,
    nPairs: pairs.length,
    enoughData: choices.length >= PREFERENCE_RANKING_MIN_CHOICES,
    iterations,
  };
}
