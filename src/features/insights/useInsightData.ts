import { useEffect, useState } from 'react';
import {
  MODEL_KEYS,
  createDefaultConsentMap,
  fetchMyModelConsent,
  setModelConsent,
  type ConsentMap,
  type ModelKey,
} from '../../lib/events';
import { supabase } from '../../lib/supabase';
import type { AttunementGuessRow, EventRow } from '../../types';
import { buildFeatureTables, type FeatureTables, type PipelineEventInput } from './features';

export interface InsightDataState {
  loading: boolean;
  error: string | null;
  myConsent: ConsentMap;
  partnerConsent: ConsentMap;
  events: EventRow[];
  features: FeatureTables;
  attunementGuesses: AttunementGuessRow[];
  savingKey: ModelKey | null;
  toggleConsent: (key: ModelKey, next: boolean) => Promise<void>;
  refresh: () => Promise<void>;
}

function toPipelineEvents(rows: ReadonlyArray<EventRow>): PipelineEventInput[] {
  return rows.map((row) => ({
    actor_id: row.actor_id,
    event_type: row.event_type,
    schema_version: row.schema_version,
    occurred_at: row.occurred_at,
    local_date: row.local_date,
    visibility: row.visibility,
    client_event_id: row.client_event_id,
    payload:
      row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {},
  }));
}

async function fetchPartnerConsentMap(partnerId: string | null): Promise<ConsentMap> {
  const map = createDefaultConsentMap();
  if (!partnerId) return map;
  const entries = await Promise.all(
    MODEL_KEYS.map(async (key) => {
      const { data, error } = await supabase.rpc('has_model_consent', {
        p_user: partnerId,
        p_key: key,
      });
      return [key, !error && Boolean(data)] as const;
    })
  );
  for (const [key, value] of entries) {
    map[key] = value;
  }
  return map;
}

/**
 * Loads non-repair events, attunement guesses, and both partners' consent flags
 * strictly under RLS and has_model_consent RPC.
 */
export function useInsightData(userId: string, partnerId: string | null): InsightDataState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [myConsent, setMyConsent] = useState<ConsentMap>(createDefaultConsentMap);
  const [partnerConsent, setPartnerConsent] = useState<ConsentMap>(createDefaultConsentMap);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [features, setFeatures] = useState<FeatureTables>(() => buildFeatureTables([]));
  const [attunementGuesses, setAttunementGuesses] = useState<AttunementGuessRow[]>([]);
  const [savingKey, setSavingKey] = useState<ModelKey | null>(null);

  async function refresh() {
    setError(null);
    const [myRes, partnerMap, evRes, guessRes] = await Promise.all([
      fetchMyModelConsent(userId),
      fetchPartnerConsentMap(partnerId),
      supabase
        .from('events')
        .select('*')
        .order('occurred_at', { ascending: true })
        .limit(5000),
      supabase
        .from('attunement_guesses')
        .select('*')
        .order('guessed_at', { ascending: true })
        .limit(2000),
    ]);

    const firstErr = myRes.error || evRes.error?.message || guessRes.error?.message || null;
    if (firstErr) {
      setError(firstErr);
      setLoading(false);
      return;
    }

    const evRows = (evRes.data ?? []) as EventRow[];
    setMyConsent(myRes.consent);
    setPartnerConsent(partnerMap);
    setEvents(evRows);
    setFeatures(buildFeatureTables(toPipelineEvents(evRows)));
    setAttunementGuesses((guessRes.data ?? []) as AttunementGuessRow[]);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      const [myRes, partnerMap, evRes, guessRes] = await Promise.all([
        fetchMyModelConsent(userId),
        fetchPartnerConsentMap(partnerId),
        supabase
          .from('events')
          .select('*')
          .order('occurred_at', { ascending: true })
          .limit(5000),
        supabase
          .from('attunement_guesses')
          .select('*')
          .order('guessed_at', { ascending: true })
          .limit(2000),
      ]);

      if (!active) return;
      const firstErr = myRes.error || evRes.error?.message || guessRes.error?.message || null;
      if (firstErr) {
        setError(firstErr);
        setLoading(false);
        return;
      }

      const evRows = (evRes.data ?? []) as EventRow[];
      setMyConsent(myRes.consent);
      setPartnerConsent(partnerMap);
      setEvents(evRows);
      setFeatures(buildFeatureTables(toPipelineEvents(evRows)));
      setAttunementGuesses((guessRes.data ?? []) as AttunementGuessRow[]);
      setLoading(false);
    }

    void load();
    return () => {
      active = false;
    };
  }, [userId, partnerId]);

  async function toggleConsent(key: ModelKey, next: boolean) {
    setSavingKey(key);
    setError(null);
    setMyConsent((prev) => ({ ...prev, [key]: next }));
    const res = await setModelConsent(key, next);
    setSavingKey(null);
    if (res.error) {
      setMyConsent((prev) => ({ ...prev, [key]: !next }));
      setError(res.error);
    }
  }

  return {
    loading,
    error,
    myConsent,
    partnerConsent,
    events,
    features,
    attunementGuesses,
    savingKey,
    toggleConsent,
    refresh,
  };
}
