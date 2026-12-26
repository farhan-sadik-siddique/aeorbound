import { describe, expect, it } from 'vitest';
import { CONVERSATION_CARDS } from '../../data/cards';
import type { AttunementGuessRow } from '../../types';
import { buildFeatureTables } from './features';
import {
  computeLiveCycleForecastRange,
  isAttunementDueAdaptive,
  selectAdaptiveCard,
} from './liveAdapters';
import { buildPatternDatasets } from './models/patternDatasets';

const ALL_CARDS_BY_ID = new Map(CONVERSATION_CARDS.map((card) => [card.id, card]));

describe('liveAdapters', () => {
  it('suppresses cycle forecast when consent is off, irregular mode is on, or fewer than 3 completed cycles exist', () => {
    const starts = ['2026-01-01', '2026-01-29', '2026-02-26', '2026-03-26'];
    expect(computeLiveCycleForecastRange(starts, false, false)).toBeNull();
    expect(computeLiveCycleForecastRange(starts, true, true)).toBeNull();
    expect(computeLiveCycleForecastRange(starts.slice(0, 3), false, true)).toBeNull();

    const range = computeLiveCycleForecastRange(starts, false, true);
    expect(range).not.toBeNull();
    expect(range!.observedCycles).toBe(3);
    expect(range!.startIso < range!.endIso).toBe(true);
  });

  it('falls back to random policy before warmup or without both consents, and uses thompson_v1 after 20 observations', () => {
    const depthCards = CONVERSATION_CARDS.filter((c) => c.deck === 'depth');
    const events = Array.from({ length: 24 }, (_, idx) => {
      const card = depthCards[idx % depthCards.length];
      return {
        event_type: 'recommendation_shown',
        local_date: `2026-05-${String(idx + 1).padStart(2, '0')}`,
        payload: { surface: 'cards', item_id: card.id, policy: 'random' },
      };
    });

    const randomNoConsent = selectAdaptiveCard(
      depthCards,
      ALL_CARDS_BY_ID,
      events,
      '2026-06-01',
      false,
      12345
    );
    expect(randomNoConsent?.policy).toBe('random');
    expect(randomNoConsent?.reasons).toEqual([]);

    const randomWarmup = selectAdaptiveCard(
      depthCards,
      ALL_CARDS_BY_ID,
      events.slice(0, 10),
      '2026-06-01',
      true,
      12345
    );
    expect(randomWarmup?.policy).toBe('random');

    const chosenEvents = events.flatMap((ev, idx) =>
      idx % 2 === 0
        ? [
            ev,
            {
              event_type: 'recommendation_chosen',
              local_date: ev.local_date,
              payload: { surface: 'cards', item_id: (ev.payload as { item_id: string }).item_id },
            },
          ]
        : [ev]
    );

    const adaptive = selectAdaptiveCard(
      depthCards,
      ALL_CARDS_BY_ID,
      chosenEvents,
      '2026-06-01',
      true,
      12345
    );
    expect(adaptive?.policy).toBe('thompson_v1');
    expect((adaptive?.reasons ?? []).length).toBeLessThanOrEqual(2);
  });

  it('respects target retention when checking adaptive attunement due status', () => {
    const history: AttunementGuessRow[] = [
      {
        id: 'g1',
        couple_id: 'c1',
        guesser_id: 'u1',
        subject_id: 'u2',
        question_id: 'q1',
        round: 1,
        guess_option: 0,
        correct: true,
        guessed_at: '2026-05-01T12:00:00Z',
      },
      {
        id: 'g2',
        couple_id: 'c1',
        guesser_id: 'u1',
        subject_id: 'u2',
        question_id: 'q1',
        round: 2,
        guess_option: 0,
        correct: true,
        guessed_at: '2026-05-03T12:00:00Z',
      },
    ];
    expect(isAttunementDueAdaptive(history, '2026-05-03', 'UTC', 0.85)).toBe(false);
    expect(isAttunementDueAdaptive(history, '2026-05-20', 'UTC', 0.85)).toBe(true);
    expect(isAttunementDueAdaptive(history, '2026-05-20', 'UTC', 0.7)).toBe(true);
  });
});

describe('buildPatternDatasets', () => {
  it('enforces owner vs both consent, hides h4/h5 in irregular mode, and aligns h8 to next-day mood', () => {
    const pulseEvents = [
      {
        actor_id: 'u1',
        event_type: 'pulse_logged',
        schema_version: 1,
        occurred_at: '2026-06-01T10:00:00Z',
        local_date: '2026-06-01',
        visibility: 'couple',
        client_event_id: 'e1',
        payload: { mood: 6, energy: 5, social_battery: 4 },
      },
      {
        actor_id: 'u1',
        event_type: 'pulse_logged',
        schema_version: 1,
        occurred_at: '2026-06-02T10:00:00Z',
        local_date: '2026-06-02',
        visibility: 'couple',
        client_event_id: 'e2',
        payload: { mood: 8, energy: 7, social_battery: 6 },
      },
      {
        actor_id: 'u2',
        event_type: 'pulse_logged',
        schema_version: 1,
        occurred_at: '2026-06-01T10:00:00Z',
        local_date: '2026-06-01',
        visibility: 'couple',
        client_event_id: 'e3',
        payload: { mood: 7, energy: 6, social_battery: 5 },
      },
    ];
    const features = buildFeatureTables(pulseEvents);
    const signalEvents = [{ event_type: 'signal_sent', local_date: '2026-06-01' }];

    const datasets = buildPatternDatasets({
      meId: 'u1',
      partnerId: 'u2',
      irregularCycleMode: true,
      ownerConsent: true,
      bothConsent: false,
      features,
      events: signalEvents,
    });

    expect(datasets.h1_mood_energy_same_day.allowed).toBe(true);
    expect(datasets.h4_cycle_phase_mood.allowed).toBe(false);
    expect(datasets.h5_cycle_phase_energy.allowed).toBe(false);
    expect(datasets.h6_partner_mood_same_day.allowed).toBe(false);
    expect(datasets.h8_signal_days_vs_mood_next_day.allowed).toBe(false);
    expect(datasets.h8_signal_days_vs_mood_next_day.values).toEqual([8]);
    expect(datasets.h8_signal_days_vs_mood_next_day.mask_a).toEqual([true]);
  });
});
