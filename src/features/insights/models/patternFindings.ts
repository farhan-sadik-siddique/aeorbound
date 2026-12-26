import hypothesesConfig from '../../../../shared/hypotheses.json';
import thresholds from '../../../../shared/thresholds.json';
import { PCG32 } from '../prng';

export const PATTERN_FINDINGS_MIN_DAYS = thresholds.pattern_findings.min_pulse_days;

export type PatternStatus =
  | 'clear pattern'
  | 'possible, not conclusive'
  | 'no pattern found'
  | 'not enough data';

export interface HypothesisDatasetInput {
  allowed: boolean;
  x?: ReadonlyArray<number>;
  y?: ReadonlyArray<number>;
  values?: ReadonlyArray<number>;
  mask_a?: ReadonlyArray<boolean>;
  completed_cycles?: number;
}

export interface FindingResult {
  hypothesisId: string;
  title: string;
  status: PatternStatus;
  effect: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  pRaw: number | null;
  pAdj: number | null;
  nObs: number;
  statement: string;
}

export function pearsonR(x: ReadonlyArray<number>, y: ReadonlyArray<number>): number {
  const n = x.length;
  if (n < 2 || n !== y.length) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  if (denom <= 1e-12) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

export function cohensD(
  groupA: ReadonlyArray<number>,
  groupB: ReadonlyArray<number>
): number {
  const na = groupA.length;
  const nb = groupB.length;
  if (na < 2 || nb < 2) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < na; i++) ma += groupA[i];
  for (let i = 0; i < nb; i++) mb += groupB[i];
  ma /= na;
  mb /= nb;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < na; i++) va += (groupA[i] - ma) ** 2;
  for (let i = 0; i < nb; i++) vb += (groupB[i] - mb) ** 2;
  va /= na - 1;
  vb /= nb - 1;
  const pooledVar = ((na - 1) * va + (nb - 1) * vb) / Math.max(na + nb - 2, 1);
  const pooledSd = Math.sqrt(Math.max(pooledVar, 1e-12));
  if (pooledSd <= 1e-6) return 0;
  return (ma - mb) / pooledSd;
}

function groupEffectFromMask(
  values: ReadonlyArray<number>,
  maskA: ReadonlyArray<boolean>
): number {
  const ga: number[] = [];
  const gb: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (maskA[i]) ga.push(values[i]);
    else gb.push(values[i]);
  }
  return cohensD(ga, gb);
}

function permuteBlock7d(
  y: ReadonlyArray<number>,
  rng: PCG32,
  blockDays = 7
): number[] {
  const n = y.length;
  const blocks: number[][] = [];
  for (let i = 0; i < n; i += blockDays) {
    blocks.push(y.slice(i, i + blockDays));
  }
  const shuffled = rng.shuffle(blocks);
  const out: number[] = [];
  for (const blk of shuffled) {
    for (let i = 0; i < blk.length; i++) out.push(blk[i]);
  }
  return out.slice(0, n);
}

function circularShift<T>(seq: ReadonlyArray<T>, shift: number): T[] {
  const n = seq.length;
  if (n === 0) return [];
  const s = ((shift % n) + n) % n;
  return [...seq.slice(s), ...seq.slice(0, s)];
}

export function benjaminiHochberg(pValues: ReadonlyArray<number>): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => {
    if (pValues[a] !== pValues[b]) return pValues[a] - pValues[b];
    return a - b;
  });
  const adj = new Array<number>(m).fill(1);
  let runningMin = 1;
  for (let rankIdx = m - 1; rankIdx >= 0; rankIdx--) {
    const origIdx = order[rankIdx];
    const rank = rankIdx + 1;
    const candidate = Math.min(1, (pValues[origIdx] * m) / rank);
    runningMin = Math.min(runningMin, candidate);
    adj[origIdx] = runningMin;
  }
  return adj;
}

function quantileLinear(sortedVals: ReadonlyArray<number>, q: number): number {
  if (sortedVals.length === 0) return 0;
  const pos = q * (sortedVals.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedVals[lo];
  const frac = pos - lo;
  return sortedVals[lo] + frac * (sortedVals[hi] - sortedVals[lo]);
}

function evaluatePaired(
  x: ReadonlyArray<number>,
  y: ReadonlyArray<number>,
  method: string,
  rng: PCG32,
  permutations: number,
  bootstrapResamples: number,
  blockDays: number
): [number, number, number, number] {
  const n = x.length;
  const obs = pearsonR(x, y);
  const absObs = Math.abs(obs);

  let exceed = 0;
  for (let p = 0; p < permutations; p++) {
    const yPerm =
      method === 'circular_shift'
        ? circularShift(y, rng.nextInt(n))
        : permuteBlock7d(y, rng, blockDays);
    if (Math.abs(pearsonR(x, yPerm)) >= absObs - 1e-12) exceed++;
  }
  const pRaw = (exceed + 1) / (permutations + 1);

  const boots: number[] = [];
  for (let b = 0; b < bootstrapResamples; b++) {
    const idxs = rng.sampleIndices(n, n, true);
    const bx = idxs.map((i) => x[i]);
    const by = idxs.map((i) => y[i]);
    boots.push(pearsonR(bx, by));
  }
  boots.sort((a, b) => a - b);
  return [obs, quantileLinear(boots, 0.025), quantileLinear(boots, 0.975), pRaw];
}

function evaluateGroup(
  values: ReadonlyArray<number>,
  maskA: ReadonlyArray<boolean>,
  method: string,
  rng: PCG32,
  permutations: number,
  bootstrapResamples: number,
  blockDays: number
): [number, number, number, number] {
  const n = values.length;
  const obs = groupEffectFromMask(values, maskA);
  const absObs = Math.abs(obs);

  let exceed = 0;
  for (let p = 0; p < permutations; p++) {
    const shifted =
      method === 'circular_shift'
        ? circularShift(values, rng.nextInt(n))
        : permuteBlock7d(values, rng, blockDays);
    if (Math.abs(groupEffectFromMask(shifted, maskA)) >= absObs - 1e-12) exceed++;
  }
  const pRaw = (exceed + 1) / (permutations + 1);

  const ga: number[] = [];
  const gb: number[] = [];
  for (let i = 0; i < n; i++) {
    if (maskA[i]) ga.push(values[i]);
    else gb.push(values[i]);
  }
  const boots: number[] = [];
  for (let b = 0; b < bootstrapResamples; b++) {
    const ia = rng.sampleIndices(ga.length, ga.length, true);
    const ib = rng.sampleIndices(gb.length, gb.length, true);
    boots.push(
      cohensD(
        ia.map((i) => ga[i]),
        ib.map((i) => gb[i])
      )
    );
  }
  boots.sort((a, b) => a - b);
  return [obs, quantileLinear(boots, 0.025), quantileLinear(boots, 0.975), pRaw];
}

/**
 * TypeScript twin of ml/models/pattern_findings/model.py.
 * Exact parity with Python via shared PCG32 PRNG.
 */
export function runPatternFindings(
  datasets: Record<string, HypothesisDatasetInput>,
  options: {
    seed?: number;
    permutations?: number;
    bootstrapResamples?: number;
  } = {}
): FindingResult[] {
  const nPerms = options.permutations ?? hypothesesConfig.permutations;
  const nBoot = options.bootstrapResamples ?? hypothesesConfig.bootstrap_resamples;
  const blockDays = hypothesesConfig.block_days;
  const clearQ = hypothesesConfig.clear_p_adj_threshold;
  const possibleP = hypothesesConfig.possible_p_raw_threshold;
  const minEff = hypothesesConfig.min_effect_for_clear;

  const rng = new PCG32(options.seed ?? 202601);

  interface Prelim {
    id: string;
    title: string;
    wording: { positive: string; negative: string; none: string };
    nObs: number;
    testable: boolean;
    effect: number | null;
    ciLow: number | null;
    ciHigh: number | null;
    pRaw: number | null;
    reason: string;
  }

  const prelim: Prelim[] = [];
  const testableIndices: number[] = [];

  for (const h of hypothesesConfig.hypotheses) {
    const data = datasets[h.id];
    if (!data || !data.allowed) {
      prelim.push({
        id: h.id,
        title: h.title,
        wording: h.wording,
        nObs: 0,
        testable: false,
        effect: null,
        ciLow: null,
        ciHigh: null,
        pRaw: null,
        reason: 'Not enough data.',
      });
      continue;
    }

    if (h.metric === 'pearson_r') {
      const xs = data.x ?? [];
      const ys = data.y ?? [];
      if (xs.length < h.min_days || xs.length !== ys.length) {
        const count = Math.min(xs.length, ys.length);
        prelim.push({
          id: h.id,
          title: h.title,
          wording: h.wording,
          nObs: count,
          testable: false,
          effect: null,
          ciLow: null,
          ciHigh: null,
          pRaw: null,
          reason: `Not enough data yet (needs ${h.min_days} days, currently ${count}).`,
        });
        continue;
      }
      const [eff, lo, hi, pRaw] = evaluatePaired(
        xs,
        ys,
        h.permutation_method,
        rng,
        nPerms,
        nBoot,
        blockDays
      );
      testableIndices.push(prelim.length);
      prelim.push({
        id: h.id,
        title: h.title,
        wording: h.wording,
        nObs: xs.length,
        testable: true,
        effect: eff,
        ciLow: lo,
        ciHigh: hi,
        pRaw,
        reason: '',
      });
    } else {
      const vals = data.values ?? [];
      const maskA = data.mask_a ?? [];
      const completedCycles = data.completed_cycles ?? 999;
      const minCycles = 'min_cycles' in h ? (h.min_cycles ?? 0) : 0;
      const minGa = 'min_group_a' in h ? (h.min_group_a ?? 2) : 2;
      const minGb = 'min_group_b' in h ? (h.min_group_b ?? 2) : 2;
      let na = 0;
      for (let i = 0; i < maskA.length; i++) if (maskA[i]) na++;
      const nb = maskA.length - na;
      if (
        vals.length < h.min_days ||
        vals.length !== maskA.length ||
        completedCycles < minCycles ||
        na < minGa ||
        nb < minGb
      ) {
        prelim.push({
          id: h.id,
          title: h.title,
          wording: h.wording,
          nObs: vals.length,
          testable: false,
          effect: null,
          ciLow: null,
          ciHigh: null,
          pRaw: null,
          reason: `Not enough data yet (${vals.length} days, groups ${na}/${nb}).`,
        });
        continue;
      }
      const [eff, lo, hi, pRaw] = evaluateGroup(
        vals,
        maskA,
        h.permutation_method,
        rng,
        nPerms,
        nBoot,
        blockDays
      );
      testableIndices.push(prelim.length);
      prelim.push({
        id: h.id,
        title: h.title,
        wording: h.wording,
        nObs: vals.length,
        testable: true,
        effect: eff,
        ciLow: lo,
        ciHigh: hi,
        pRaw,
        reason: '',
      });
    }
  }

  const pAdjList = benjaminiHochberg(testableIndices.map((idx) => prelim[idx].pRaw ?? 1));
  const pAdjByIdx = new Map<number, number>();
  testableIndices.forEach((idx, pos) => pAdjByIdx.set(idx, pAdjList[pos]));

  return prelim.map((row, idx) => {
    if (!row.testable) {
      return {
        hypothesisId: row.id,
        title: row.title,
        status: 'not enough data',
        effect: null,
        ciLow: null,
        ciHigh: null,
        pRaw: null,
        pAdj: null,
        nObs: row.nObs,
        statement: row.reason,
      };
    }

    const eff = row.effect ?? 0;
    const pRaw = row.pRaw ?? 1;
    const pAdj = pAdjByIdx.get(idx) ?? 1;
    if (pAdj <= clearQ && Math.abs(eff) >= minEff) {
      return {
        hypothesisId: row.id,
        title: row.title,
        status: 'clear pattern',
        effect: eff,
        ciLow: row.ciLow,
        ciHigh: row.ciHigh,
        pRaw,
        pAdj,
        nObs: row.nObs,
        statement: eff >= 0 ? row.wording.positive : row.wording.negative,
      };
    }
    if (pRaw <= possibleP) {
      const dir = eff >= 0 ? row.wording.positive : row.wording.negative;
      return {
        hypothesisId: row.id,
        title: row.title,
        status: 'possible, not conclusive',
        effect: eff,
        ciLow: row.ciLow,
        ciHigh: row.ciHigh,
        pRaw,
        pAdj,
        nObs: row.nObs,
        statement: `Possible, not conclusive: ${dir}`,
      };
    }
    return {
      hypothesisId: row.id,
      title: row.title,
      status: 'no pattern found',
      effect: eff,
      ciLow: row.ciLow,
      ciHigh: row.ciHigh,
      pRaw,
      pAdj,
      nObs: row.nObs,
      statement: row.wording.none,
    };
  });
}
