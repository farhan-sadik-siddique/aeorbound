import { describe, expect, it } from 'vitest';
import {
  addMonthsIso,
  getReviewMonthStartIso,
  isAgreementDueForReview,
  isInMonthlyReviewWindow,
} from './reviewsLogic';

describe('reviewsLogic', () => {
  it('opens the monthly review window for the last 3 days through day 7 across all month lengths', () => {
    // 28-day February
    expect(isInMonthlyReviewWindow('2026-02-25')).toBe(false);
    expect(isInMonthlyReviewWindow('2026-02-26')).toBe(true);
    expect(isInMonthlyReviewWindow('2026-02-28')).toBe(true);

    // 29-day leap February
    expect(isInMonthlyReviewWindow('2024-02-26')).toBe(false);
    expect(isInMonthlyReviewWindow('2024-02-27')).toBe(true);
    expect(isInMonthlyReviewWindow('2024-02-29')).toBe(true);

    // 30-day April
    expect(isInMonthlyReviewWindow('2026-04-27')).toBe(false);
    expect(isInMonthlyReviewWindow('2026-04-28')).toBe(true);
    expect(isInMonthlyReviewWindow('2026-04-30')).toBe(true);

    // 31-day December and January rollover
    expect(isInMonthlyReviewWindow('2026-12-28')).toBe(false);
    expect(isInMonthlyReviewWindow('2026-12-29')).toBe(true);
    expect(isInMonthlyReviewWindow('2026-12-31')).toBe(true);
    expect(isInMonthlyReviewWindow('2027-01-01')).toBe(true);
    expect(isInMonthlyReviewWindow('2027-01-07')).toBe(true);
    expect(isInMonthlyReviewWindow('2027-01-08')).toBe(false);
  });

  it('resolves days 1 through 7 to the previous month including year rollover', () => {
    expect(getReviewMonthStartIso('2026-12-29')).toBe('2026-12-01');
    expect(getReviewMonthStartIso('2027-01-01')).toBe('2026-12-01');
    expect(getReviewMonthStartIso('2027-01-07')).toBe('2026-12-01');
    expect(getReviewMonthStartIso('2027-01-08')).toBe('2027-01-01');
    expect(getReviewMonthStartIso('2026-03-03')).toBe('2026-02-01');
  });

  it('marks only active agreements with review_on <= today as due for review', () => {
    expect(isAgreementDueForReview('2026-12-20', '2026-12-20', 'active')).toBe(true);
    expect(isAgreementDueForReview('2026-12-19', '2026-12-20', 'active')).toBe(true);
    expect(isAgreementDueForReview('2026-12-21', '2026-12-20', 'active')).toBe(false);
    expect(isAgreementDueForReview('2026-12-01', '2026-12-20', 'draft')).toBe(false);
    expect(isAgreementDueForReview('2026-12-01', '2026-12-20', 'retired')).toBe(false);
    expect(isAgreementDueForReview('2026-12-01', '2026-12-20', 'reviewed')).toBe(false);
  });

  it('clamps month additions to the target month end', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsIso('2026-12-15', 2)).toBe('2027-02-15');
  });
});
