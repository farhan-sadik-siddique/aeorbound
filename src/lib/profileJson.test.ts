import { describe, expect, it } from 'vitest';
import { knowMeToJson, phasePlaybooksToJson } from './profileJson';

describe('knowMeToJson', () => {
  it('keeps defined string fields and omits undefined fields', () => {
    expect(
      knowMeToJson({
        favorite_food: 'Kacchi',
        coffee_order: '',
        ring_size: undefined,
      })
    ).toEqual({
      favorite_food: 'Kacchi',
      coffee_order: '',
    });
  });

  it('returns an empty object for empty input', () => {
    expect(knowMeToJson({})).toEqual({});
  });
});

describe('phasePlaybooksToJson', () => {
  it('keeps valid phase entries and omits undefined phases', () => {
    expect(
      phasePlaybooksToJson({
        menstrual: {
          vibe: 'Rest',
          cravings: 'Warm tea',
          helps: 'Heating pad',
          avoid: 'Rushing',
        },
        follicular: undefined,
      })
    ).toEqual({
      menstrual: {
        vibe: 'Rest',
        cravings: 'Warm tea',
        helps: 'Heating pad',
        avoid: 'Rushing',
      },
    });
  });

  it('returns an empty object for empty input', () => {
    expect(phasePlaybooksToJson({})).toEqual({});
  });
});
