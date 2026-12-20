import { EVENT_REGISTRY, EVENT_REGISTRY_LIMITS, type EventRegistryEntry } from './types';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const REGISTRY_BY_KEY = new Map<string, EventRegistryEntry>(
  EVENT_REGISTRY.map((entry) => [`${entry.event_type}@${entry.schema_version}`, entry])
);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const textEncoder = new TextEncoder();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntegerInRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).length;
}

export function getRegistryEntry(
  eventType: string,
  schemaVersion: number
): EventRegistryEntry | undefined {
  return REGISTRY_BY_KEY.get(`${eventType}@${schemaVersion}`);
}

export function slugifyEventId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const capped = cleaned.slice(0, EVENT_REGISTRY_LIMITS.maxStringLength);
  return capped || 'item';
}

export function validateEventInput(
  eventType: string,
  schemaVersion: number,
  payload: unknown,
  occurredAtIso: string,
  nowMs: number = Date.now()
): ValidationResult {
  const errors: string[] = [];

  const entry = getRegistryEntry(eventType, schemaVersion);
  if (!entry) {
    errors.push(`Unknown event type or version: ${eventType} v${schemaVersion}`);
    return { valid: false, errors };
  }

  const parsedTime = Date.parse(occurredAtIso);
  if (!Number.isFinite(parsedTime)) {
    errors.push('occurred_at must be a valid ISO timestamp');
  } else {
    const maxFutureMs = nowMs + EVENT_REGISTRY_LIMITS.maxFutureMinutes * 60 * 1000;
    const minPastMs = nowMs - EVENT_REGISTRY_LIMITS.maxPastDays * 24 * 60 * 60 * 1000;
    if (parsedTime > maxFutureMs) {
      errors.push(
        `occurred_at cannot be more than ${EVENT_REGISTRY_LIMITS.maxFutureMinutes} minutes in the future`
      );
    }
    if (parsedTime < minPastMs) {
      errors.push(
        `occurred_at cannot be older than ${EVENT_REGISTRY_LIMITS.maxPastDays} days`
      );
    }
  }

  if (!isPlainObject(payload)) {
    errors.push('payload must be a JSON object');
    return { valid: false, errors };
  }

  const payloadBytes = utf8ByteLength(JSON.stringify(payload));
  if (payloadBytes > EVENT_REGISTRY_LIMITS.maxPayloadBytes) {
    errors.push(`payload exceeds ${EVENT_REGISTRY_LIMITS.maxPayloadBytes} bytes`);
  }

  const allowedSet = new Set(entry.allowed_payload_keys);
  for (const key of Object.keys(payload)) {
    if (!allowedSet.has(key)) {
      errors.push(`Unknown payload key "${key}" for ${eventType}`);
    }

    const val = payload[key];
    if (typeof val === 'string' && val.length > EVENT_REGISTRY_LIMITS.maxStringLength) {
      errors.push(
        `String value for "${key}" exceeds ${EVENT_REGISTRY_LIMITS.maxStringLength} characters`
      );
    }

    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.length > EVENT_REGISTRY_LIMITS.maxStringLength) {
          errors.push(
            `Array string value for "${key}" exceeds ${EVENT_REGISTRY_LIMITS.maxStringLength} characters`
          );
        }
      }
    }
  }

  for (const reqKey of entry.required_payload_keys) {
    if (!(reqKey in payload) || payload[reqKey] === undefined) {
      errors.push(`Missing required payload key "${reqKey}" for ${eventType}`);
    }
  }

  // Event-specific structural checks matching supabase/v2_1_events.sql
  if (eventType === 'pulse_logged') {
    for (const key of ['mood', 'energy', 'social_battery']) {
      if (key in payload && !isIntegerInRange(payload[key], 1, 10)) {
        errors.push(`pulse_logged.${key} must be an integer between 1 and 10`);
      }
    }
  } else if (eventType === 'daily_question_answered') {
    if ('hours_to_answer' in payload) {
      const hours = payload.hours_to_answer;
      if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0) {
        errors.push('daily_question_answered.hours_to_answer must be a non-negative number');
      }
    }
  } else if (eventType === 'symptom_logged') {
    if ('tag_ids' in payload) {
      const tags = payload.tag_ids;
      if (!Array.isArray(tags) || !tags.every((t) => typeof t === 'string')) {
        errors.push('symptom_logged.tag_ids must be an array of strings');
      } else if (tags.length > 10) {
        errors.push('symptom_logged.tag_ids allows at most 10 items');
      }
    }
  } else if (eventType === 'choice_made') {
    if ('surface' in payload && payload.surface !== 'compass' && payload.surface !== 'accord') {
      errors.push('choice_made.surface must be compass or accord');
    }
    if ('offered_ids' in payload) {
      const offered = payload.offered_ids;
      if (!Array.isArray(offered) || !offered.every((t) => typeof t === 'string')) {
        errors.push('choice_made.offered_ids must be an array of strings');
      } else if (offered.length > 12) {
        errors.push('choice_made.offered_ids allows at most 12 items');
      }
    }
  } else if (eventType === 'attunement_guessed') {
    if ('correct' in payload && typeof payload.correct !== 'boolean') {
      errors.push('attunement_guessed.correct must be a boolean');
    }
  } else if (eventType === 'cycle_event_logged') {
    if (
      'event_date' in payload &&
      (typeof payload.event_date !== 'string' || !ISO_DATE_RE.test(payload.event_date))
    ) {
      errors.push('cycle_event_logged.event_date must be YYYY-MM-DD');
    }
  } else if (eventType === 'letter_locked') {
    if (
      'unlock_date' in payload &&
      (typeof payload.unlock_date !== 'string' || !ISO_DATE_RE.test(payload.unlock_date))
    ) {
      errors.push('letter_locked.unlock_date must be YYYY-MM-DD');
    }
  }

  return { valid: errors.length === 0, errors };
}
