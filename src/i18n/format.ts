import type { Language } from './types';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (digit) => BENGALI_DIGITS[Number(digit)] ?? digit);
}

export function formatDigits(
  input: string | number,
  lang: Language,
  bengaliDigits: boolean
): string {
  const str = String(input);
  return lang === 'bn' && bengaliDigits ? toBengaliDigits(str) : str;
}

export function formatNumber(
  value: number,
  lang: Language,
  bengaliDigits: boolean,
  options?: Intl.NumberFormatOptions
): string {
  const locale = lang === 'bn' ? (bengaliDigits ? 'bn-BD' : 'bn-BD-u-nu-latn') : 'en-US';
  return new Intl.NumberFormat(locale, options).format(value);
}

/**
 * Formats a calendar YYYY-MM-DD date string using UTC midnight so the device
 * timezone never shifts the displayed day.
 */
export function formatDateIso(
  dateIso: string,
  lang: Language,
  bengaliDigits: boolean,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso);
  if (!match) {
    return formatDigits(dateIso, lang, bengaliDigits);
  }
  const utcDate = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  const locale = lang === 'bn' ? (bengaliDigits ? 'bn-BD' : 'bn-BD-u-nu-latn') : 'en-US';
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(utcDate);
}

export function formatList(items: ReadonlyArray<string>, lang: Language): string {
  if (items.length === 0) return '';
  const locale = lang === 'bn' ? 'bn-BD' : 'en-US';
  if (typeof Intl.ListFormat === 'function') {
    return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(items);
  }
  return items.join(', ');
}
