import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  HLC_MAX_SKEW_MS,
  applyBucketOps,
  compareHlc,
  formatHlc,
  fractionalIndexBetween,
  hlcReceive,
  hlcTick,
  isBucketItemVisible,
  mergeBucketItem,
  mergeBucketStates,
  parseHlc,
  type BucketCrdtItem,
} from './index';

const arbHlc = fc
  .record({
    wallMs: fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
    counter: fc.integer({ min: 0, max: 500 }),
    nodeId: fc.constantFrom('dev_a', 'dev_b', 'dev_c'),
  })
  .map((r) => formatHlc(r.wallMs, r.counter, r.nodeId));

const arbItem = (id = 'item-1'): fc.Arbitrary<BucketCrdtItem> =>
  fc.record({
    id: fc.constant(id),
    title: fc.string({ minLength: 1, maxLength: 40 }),
    title_hlc: arbHlc,
    notes: fc.option(fc.string({ maxLength: 80 }), { nil: null }),
    notes_hlc: arbHlc,
    status: fc.constantFrom('open' as const, 'done' as const),
    status_hlc: arbHlc,
    position_key: fc.stringMatching(/^[0-9a-z]{1,8}$/),
    position_hlc: arbHlc,
    added_hlc: arbHlc,
    deleted_hlc: fc.option(arbHlc, { nil: null }),
  });

describe('Bucket List CRDT property tests (Task 2.6.2)', () => {
  it('keeps HLC monotonic on tick and bounded against extreme remote clock skew', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.constantFrom('a', 'b'),
        (nowMs, skewAhead, node) => {
          const t1 = hlcTick(null, nowMs, node);
          const t2 = hlcTick(t1, nowMs - 5_000, node);
          expect(compareHlc(t2, t1)).toBeGreaterThan(0);

          const skewedRemote = formatHlc(nowMs + skewAhead + HLC_MAX_SKEW_MS, 5, 'peer');
          const recv = hlcReceive(t2, skewedRemote, nowMs, node);
          expect(compareHlc(recv, t2)).toBeGreaterThan(0);
          expect(parseHlc(recv).wallMs).toBeLessThanOrEqual(nowMs + HLC_MAX_SKEW_MS);
        }
      )
    );
  });

  it('generates strictly ordered fractional indices between arbitrary valid pairs', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[1-9a-z]{1,6}$/),
        fc.stringMatching(/^[1-9a-z]{1,6}$/),
        (s1, s2) => {
          if (s1 === s2) return;
          const [lo, hi] = s1 < s2 ? [s1, s2] : [s2, s1];
          const mid = fractionalIndexBetween(lo, hi);
          expect(lo < mid).toBe(true);
          expect(mid < hi).toBe(true);
        }
      )
    );

    const k1 = fractionalIndexBetween(null, null);
    const k2 = fractionalIndexBetween(k1, null);
    const kMid = fractionalIndexBetween(k1, k2);
    expect(k1 < kMid).toBe(true);
    expect(kMid < k2).toBe(true);
  });

  it('satisfies commutativity, associativity, and idempotency for item merges', () => {
    fc.assert(
      fc.property(arbItem('x'), arbItem('x'), arbItem('x'), (a, b, c) => {
        expect(mergeBucketItem(a, a)).toEqual(a);
        expect(mergeBucketItem(a, b)).toEqual(mergeBucketItem(b, a));
        expect(mergeBucketItem(mergeBucketItem(a, b), c)).toEqual(
          mergeBucketItem(a, mergeBucketItem(b, c))
        );
      })
    );
  });

  it('converges replicas under random op orders, duplicates, and delays', () => {
    const arbOps = fc.array(
      fc.constantFrom('i1', 'i2', 'i3').chain((id) => arbItem(id)),
      { minLength: 1, maxLength: 20 }
    );

    fc.assert(
      fc.property(
        arbOps,
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 25, maxLength: 25 }),
        (ops, swapIndices) => {
          const replicaA = applyBucketOps({}, ops);

          // Shuffle and duplicate ops for replica B.
          const shuffled = [...ops];
          for (let i = shuffled.length - 1; i > 0; i -= 1) {
            const j = swapIndices[i % swapIndices.length] % (i + 1);
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          const duplicated = [...shuffled, ...shuffled.slice(0, Math.ceil(shuffled.length / 2))];
          const replicaB = applyBucketOps({}, duplicated);

          expect(replicaA).toEqual(replicaB);
          expect(mergeBucketStates(replicaA, replicaB)).toEqual(replicaA);
        }
      )
    );
  });

  it('implements add-wins semantics when add and delete occur concurrently at equal HLC', () => {
    const t = formatHlc(1_700_000_000_000, 1, 'a');
    const added: BucketCrdtItem = {
      id: 'item-aw',
      title: 'Visit Sylhet',
      title_hlc: t,
      notes: null,
      notes_hlc: t,
      status: 'open',
      status_hlc: t,
      position_key: 'i',
      position_hlc: t,
      added_hlc: t,
      deleted_hlc: null,
    };
    const deleted: BucketCrdtItem = { ...added, deleted_hlc: t };
    expect(isBucketItemVisible(mergeBucketItem(added, deleted))).toBe(true);

    const laterDelete: BucketCrdtItem = {
      ...added,
      deleted_hlc: hlcTick(t, 1_700_000_000_000, 'b'),
    };
    expect(isBucketItemVisible(mergeBucketItem(added, laterDelete))).toBe(false);
  });
});
