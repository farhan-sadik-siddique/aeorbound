import { describe, expect, it, vi } from 'vitest';
import { computeHoursSinceCoupleMidnight, recordEvent, type RecordEventTransport } from './recordEvent';
import { ALL_EVENT_TYPES } from './types';
import { slugifyEventId, validateEventInput } from './validate';

const NOW_MS = Date.parse('2026-12-20T12:00:00Z');
const NOW_ISO = '2026-12-20T12:00:00Z';

describe('validateEventInput', () => {
  it('accepts valid payloads for all 13 event types', () => {
    const validSamples: Record<string, unknown> = {
      pulse_logged: { mood: 7, energy: 6, social_battery: 4 },
      signal_sent: { preset_id: 'hug' },
      daily_question_shown: { prompt_id: 'daily_2026-12-20' },
      daily_question_answered: { prompt_id: 'daily_2026-12-20', hours_to_answer: 2.5 },
      cycle_event_logged: { kind: 'medium', event_date: '2026-12-20' },
      symptom_logged: { tag_ids: ['cramps', 'calm'] },
      recommendation_shown: { surface: 'cards', item_id: 'd001', policy: 'random' },
      recommendation_chosen: { surface: 'cards', item_id: 'd001' },
      choice_made: { surface: 'compass', offered_ids: ['cafe', 'walk'], chosen_id: 'cafe' },
      card_drawn: { card_id: 'd001', deck: 'depth' },
      attunement_guessed: { question_id: 'q001', correct: true },
      letter_locked: { unlock_date: '2027-01-01' },
      letter_opened: {},
    };

    expect(Object.keys(validSamples).sort()).toEqual([...ALL_EVENT_TYPES].sort());
    for (const eventType of ALL_EVENT_TYPES) {
      const res = validateEventInput(eventType, 1, validSamples[eventType], NOW_ISO, NOW_MS);
      expect(res, `${eventType}: ${res.errors.join(', ')}`).toEqual({ valid: true, errors: [] });
    }
  });

  it('rejects unknown event type, unknown version, and unknown payload keys', () => {
    expect(validateEventInput('repair_started', 1, {}, NOW_ISO, NOW_MS).valid).toBe(false);
    expect(
      validateEventInput('pulse_logged', 2, { mood: 5, energy: 5, social_battery: 5 }, NOW_ISO, NOW_MS).valid
    ).toBe(false);
    expect(
      validateEventInput('signal_sent', 1, { preset_id: 'hug', text: 'free text' }, NOW_ISO, NOW_MS).valid
    ).toBe(false);
  });

  it('rejects strings over 64 characters and payloads over 2048 bytes', () => {
    expect(
      validateEventInput('signal_sent', 1, { preset_id: 'a'.repeat(65) }, NOW_ISO, NOW_MS).valid
    ).toBe(false);

    const bigOffered = Array.from({ length: 40 }, (_, i) => `${'x'.repeat(60)}${i}`);
    expect(
      validateEventInput(
        'choice_made',
        1,
        { surface: 'compass', offered_ids: bigOffered, chosen_id: 'x' },
        NOW_ISO,
        NOW_MS
      ).valid
    ).toBe(false);
  });

  it('rejects timestamps more than 5 minutes in the future or older than 30 days', () => {
    expect(
      validateEventInput('letter_opened', 1, {}, '2026-12-20T12:06:00Z', NOW_MS).valid
    ).toBe(false);
    expect(
      validateEventInput('letter_opened', 1, {}, '2026-11-19T11:59:00Z', NOW_MS).valid
    ).toBe(false);
    expect(
      validateEventInput('letter_opened', 1, {}, '2026-12-20T12:04:00Z', NOW_MS).valid
    ).toBe(true);
  });

  it('enforces event-specific ranges and array bounds', () => {
    expect(
      validateEventInput('pulse_logged', 1, { mood: 11, energy: 5, social_battery: 5 }, NOW_ISO, NOW_MS).valid
    ).toBe(false);
    expect(
      validateEventInput('pulse_logged', 1, { mood: 5.5, energy: 5, social_battery: 5 }, NOW_ISO, NOW_MS).valid
    ).toBe(false);
    expect(
      validateEventInput(
        'symptom_logged',
        1,
        { tag_ids: Array.from({ length: 11 }, (_, i) => `t${i}`) },
        NOW_ISO,
        NOW_MS
      ).valid
    ).toBe(false);
    expect(
      validateEventInput(
        'choice_made',
        1,
        { surface: 'other', offered_ids: ['a'], chosen_id: 'a' },
        NOW_ISO,
        NOW_MS
      ).valid
    ).toBe(false);
    expect(
      validateEventInput(
        'choice_made',
        1,
        { surface: 'accord', offered_ids: Array.from({ length: 13 }, (_, i) => `o${i}`), chosen_id: 'o0' },
        NOW_ISO,
        NOW_MS
      ).valid
    ).toBe(false);
    expect(
      validateEventInput(
        'daily_question_answered',
        1,
        { prompt_id: 'daily_2026-12-20', hours_to_answer: -1 },
        NOW_ISO,
        NOW_MS
      ).valid
    ).toBe(false);
    expect(
      validateEventInput('attunement_guessed', 1, { question_id: 'q1', correct: 'true' }, NOW_ISO, NOW_MS).valid
    ).toBe(false);
  });

  it('slugifies event IDs safely within 64 characters', () => {
    expect(slugifyEventId('Cafe Date & Walk')).toBe('cafe_date_walk');
    expect(slugifyEventId('a'.repeat(100)).length).toBe(64);
  });
});

describe('recordEvent', () => {
  it('validates locally and retries once on transient failure', async () => {
    const transport = vi
      .fn<RecordEventTransport>()
      .mockResolvedValueOnce({ id: null, error: 'network timeout' })
      .mockResolvedValueOnce({ id: 'evt-123', error: null });

    const id = await recordEvent(
      'pulse_logged',
      { mood: 7, energy: 6, social_battery: 4 },
      {
        clientEventId: '00000000-0000-4000-8000-000000000001',
        occurredAt: NOW_ISO,
        nowMs: NOW_MS,
        transport,
      }
    );

    expect(id).toBe('evt-123');
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport.mock.calls[0][0].clientEventId).toBe(transport.mock.calls[1][0].clientEventId);
  });

  it('never throws when transport throws or payload is invalid', async () => {
    const throwingTransport = vi
      .fn<RecordEventTransport>()
      .mockRejectedValue(new Error('offline'));

    const failed = await recordEvent(
      'signal_sent',
      { preset_id: 'hug' },
      { occurredAt: NOW_ISO, nowMs: NOW_MS, transport: throwingTransport }
    );
    expect(failed).toBeNull();

    const spy = vi.fn<RecordEventTransport>();
    const invalid = await recordEvent(
      'pulse_logged',
      { mood: 99, energy: 5, social_battery: 5 },
      { occurredAt: NOW_ISO, nowMs: NOW_MS, transport: spy }
    );
    expect(invalid).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('computes non-negative hours since couple midnight', () => {
    const twoHalfHoursAfterDhakaMidnight = Date.parse('2026-12-19T20:30:00Z');
    expect(
      computeHoursSinceCoupleMidnight('2026-12-20', 'Asia/Dhaka', twoHalfHoursAfterDhakaMidnight)
    ).toBe(2.5);
  });
});
