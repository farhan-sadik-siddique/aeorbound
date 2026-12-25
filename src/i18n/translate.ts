import { bn } from './bn';
import { en, type EnDictionary } from './en';
import type { I18nParams, Language } from './types';

export type I18nKey = keyof EnDictionary;

export function translate(lang: Language, key: I18nKey, params?: I18nParams): string {
  const dict = lang === 'bn' ? bn : en;
  const template = dict[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    const val = params[name];
    return val === undefined ? match : String(val);
  });
}

export function extractPlaceholders(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
    names.add(match[1]);
  }
  return Array.from(names).sort();
}
