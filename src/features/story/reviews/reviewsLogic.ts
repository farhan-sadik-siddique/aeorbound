import type { AgreementStatus } from '../../../types/stage23';

export const MAX_MONTHLY_WENT_WELL = 600;
export const MAX_MONTHLY_WAS_HARD = 600;
export const MAX_MONTHLY_INTENTION = 300;
export const MAX_AGREEMENT_TITLE = 120;
export const MAX_AGREEMENT_BODY = 800;

export function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

/**
 * Returns true during the monthly review window: the last 3 days of a month
 * through day 7 of the next month.
 */
export function isInMonthlyReviewWindow(dateIso: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!parts) return false;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const dim = daysInMonth(year, month);
  if (day > dim) return false;
  return day <= 7 || day >= dim - 2;
}

/**
 * Returns the YYYY-MM-01 key for the active monthly review.
 * During days 1 through 7, returns the previous month so the couple finishes
 * last month's review. Otherwise returns the current month.
 */
export function getReviewMonthStartIso(dateIso: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!parts) return `${dateIso.slice(0, 7)}-01`;
  let year = Number(parts[1]);
  let month = Number(parts[2]);
  const day = Number(parts[3]);
  if (day <= 7) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

export function formatMonthLabel(monthStartIso: string): string {
  const parts = /^(\d{4})-(\d{2})/.exec(monthStartIso);
  if (!parts) return monthStartIso;
  const dt = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function isAgreementDueForReview(
  reviewOnIso: string,
  todayIso: string,
  status: AgreementStatus
): boolean {
  return status === 'active' && reviewOnIso <= todayIso;
}

export function addMonthsIso(dateIso: string, monthsToAdd: number): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!parts) return dateIso;
  const year = Number(parts[1]);
  const monthIdx = Number(parts[2]) - 1 + monthsToAdd;
  const day = Number(parts[3]);
  const targetYear = year + Math.floor(monthIdx / 12);
  const targetMonth1 = ((monthIdx % 12) + 12) % 12 + 1;
  const clampedDay = Math.min(day, daysInMonth(targetYear, targetMonth1));
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth1).padStart(2, '0')}-${String(
    clampedDay
  ).padStart(2, '0')}`;
}
