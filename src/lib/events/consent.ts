import { supabase } from '../supabase';
import { MODEL_KEYS, type ModelKey } from './types';

export type ConsentMap = Record<ModelKey, boolean>;

export function createDefaultConsentMap(): ConsentMap {
  return {
    cycle_forecast: false,
    card_picker: false,
    preference_ranking: false,
    attunement_schedule: false,
    pattern_findings: false,
    change_detection: false,
    bangla_sentiment: false,
    semantic_search: false,
    ask_archive: false,
  };
}

function isModelKey(value: string): value is ModelKey {
  return MODEL_KEYS.some((key) => key === value);
}

export async function fetchMyModelConsent(userId: string): Promise<{
  consent: ConsentMap;
  error: string | null;
}> {
  const consent = createDefaultConsentMap();
  const { data, error } = await supabase
    .from('model_consent')
    .select('model_key, enabled')
    .eq('user_id', userId);

  if (error) {
    return { consent, error: error.message };
  }

  for (const row of data ?? []) {
    if (isModelKey(row.model_key)) {
      consent[row.model_key] = Boolean(row.enabled);
    }
  }
  return { consent, error: null };
}

export async function setModelConsent(
  key: ModelKey,
  enabled: boolean
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('set_model_consent', {
    p_key: key,
    p_enabled: enabled,
  });
  return { error: error ? error.message : null };
}

export async function hasModelConsent(
  userId: string,
  key: ModelKey
): Promise<boolean> {
  const { data, error } = await supabase.rpc('has_model_consent', {
    p_user: userId,
    p_key: key,
  });
  if (error) return false;
  return Boolean(data);
}
