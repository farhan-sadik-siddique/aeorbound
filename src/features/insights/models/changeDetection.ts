import thresholds from '../../../../shared/thresholds.json';

export interface ChangeDetectionOutput {
  detectedIndices: number[];
  cpProbabilities: number[];
  latestShiftPoints: number | null;
  latestWindowDays: number;
  enoughData: boolean;
  statement: string;
}

export const CHANGE_DETECTION_MIN_DAYS = thresholds.change_detection.min_pulse_days;

function logGamma(z: number): number {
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

function studentTLogPdf(x: number, df: number, loc: number, scale: number): number {
  const s = Math.max(scale, 1e-6);
  const z = (x - loc) / s;
  const c =
    logGamma(0.5 * (df + 1)) - logGamma(0.5 * df) - 0.5 * Math.log(df * Math.PI);
  return c - Math.log(s) - 0.5 * (df + 1) * Math.log1p((z * z) / df);
}

function describeChange(
  series: ReadonlyArray<number>,
  detectedIndices: ReadonlyArray<number>,
  metricLabel: string
): [number | null, number, string] {
  const n = series.length;
  if (n < 14 || detectedIndices.length === 0) {
    return [null, 0, `No sustained shift detected in your recent ${metricLabel} ratings.`];
  }
  const lastCp = detectedIndices[detectedIndices.length - 1];
  if (lastCp < 5 || n - lastCp < 5) {
    return [null, 0, `No sustained shift detected in your recent ${metricLabel} ratings.`];
  }
  const before = series.slice(Math.max(0, lastCp - 28), lastCp);
  const after = series.slice(lastCp);
  if (before.length < 5 || after.length < 5) {
    return [null, 0, `No sustained shift detected in your recent ${metricLabel} ratings.`];
  }
  const meanB = before.reduce((a, b) => a + b, 0) / before.length;
  const meanA = after.reduce((a, b) => a + b, 0) / after.length;
  const diff = meanA - meanB;
  if (Math.abs(diff) < 0.5) {
    return [null, 0, `No sustained shift detected in your recent ${metricLabel} ratings.`];
  }
  const direction = diff > 0 ? 'higher' : 'lower';
  const mag = Math.abs(diff).toFixed(1);
  const daysAfter = after.length;
  return [
    diff,
    daysAfter,
    `Your ${metricLabel} has averaged about ${mag} points ${direction} over the last ${daysAfter} days than before.`,
  ];
}

/**
 * TypeScript twin of ml/models/change_detection/model.py (BOCPD with NIG prior).
 * Strictly neutral, descriptive wording with no diagnosis, labels, or advice.
 */
export function bocpdDetect(
  series: ReadonlyArray<number>,
  options: {
    metricLabel?: string;
    hazardLambda?: number;
    cpProbThreshold?: number;
    mu0?: number;
    kappa0?: number;
    alpha0?: number;
    beta0?: number;
    minRunBeforeAlert?: number;
    cooldownDays?: number;
  } = {}
): ChangeDetectionOutput {
  const metricLabel = options.metricLabel ?? 'energy';
  const hazardLambda = options.hazardLambda ?? 120;
  const cpProbThreshold = options.cpProbThreshold ?? 0.25;
  const mu0 = options.mu0 ?? 5.5;
  const kappa0 = options.kappa0 ?? 1.0;
  const alpha0 = options.alpha0 ?? 2.0;
  const beta0 = options.beta0 ?? 2.5;
  const minRunBeforeAlert = options.minRunBeforeAlert ?? 10;
  const cooldownDays = options.cooldownDays ?? 14;

  if (series.length === 0) {
    return {
      detectedIndices: [],
      cpProbabilities: [],
      latestShiftPoints: null,
      latestWindowDays: 0,
      enoughData: false,
      statement: 'Not enough data yet.',
    };
  }

  const h = 1 / Math.max(hazardLambda, 2);
  const logH = Math.log(h);
  const log1mH = Math.log(1 - h);

  let mu: number[] = [mu0];
  let kappa: number[] = [kappa0];
  let alpha: number[] = [alpha0];
  let beta: number[] = [beta0];
  let logR: number[] = [0];

  const cpProbabilities: number[] = [];
  const detectedIndices: number[] = [];
  let lastAlert = -cooldownDays - 1;

  for (let t = 0; t < series.length; t++) {
    const x = series[t];
    const m = mu.length;
    const logPred = new Array<number>(m);
    let maxLp = -Infinity;
    for (let i = 0; i < m; i++) {
      const df = 2 * alpha[i];
      const scale = Math.sqrt((beta[i] * (kappa[i] + 1)) / (alpha[i] * kappa[i]));
      const lp = studentTLogPdf(x, df, mu[i], scale);
      logPred[i] = lp;
      const joint = logR[i] + lp;
      if (joint > maxLp) maxLp = joint;
    }

    const logGrowth = new Array<number>(m);
    let cpSum = 0;
    for (let i = 0; i < m; i++) {
      const joint = logR[i] + logPred[i];
      logGrowth[i] = joint + log1mH;
      cpSum += Math.exp(joint - maxLp);
    }
    const logCp = maxLp + Math.log(Math.max(cpSum, 1e-300)) + logH;
    const newLogR = [logCp, ...logGrowth];

    let maxNew = -Infinity;
    for (let i = 0; i < newLogR.length; i++) {
      if (newLogR[i] > maxNew) maxNew = newLogR[i];
    }
    let sumExp = 0;
    for (let i = 0; i < newLogR.length; i++) sumExp += Math.exp(newLogR[i] - maxNew);
    const norm = maxNew + Math.log(sumExp);
    logR = newLogR.map((v) => v - norm);

    let shortMass = 0;
    const top = Math.min(6, logR.length);
    for (let i = 0; i < top; i++) shortMass += Math.exp(logR[i]);
    cpProbabilities.push(shortMass);

    if (
      t >= minRunBeforeAlert &&
      shortMass >= cpProbThreshold &&
      t - lastAlert >= cooldownDays
    ) {
      detectedIndices.push(t);
      lastAlert = t;
    }

    const newMu = [mu0];
    const newKappa = [kappa0];
    const newAlpha = [alpha0];
    const newBeta = [beta0];
    for (let i = 0; i < m; i++) {
      const kn = kappa[i] + 1;
      const mn = (kappa[i] * mu[i] + x) / kn;
      const an = alpha[i] + 0.5;
      const bn = beta[i] + (kappa[i] * (x - mu[i]) ** 2) / (2 * kn);
      newMu.push(mn);
      newKappa.push(kn);
      newAlpha.push(an);
      newBeta.push(bn);
    }
    mu = newMu;
    kappa = newKappa;
    alpha = newAlpha;
    beta = newBeta;
  }

  const [shift, windowDays, statement] = describeChange(series, detectedIndices, metricLabel);
  return {
    detectedIndices,
    cpProbabilities,
    latestShiftPoints: shift,
    latestWindowDays: windowDays,
    enoughData: series.length >= CHANGE_DETECTION_MIN_DAYS,
    statement,
  };
}
