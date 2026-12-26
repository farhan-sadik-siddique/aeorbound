import { supabase } from '../lib/supabase';
import type { Language } from './types';

export interface SaveLanguagePrefsResult {
  error: string | null;
}

/**
 * Persists language and Bengali digit preferences on the signed-in user's own
 * profiles row (per-person, never couple_settings).
 */
export async function saveLanguagePreferences(
  userId: string,
  prefs: { language: Language; bengali_digits: boolean }
): Promise<SaveLanguagePrefsResult> {
  const { error } = await supabase
    .from('profiles')
    .update({
      language: prefs.language,
      bengali_digits: prefs.bengali_digits,
    })
    .eq('id', userId);

  return { error: error?.message ?? null };
}

export function normalizeLanguage(value: string | null | undefined): Language {
  return value === 'bn' ? 'bn' : 'en';
}
