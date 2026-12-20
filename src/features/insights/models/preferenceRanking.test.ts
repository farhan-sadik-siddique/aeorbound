import { describe, expect, it } from 'vitest';
import parity from '../../../../shared/parity/preference_ranking.json';
import { fitBradleyTerry } from './preferenceRanking';

describe('preferenceRanking parity with Python reference', () => {
  it('matches scores, stds, ordering probabilities, and labels across golden cases', () => {
    for (const c of parity.cases) {
      const out = fitBradleyTerry(c.choices, { priorStd: parity.prior_std });
      expect(out.items).toHaveLength(c.items.length);
      for (let i = 0; i < out.items.length; i++) {
        expect(out.items[i].itemId).toBe(c.items[i].item_id);
        expect(Math.abs(out.items[i].score - c.items[i].score)).toBeLessThanOrEqual(
          parity.score_tolerance
        );
        expect(Math.abs(out.items[i].std - c.items[i].std)).toBeLessThanOrEqual(
          parity.score_tolerance
        );
        if (c.items[i].prob_beats_next === null) {
          expect(out.items[i].probBeatsNext).toBeNull();
          expect(out.items[i].label).toBeNull();
        } else {
          expect(
            Math.abs((out.items[i].probBeatsNext ?? 0) - (c.items[i].prob_beats_next ?? 0))
          ).toBeLessThanOrEqual(parity.prob_tolerance);
          expect(out.items[i].label).toBe(c.items[i].label);
        }
      }
    }
  });
});
