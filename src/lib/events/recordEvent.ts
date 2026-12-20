import { zonedMidnightToInstant } from '../dates';
import { supabase } from '../supabase';
import type { Json } from '../../types/database';
import type { EventPayloadMap, EventType } from './types';
import { validateEventInput } from './validate';

export interface RecordEventParams {
  eventType: string;
  schemaVersion: number;
  payload: Json;
  clientEventId: string;
  occurredAt: string;
}

export type RecordEventTransport = (
  params: RecordEventParams
) => Promise<{ id: string | null; error: string | null }>;

export interface RecordEventOptions {
  clientEventId?: string;
  occurredAt?: string;
  nowMs?: number;
  transport?: RecordEventTransport;
}

function generateClientEventId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const defaultTransport: RecordEventTransport = async (params) => {
  const { data, error } = await supabase.rpc('record_event', {
    p_type: params.eventType,
    p_version: params.schemaVersion,
    p_payload: params.payload,
    p_client_event_id: params.clientEventId,
    p_occurred_at: params.occurredAt,
  });
  if (error) {
    return { id: null, error: error.message };
  }
  return { id: typeof data === 'string' ? data : null, error: null };
};

export function toJsonPayload(value: object): Json {
  const serialized = JSON.stringify(value);
  return JSON.parse(serialized) as Json;
}

export function computeHoursSinceCoupleMidnight(
  dateIso: string,
  timeZone: string,
  nowMs: number = Date.now()
): number {
  const startMs = zonedMidnightToInstant(dateIso, timeZone);
  if (!Number.isFinite(startMs) || nowMs <= startMs) {
    return 0;
  }
  return Math.round(((nowMs - startMs) / (1000 * 60 * 60)) * 100) / 100;
}

/**
 * Records a typed event via public.record_event.
 * Validates locally against shared/event_registry.json, retries once on failure,
 * and never throws into the UI.
 */
export async function recordEvent<T extends EventType>(
  eventType: T,
  payload: EventPayloadMap[T],
  options: RecordEventOptions = {}
): Promise<string | null> {
  try {
    const nowMs = options.nowMs ?? Date.now();
    const occurredAt = options.occurredAt ?? new Date(nowMs).toISOString();
    const clientEventId = options.clientEventId ?? generateClientEventId();

    const validation = validateEventInput(eventType, 1, payload, occurredAt, nowMs);
    if (!validation.valid) {
      return null;
    }

    const params: RecordEventParams = {
      eventType,
      schemaVersion: 1,
      payload: toJsonPayload(payload),
      clientEventId,
      occurredAt,
    };

    const transport = options.transport ?? defaultTransport;
    const first = await transport(params);
    if (!first.error && first.id) {
      return first.id;
    }

    const second = await transport(params);
    if (!second.error && second.id) {
      return second.id;
    }

    return null;
  } catch {
    return null;
  }
}
