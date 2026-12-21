import { describe, expect, it } from 'vitest';
import { cosineSimilarity } from './hybrid';

function deterministicUnitVector(seed: number, dim = 384): number[] {
  let state = seed >>> 0;
  const raw: number[] = [];
  for (let i = 0; i < dim; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    raw.push((state / 0xffffffff) * 2 - 1);
  }
  const norm = Math.sqrt(raw.reduce((sum, v) => sum + v * v, 0));
  return raw.map((v) => v / Math.max(norm, 1e-12));
}

function quantizeInt8PerRow(vec: ReadonlyArray<number>): number[] {
  const maxAbs = vec.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const scale = maxAbs / 127;
  if (scale <= 1e-12) return vec.map(() => 0);
  return vec.map((v) => Math.round(v / scale) * scale);
}

describe('quantized vs full 384-dim embedding similarity check', () => {
  it('preserves cosine similarity tightly across 20 deterministic unit vectors', () => {
    const sims: number[] = [];
    for (let s = 1; s <= 20; s++) {
      const fp32 = deterministicUnitVector(202625 + s * 97, 384);
      const q8 = quantizeInt8PerRow(fp32);
      sims.push(cosineSimilarity(fp32, q8));
    }
    const mean = sims.reduce((a, b) => a + b, 0) / sims.length;
    const min = Math.min(...sims);
    expect(mean).toBeGreaterThan(0.999);
    expect(min).toBeGreaterThan(0.998);
  });
});
