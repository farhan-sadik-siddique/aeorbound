import priorsConfig from '../../../../shared/priors/cycle_forecast.json';
import thresholds from '../../../../shared/thresholds.json';

export interface CycleForecastOutput {
  observedCycles: number;
  enoughData: boolean;
  medianDays: number;
  low80Days: number;
  high80Days: number;
  posteriorMeanMu: number;
  posteriorMeanSigma: number;
  nextStartLowIso: string | null;
  nextStartHighIso: string | null;
}

export const CYCLE_FORECAST_MIN_CYCLES = thresholds.cycle_forecast.min_cycles;
export const CYCLE_FORECAST_DISCLAIMER =
  'This is an estimate. It is not contraception, fertility advice or a diagnosis.';

function logGamma(z: number): number {
  // Lanczos approximation (g=7, n=9), accurate to < 1e-13 across positive reals.
  const coefs = [
    0.9999999999998099,
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.984369578019572e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  let x = coefs[0];
  const t = z - 1;
  for (let i = 1; i < coefs.length; i++) {
    x += coefs[i] / (t + i);
  }
  const w = t + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (t + 0.5) * Math.log(w) - w + Math.log(x);
}

function normalLogPdf(x: number, mean: number, sd: number): number {
  const z = (x - mean) / sd;
  return -0.5 * Math.log(2 * Math.PI) - Math.log(sd) - 0.5 * z * z;
}

function studentTLogPdf(x: number, mu: number, sigma: number, nu: number): number {
  const z = (x - mu) / sigma;
  const c =
    logGamma(0.5 * (nu + 1)) - logGamma(0.5 * nu) - 0.5 * Math.log(nu * Math.PI);
  return c - Math.log(sigma) - 0.5 * (nu + 1) * Math.log1p((z * z) / nu);
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-12;
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function studentTCdf(z: number, nu: number): number {
  const x = nu / (nu + z * z);
  const ib = 0.5 * regularizedIncompleteBeta(0.5 * nu, 0.5, x);
  return z >= 0 ? 1 - ib : ib;
}

function linspace(min: number, max: number, steps: number): number[] {
  if (steps <= 1) return [min];
  const step = (max - min) / (steps - 1);
  return Array.from({ length: steps }, (_, i) => min + i * step);
}

function interp1d(targetY: number, ys: ReadonlyArray<number>, xs: ReadonlyArray<number>): number {
  if (targetY <= ys[0]) return xs[0];
  const last = ys.length - 1;
  if (targetY >= ys[last]) return xs[last];
  for (let i = 0; i < last; i++) {
    if (targetY >= ys[i] && targetY <= ys[i + 1]) {
      const span = ys[i + 1] - ys[i];
      if (span <= 0) return xs[i];
      const frac = (targetY - ys[i]) / span;
      return xs[i] + frac * (xs[i + 1] - xs[i]);
    }
  }
  return xs[last];
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(
    dt.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * TypeScript twin of ml/models/cycle_forecast/model.py (fit_grid_posterior).
 * Reads published population priors directly from shared/priors/cycle_forecast.json.
 */
export function fitCycleForecast(
  lengths: ReadonlyArray<number>,
  lastStartIso: string | null = null
): CycleForecastOutput {
  const p = priorsConfig.priors;
  const g = priorsConfig.grid;
  const f = priorsConfig.forecast;

  const muGrid = linspace(g.mu_min, g.mu_max, g.mu_steps);
  const lsGrid = linspace(g.log_sigma_min, g.log_sigma_max, g.log_sigma_steps);
  const sigGrid = lsGrid.map((ls) => Math.exp(ls));
  const nu = p.student_t_df;

  const logPriorMu = muGrid.map((mu) => normalLogPdf(mu, p.mu_mean, p.mu_sd));
  const logPriorLs = lsGrid.map((ls) => normalLogPdf(ls, p.log_sigma_mean, p.log_sigma_sd));

  const nMu = muGrid.length;
  const nLs = lsGrid.length;
  const logPost = new Float64Array(nMu * nLs);

  let maxLog = -Infinity;
  for (let i = 0; i < nMu; i++) {
    const mu = muGrid[i];
    const lpMu = logPriorMu[i];
    for (let j = 0; j < nLs; j++) {
      let lp = lpMu + logPriorLs[j];
      const sig = sigGrid[j];
      for (let k = 0; k < lengths.length; k++) {
        lp += studentTLogPdf(lengths[k], mu, sig, nu);
      }
      logPost[i * nLs + j] = lp;
      if (lp > maxLog) maxLog = lp;
    }
  }

  const weights = new Float64Array(nMu * nLs);
  let sumW = 0;
  for (let idx = 0; idx < logPost.length; idx++) {
    const w = Math.exp(logPost[idx] - maxLog);
    weights[idx] = w;
    sumW += w;
  }

  let postMeanMu = 0;
  let postMeanSigma = 0;
  const activeMu: number[] = [];
  const activeSig: number[] = [];
  const activeW: number[] = [];
  let keptSum = 0;

  for (let i = 0; i < nMu; i++) {
    for (let j = 0; j < nLs; j++) {
      const w = weights[i * nLs + j] / sumW;
      postMeanMu += w * muGrid[i];
      postMeanSigma += w * sigGrid[j];
      if (w > 1e-10) {
        activeMu.push(muGrid[i]);
        activeSig.push(sigGrid[j]);
        activeW.push(w);
        keptSum += w;
      }
    }
  }
  for (let i = 0; i < activeW.length; i++) activeW[i] /= keptSum;

  const yGrid = linspace(f.min_day, f.max_day, 225);
  const predCdf = yGrid.map((y) => {
    let acc = 0;
    for (let i = 0; i < activeW.length; i++) {
      acc += activeW[i] * studentTCdf((y - activeMu[i]) / activeSig[i], nu);
    }
    return acc;
  });

  const alpha = (1 - f.interval_mass) / 2;
  const low80Days = interp1d(alpha, predCdf, yGrid);
  const medianDays = interp1d(0.5, predCdf, yGrid);
  const high80Days = interp1d(1 - alpha, predCdf, yGrid);

  const validIso = lastStartIso !== null && /^\d{4}-\d{2}-\d{2}$/.test(lastStartIso);
  const nextStartLowIso = validIso ? addDaysIso(lastStartIso, Math.floor(low80Days)) : null;
  const nextStartHighIso = validIso ? addDaysIso(lastStartIso, Math.ceil(high80Days)) : null;

  return {
    observedCycles: lengths.length,
    enoughData: lengths.length >= CYCLE_FORECAST_MIN_CYCLES,
    medianDays,
    low80Days,
    high80Days,
    posteriorMeanMu: postMeanMu,
    posteriorMeanSigma: postMeanSigma,
    nextStartLowIso,
    nextStartHighIso,
  };
}
