/**
 * Base-36 fractional indexing strings for CRDT ordering.
 * Guarantees prev < mid < next for any two valid strings prev < next.
 */

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

function digitValue(ch: string): number {
  const idx = DIGITS.indexOf(ch);
  if (idx === -1) throw new Error(`Invalid fractional index character: "${ch}"`);
  return idx;
}

function midpoint(prev: string, next: string): string {
  let i = 0;
  let prefix = '';

  while (true) {
    const lo = i < prev.length ? digitValue(prev[i]) : 0;
    const hi = i < next.length ? digitValue(next[i]) : BASE;

    if (lo === hi) {
      prefix += DIGITS[lo];
      i += 1;
      continue;
    }

    if (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      return prefix + DIGITS[mid];
    }

    // Gap is 1: keep lower digit and recurse against unbounded upper side.
    prefix += DIGITS[lo];
    const prevTail = prev.slice(i + 1);
    return prefix + midpoint(prevTail, '');
  }
}

export function fractionalIndexBetween(prev: string | null, next: string | null): string {
  const a = prev ?? '';
  const b = next ?? '';
  if (a && b && a >= b) {
    throw new Error(`fractionalIndexBetween requires prev < next (got "${a}" >= "${b}")`);
  }
  return midpoint(a, b);
}

export function sortByPositionKey<T extends { id: string; position_key: string }>(
  items: ReadonlyArray<T>
): T[] {
  return [...items].sort((a, b) => {
    if (a.position_key !== b.position_key) {
      return a.position_key < b.position_key ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
