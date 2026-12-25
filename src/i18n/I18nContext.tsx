import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { BN_TRANSLATION_STATUS } from './bn';
import { formatDateIso, formatList, formatNumber } from './format';
import { translate, type I18nKey } from './translate';
import type { I18nParams, Language, TranslationStatus } from './types';

export interface I18nContextValue {
  language: Language;
  bengaliDigits: boolean;
  translationStatus: TranslationStatus;
  t: (key: I18nKey, params?: I18nParams) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (dateIso: string, options?: Intl.DateTimeFormatOptions) => string;
  formatList: (items: ReadonlyArray<string>) => string;
}

const DEFAULT_VALUE: I18nContextValue = {
  language: 'en',
  bengaliDigits: false,
  translationStatus: 'reviewed',
  t: (key, params) => translate('en', key, params),
  formatNumber: (value, options) => formatNumber(value, 'en', false, options),
  formatDate: (dateIso, options) => formatDateIso(dateIso, 'en', false, options),
  formatList: (items) => formatList(items, 'en'),
};

const I18nContext = createContext<I18nContextValue>(DEFAULT_VALUE);

export interface I18nProviderProps {
  language: Language;
  bengaliDigits: boolean;
  children: ReactNode;
}

export function I18nProvider({ language, bengaliDigits, children }: I18nProviderProps) {
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      bengaliDigits,
      translationStatus: language === 'bn' ? BN_TRANSLATION_STATUS : 'reviewed',
      t: (key, params) => translate(language, key, params),
      formatNumber: (val, options) => formatNumber(val, language, bengaliDigits, options),
      formatDate: (dateIso, options) => formatDateIso(dateIso, language, bengaliDigits, options),
      formatList: (items) => formatList(items, language),
    }),
    [language, bengaliDigits]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
