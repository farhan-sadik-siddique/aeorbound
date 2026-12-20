import { describe, expect, it } from 'vitest';
import { DEFAULT_SPACE_TITLE, displayCoupleTitle } from './coupleTitle';

describe('displayCoupleTitle', () => {
  it('maps the legacy default title to Aeorbound', () => {
    expect(displayCoupleTitle('Our Little Vault')).toBe(DEFAULT_SPACE_TITLE);
    expect(displayCoupleTitle('  Our Little Vault  ')).toBe(DEFAULT_SPACE_TITLE);
  });

  it('falls back to Aeorbound when empty or missing', () => {
    expect(displayCoupleTitle('')).toBe(DEFAULT_SPACE_TITLE);
    expect(displayCoupleTitle(null)).toBe(DEFAULT_SPACE_TITLE);
    expect(displayCoupleTitle(undefined)).toBe(DEFAULT_SPACE_TITLE);
  });

  it('preserves custom couple titles', () => {
    expect(displayCoupleTitle('Farhan & Partner')).toBe('Farhan & Partner');
  });
});
