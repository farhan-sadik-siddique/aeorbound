import thresholds from '../../../../shared/thresholds.json';

export const DEFAULT_HALF_LIFE_GRID_DAYS: ReadonlyArray<number> = Array.from(
  { length: 41 },
  (_, i) => Number(Math.pow(180, i / 40).toFixed(4))
);

export const ATTUNEMENT_SCHEDULE_MIN_GUESSES = thresholds.attunement_schedule.min_guesses;

export interface AttunementScheduleOutput {
  posteriorMeanH: number;
  posteriorMedianH: number;
  nextIntervalDays: number;
  targetRetention: number;
}

export function recallProbability(
  elapsedDays: number,
  halfLifeDays: number,
  guessProb = 0.25,
  slipProb = 0.05
): number {
  const baseRecall = Math.pow(2, -Math.max(0, elapsedDays) / Math.max(halfLifeDays, 1e-6));
  return guessProb + (1 - slipProb - guessProb) * baseRecall;
}

/**
 * TypeScript twin of ml/models/attunement_schedule/model.py (fit_half_life_posterior).
 * Log-normal prior on half-life h (mean ln(10), sd 1.0) is an explicit design choice.
 */
export function fitHalfLifePosterior(
  observations: ReadonlyArray<{ elapsedDays: number; correct: boolean }>,
  options: {
    targetRetention?: number;
    maxIntervalDays?: number;
    guessProb?: number;
    slipProb?: number;
    logHMean?: number;
    logHSd?: number;
    grid?: ReadonlyArray<number>;
  } = {}
): AttunementScheduleOutput {
  const targetRetention = options.targetRetention ?? 0.8;
  const maxIntervalDays = options.maxIntervalDays ?? 180;
  const guessProb = options.guessProb ?? 0.25;
  const slipProb = options.slipProb ?? 0.05;
  const logHMean = options.logHMean ?? Math.log(10);
  const logHSd = options.logHSd ?? 1.0;
  const grid = options.grid ?? DEFAULT_HALF_LIFE_GRID_DAYS;

  const logPost = grid.map((h) => {
    const z = (Math.log(h) - logHMean) / logHSd;
    return -0.5 * z * z;
  });

  for (const obs of observations) {
    for (let i = 0; i < grid.length; i++) {
      const pRaw = recallProbability(obs.elapsedDays, grid[i], guessProb, slipProb);
      const p = Math.min(1 - 1e-6, Math.max(1e-6, pRaw));
      logPost[i] += Math.log(obs.correct ? p : 1 - p);
    }
  }

  let maxLp = -Infinity;
  for (let i = 0; i < logPost.length; i++) {
    if (logPost[i] > maxLp) maxLp = logPost[i];
  }
  const exps = logPost.map((lp) => Math.exp(lp - maxLp));
  const sumW = exps.reduce((a, b) => a + b, 0);
  const weights = exps.map((e) => e / sumW);

  let meanH = 0;
  let cdf = 0;
  let medH = grid[grid.length - 1];
  let foundMed = false;
  for (let i = 0; i < grid.length; i++) {
    meanH += weights[i] * grid[i];
    cdf += weights[i];
    if (!foundMed && cdf >= 0.5) {
      medH = grid[i];
      foundMed = true;
    }
  }

  let nextIntervalDays = 1;
  for (let d = 1; d <= maxIntervalDays; d++) {
    let expRecall = 0;
    for (let i = 0; i < grid.length; i++) {
      expRecall += weights[i] * Math.pow(2, -d / grid[i]);
    }
    if (expRecall >= targetRetention) {
      nextIntervalDays = d;
    } else {
      break;
    }
  }

  return {
    posteriorMeanH: meanH,
    posteriorMedianH: medH,
    nextIntervalDays,
    targetRetention,
  };
}
