import registryJson from '../../../shared/event_registry.json';

export type EventVisibility = 'couple' | 'owner';

export type ModelKey =
  | 'cycle_forecast'
  | 'card_picker'
  | 'preference_ranking'
  | 'attunement_schedule'
  | 'pattern_findings'
  | 'change_detection'
  | 'bangla_sentiment'
  | 'semantic_search'
  | 'ask_archive';

export const MODEL_KEYS: ReadonlyArray<ModelKey> = [
  'cycle_forecast',
  'card_picker',
  'preference_ranking',
  'attunement_schedule',
  'pattern_findings',
  'change_detection',
  'bangla_sentiment',
  'semantic_search',
  'ask_archive',
];

export interface EventRegistryEntry {
  event_type: string;
  schema_version: number;
  visibility: EventVisibility;
  allowed_payload_keys: ReadonlyArray<string>;
  required_payload_keys: ReadonlyArray<string>;
  description: string;
}

export const EVENT_REGISTRY_LIMITS = {
  registryVersion: registryJson.registry_version,
  maxStringLength: registryJson.max_string_length,
  maxPayloadBytes: registryJson.max_payload_bytes,
  maxFutureMinutes: registryJson.max_future_minutes,
  maxPastDays: registryJson.max_past_days,
} as const;

export const EVENT_REGISTRY: ReadonlyArray<EventRegistryEntry> = registryJson.events.map(
  (entry) => ({
    event_type: entry.event_type,
    schema_version: entry.schema_version,
    visibility: entry.visibility === 'owner' ? 'owner' : 'couple',
    allowed_payload_keys: entry.allowed_payload_keys,
    required_payload_keys: entry.required_payload_keys,
    description: entry.description,
  })
);

export interface PulseLoggedPayload {
  mood: number;
  energy: number;
  social_battery: number;
}

export interface SignalSentPayload {
  preset_id: string;
}

export interface DailyQuestionShownPayload {
  prompt_id: string;
}

export interface DailyQuestionAnsweredPayload {
  prompt_id: string;
  hours_to_answer: number;
}

export interface CycleEventLoggedPayload {
  kind: string;
  event_date: string;
}

export interface SymptomLoggedPayload {
  tag_ids: string[];
}

export interface RecommendationShownPayload {
  surface: string;
  item_id: string;
  policy: string;
}

export interface RecommendationChosenPayload {
  surface: string;
  item_id: string;
}

export interface ChoiceMadePayload {
  surface: 'compass' | 'accord';
  offered_ids: string[];
  chosen_id: string;
}

export interface CardDrawnPayload {
  card_id: string;
  deck: string;
}

export interface AttunementGuessedPayload {
  question_id: string;
  correct: boolean;
}

export interface LetterLockedPayload {
  unlock_date: string;
}

export interface LetterOpenedPayload {}

export interface EventPayloadMap {
  pulse_logged: PulseLoggedPayload;
  signal_sent: SignalSentPayload;
  daily_question_shown: DailyQuestionShownPayload;
  daily_question_answered: DailyQuestionAnsweredPayload;
  cycle_event_logged: CycleEventLoggedPayload;
  symptom_logged: SymptomLoggedPayload;
  recommendation_shown: RecommendationShownPayload;
  recommendation_chosen: RecommendationChosenPayload;
  choice_made: ChoiceMadePayload;
  card_drawn: CardDrawnPayload;
  attunement_guessed: AttunementGuessedPayload;
  letter_locked: LetterLockedPayload;
  letter_opened: LetterOpenedPayload;
}

export type EventType = keyof EventPayloadMap;

export type TypedEvent =
  | { event_type: 'pulse_logged'; schema_version: 1; payload: PulseLoggedPayload }
  | { event_type: 'signal_sent'; schema_version: 1; payload: SignalSentPayload }
  | { event_type: 'daily_question_shown'; schema_version: 1; payload: DailyQuestionShownPayload }
  | { event_type: 'daily_question_answered'; schema_version: 1; payload: DailyQuestionAnsweredPayload }
  | { event_type: 'cycle_event_logged'; schema_version: 1; payload: CycleEventLoggedPayload }
  | { event_type: 'symptom_logged'; schema_version: 1; payload: SymptomLoggedPayload }
  | { event_type: 'recommendation_shown'; schema_version: 1; payload: RecommendationShownPayload }
  | { event_type: 'recommendation_chosen'; schema_version: 1; payload: RecommendationChosenPayload }
  | { event_type: 'choice_made'; schema_version: 1; payload: ChoiceMadePayload }
  | { event_type: 'card_drawn'; schema_version: 1; payload: CardDrawnPayload }
  | { event_type: 'attunement_guessed'; schema_version: 1; payload: AttunementGuessedPayload }
  | { event_type: 'letter_locked'; schema_version: 1; payload: LetterLockedPayload }
  | { event_type: 'letter_opened'; schema_version: 1; payload: LetterOpenedPayload };

export const ALL_EVENT_TYPES: ReadonlyArray<EventType> = [
  'pulse_logged',
  'signal_sent',
  'daily_question_shown',
  'daily_question_answered',
  'cycle_event_logged',
  'symptom_logged',
  'recommendation_shown',
  'recommendation_chosen',
  'choice_made',
  'card_drawn',
  'attunement_guessed',
  'letter_locked',
  'letter_opened',
];

export interface RecordedEventRecord {
  id: string;
  couple_id: string;
  actor_id: string;
  event_type: string;
  schema_version: number;
  occurred_at: string;
  local_date: string;
  visibility: EventVisibility;
  payload: Record<string, unknown>;
  client_event_id: string;
  created_at: string;
}

export interface DataQualityReport {
  window_days: number;
  start_date: string;
  end_date: string;
  total_events: number;
  counts_by_type: Record<string, number>;
  active_days_by_partner: Record<string, number>;
  pulse_days_by_partner: Record<string, number>;
  pulse_days_share: number;
  longest_gap_days: number;
  last_event_at: string | null;
}
