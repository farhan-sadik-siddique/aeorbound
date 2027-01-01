import { supabase } from '../../lib/supabase';
import { triggerIncomingCallPush } from '../../lib/push/pushClient';
import {
  filterUnexpiredCalls,
  type ActiveCallRecord,
  type CallDbStatus,
  type CallKind,
  type TurnIceResponse,
} from './callTypes';

const CALL_COLUMNS = 'id, couple_id, caller_id, kind, status, started_at, answered_at, ended_at, expires_at';

const CLIENT_STUN_FALLBACK: TurnIceResponse = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
  provider: 'stun_fallback',
  relayAvailable: false,
  ttlSeconds: 3600,
  warning: 'TURN relay credentials could not be fetched. Calls use STUN only and may fail across strict networks.',
};

export async function fetchActiveCalls(coupleId: string): Promise<ActiveCallRecord[]> {
  const { data, error } = await supabase
    .from('calls')
    .select(CALL_COLUMNS)
    .eq('couple_id', coupleId)
    .order('started_at', { ascending: false })
    .limit(50);

  if (error) {
    throw new Error(error.message);
  }
  return filterUnexpiredCalls((data ?? []) as ActiveCallRecord[], Date.now());
}

export async function createCallRecord(params: {
  coupleId: string;
  callerId: string;
  kind: CallKind;
}): Promise<ActiveCallRecord> {
  const id = crypto.randomUUID();
  const { data, error } = await supabase
    .from('calls')
    .insert({
      id,
      couple_id: params.coupleId,
      caller_id: params.callerId,
      kind: params.kind,
    })
    .select(CALL_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Could not create call log.');
  }

  void triggerIncomingCallPush(data.id);
  return data as ActiveCallRecord;
}

export async function updateCallStatus(params: {
  callId: string;
  status: CallDbStatus;
  setEndedAt?: boolean;
}): Promise<ActiveCallRecord | null> {
  const patch: { status: CallDbStatus; ended_at?: string } = {
    status: params.status,
  };
  if (params.setEndedAt) {
    patch.ended_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from('calls')
    .update(patch)
    .eq('id', params.callId)
    .select(CALL_COLUMNS)
    .maybeSingle();

  if (error) {
    // Non-fatal during race conditions (e.g. both partners hang up simultaneously).
    return null;
  }
  return (data as ActiveCallRecord | null) ?? null;
}

function normalizeIcePayload(data: unknown): TurnIceResponse | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data as Partial<TurnIceResponse>;
  if (!Array.isArray(candidate.iceServers) || candidate.iceServers.length === 0) return null;
  return {
    iceServers: candidate.iceServers,
    provider: candidate.provider ?? 'stun_fallback',
    relayAvailable: Boolean(candidate.relayAvailable),
    ttlSeconds: typeof candidate.ttlSeconds === 'number' ? candidate.ttlSeconds : 3600,
    warning: typeof candidate.warning === 'string' ? candidate.warning : null,
  };
}

export async function fetchTurnCredentials(): Promise<TurnIceResponse> {
  for (const fnName of ['rtc-ice-config', 'turn-credentials'] as const) {
    try {
      const { data, error } = await supabase.functions.invoke(fnName, {
        method: 'POST',
        body: {},
      });
      if (!error) {
        const normalized = normalizeIcePayload(data);
        if (normalized) return normalized;
      }
    } catch {
      // Try next ICE config endpoint or fall back to STUN.
    }
  }
  return { ...CLIENT_STUN_FALLBACK };
}
