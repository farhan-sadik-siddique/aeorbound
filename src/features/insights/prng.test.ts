import { describe, expect, it } from 'vitest';
import golden from '../../../shared/parity/prng_golden.json';
import { PCG32 } from './prng';

describe('PCG32 parity with Python reference', () => {
  it('matches every uint32, float, normal, and shuffle case in prng_golden.json', () => {
    for (const c of golden.cases) {
      const rng = new PCG32(c.seed, c.seq);
      const uints = Array.from({ length: c.uint32.length }, () => rng.nextUint32());
      expect(uints).toEqual(c.uint32);

      const floats = Array.from({ length: c.floats.length }, () => rng.nextFloat());
      expect(floats).toEqual(c.floats);

      const normals = Array.from({ length: c.normals.length }, () => rng.nextNormal());
      for (let i = 0; i < normals.length; i++) {
        expect(Math.abs(normals[i] - c.normals[i])).toBeLessThanOrEqual(golden.normal_tolerance);
      }

      const items = Array.from({ length: 12 }, (_, idx) => idx);
      expect(rng.shuffle(items)).toEqual(c.shuffled_12);
    }
  });
});
