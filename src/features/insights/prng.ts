const MASK_64 = (1n << 64n) - 1n;
const MASK_32 = (1n << 32n) - 1n;
const MULTIPLIER = 6364136223846793005n;

function rotr32(value: bigint, rot: bigint): bigint {
  const v = value & MASK_32;
  const r = rot & 31n;
  if (r === 0n) return v;
  return ((v >> r) | (v << (32n - r))) & MASK_32;
}

/**
 * Deterministic PCG32 (XSH-RR 64/32) PRNG matched bit-for-bit with ml/common/prng.py.
 */
export class PCG32 {
  private state: bigint = 0n;
  private readonly inc: bigint;
  private hasSpare = false;
  private spare = 0;

  constructor(seed: number | bigint, seq: number | bigint = 54n) {
    this.inc = ((BigInt(seq) << 1n) | 1n) & MASK_64;
    this.nextUint32();
    this.state = (this.state + (BigInt(seed) & MASK_64)) & MASK_64;
    this.nextUint32();
  }

  nextUint32(): number {
    const oldstate = this.state;
    this.state = (oldstate * MULTIPLIER + this.inc) & MASK_64;
    const xorshifted = (((oldstate >> 18n) ^ oldstate) >> 27n) & MASK_32;
    const rot = (oldstate >> 59n) & 31n;
    return Number(rotr32(xorshifted, rot));
  }

  /** Uniform float in [0, 1). */
  nextFloat(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Unbiased integer in [0, upperExclusive) matching Python rejection sampling. */
  nextInt(upperExclusive: number): number {
    if (!Number.isInteger(upperExclusive) || upperExclusive <= 0) {
      throw new Error('upperExclusive must be a positive integer');
    }
    const bound = upperExclusive >>> 0;
    const threshold = (0x100000000 - bound) % bound;
    while (true) {
      const r = this.nextUint32();
      if (r >= threshold) {
        return r % bound;
      }
    }
  }

  /** Standard normal sample via Box-Muller transform. */
  nextNormal(): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return this.spare;
    }
    const u1 = Math.max(this.nextFloat(), 1e-12);
    const u2 = this.nextFloat();
    const mag = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    this.spare = mag * Math.sin(angle);
    this.hasSpare = true;
    return mag * Math.cos(angle);
  }

  /** Fisher-Yates shuffle returning a new array. */
  shuffle<T>(items: ReadonlyArray<T>): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  sampleIndices(n: number, k: number, replace = true): number[] {
    if (n <= 0 || k < 0) {
      throw new Error('n must be positive and k non-negative');
    }
    if (replace) {
      const out: number[] = [];
      for (let i = 0; i < k; i++) out.push(this.nextInt(n));
      return out;
    }
    if (k > n) {
      throw new Error('k cannot exceed n when replace is false');
    }
    const indices: number[] = [];
    for (let i = 0; i < n; i++) indices.push(i);
    return this.shuffle(indices).slice(0, k);
  }
}
