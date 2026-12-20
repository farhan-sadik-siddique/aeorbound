import { diffCalendarDays } from '../../lib/dates';

export const SUPPORTED_CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'JPY', 'INR'] as const;

export function getCurrencyDigits(currency: string): number {
  try {
    const resolved = new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
    }).resolvedOptions();
    return resolved.maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * Parses a decimal money string into integer minor units using string arithmetic
 * so binary floating-point rounding never corrupts values (e.g., "19.99" -> 1999).
 */
export function parseMoneyToMinor(
  input: string,
  currency: string,
  options: { allowNegative?: boolean } = {}
): number | null {
  const cleaned = input.trim().replace(/,/g, '');
  if (!cleaned) return null;

  const isNegative = cleaned.startsWith('-');
  if (isNegative && !options.allowNegative) return null;

  const unsigned = isNegative || cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  if (!/^\d+(?:\.\d+)?$/.test(unsigned)) return null;

  const digits = getCurrencyDigits(currency);
  const [wholePart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > digits) return null;

  const paddedFrac = fracPart.padEnd(digits, '0');
  const combined = digits === 0 ? wholePart : `${wholePart}${paddedFrac}`;
  const value = Number(combined);
  if (!Number.isSafeInteger(value)) return null;

  const signed = isNegative ? -value : value;
  return Object.is(signed, -0) ? 0 : signed;
}

export function formatMinorMoney(
  amountMinor: number,
  currency: string,
  locale: string = 'en'
): string {
  const digits = getCurrencyDigits(currency);
  const major = amountMinor / 10 ** digits;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(digits)}`;
  }
}

export interface ContributionInput {
  amount_minor: number;
  contributed_on: string;
  deleted_at: string | null;
}

export interface FundProgress {
  savedMinor: number;
  remainingMinor: number;
  percent: number;
  avgMonthlyMinor: number | null;
  estimatedFinishIso: string | null;
}

function addMonthsToIso(iso: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const daysInNext = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const nextDay = Math.min(day, daysInNext);
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(
    nextDay
  ).padStart(2, '0')}`;
}

export function computeFundProgress(
  targetMinor: number,
  contributions: ReadonlyArray<ContributionInput>,
  todayIso: string
): FundProgress {
  const active = contributions.filter((c) => c.deleted_at === null);
  const savedMinor = active.reduce((sum, c) => sum + c.amount_minor, 0);
  const remainingMinor = Math.max(0, targetMinor - savedMinor);
  const percent =
    targetMinor > 0
      ? Math.max(0, Math.min(100, Math.round((savedMinor / targetMinor) * 100)))
      : 0;

  if (active.length === 0 || savedMinor <= 0 || remainingMinor === 0) {
    return {
      savedMinor,
      remainingMinor,
      percent,
      avgMonthlyMinor: null,
      estimatedFinishIso: null,
    };
  }

  const earliestDate = active
    .map((c) => c.contributed_on)
    .sort((a, b) => a.localeCompare(b))[0];
  const elapsedDays = Math.max(0, diffCalendarDays(earliestDate, todayIso));
  const elapsedMonths = Math.max(1, elapsedDays / 30.4375);
  const avgMonthlyMinor = savedMinor / elapsedMonths;

  if (avgMonthlyMinor <= 0) {
    return {
      savedMinor,
      remainingMinor,
      percent,
      avgMonthlyMinor: null,
      estimatedFinishIso: null,
    };
  }

  const monthsLeft = Math.ceil(remainingMinor / avgMonthlyMinor);
  const cappedMonths = Math.min(monthsLeft, 600);
  return {
    savedMinor,
    remainingMinor,
    percent,
    avgMonthlyMinor: Math.round(avgMonthlyMinor),
    estimatedFinishIso: addMonthsToIso(todayIso, cappedMonths),
  };
}

export interface ReorderableItem {
  id: string;
  position: number;
}

export function computeBucketSwap(
  items: ReadonlyArray<ReorderableItem>,
  index: number,
  direction: 'up' | 'down'
): Array<{ id: string; position: number }> {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return [];
  }

  const current = items[index];
  const neighbor = items[targetIndex];
  if (current.position === neighbor.position) {
    const posA = targetIndex;
    const posB = index;
    return [
      { id: current.id, position: posA },
      { id: neighbor.id, position: posB },
    ];
  }

  return [
    { id: current.id, position: neighbor.position },
    { id: neighbor.id, position: current.position },
  ];
}
