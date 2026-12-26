/**
 * Computes human-readable axis ticks using a classic 1-2-5 nice-number step.
 */
export function niceTicks(min: number, max: number, targetCount: number = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  const count = Math.max(2, Math.floor(targetCount));

  if (min === max) {
    const pad = min === 0 ? 1 : Math.abs(min) * 0.2;
    return niceTicks(min - pad, max + pad, count);
  }

  const low = Math.min(min, max);
  const high = Math.max(min, max);
  const rawRange = niceNumber(high - low, false);
  const step = niceNumber(rawRange / (count - 1), true);
  const tickMin = Math.floor(low / step) * step;
  const tickMax = Math.ceil(high / step) * step;

  const ticks: number[] = [];
  for (let v = tickMin; v <= tickMax + step * 0.5; v += step) {
    ticks.push(Number(v.toFixed(10)));
  }
  return ticks;
}

function niceNumber(range: number, round: boolean): number {
  const safeRange = Math.max(range, 1e-9);
  const exponent = Math.floor(Math.log10(safeRange));
  const fraction = safeRange / 10 ** exponent;

  let niceFraction: number;
  if (round) {
    if (fraction < 1.5) niceFraction = 1;
    else if (fraction < 3) niceFraction = 2;
    else if (fraction < 7) niceFraction = 5;
    else niceFraction = 10;
  } else {
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
  }

  return niceFraction * 10 ** exponent;
}
