import { computeCycleStatus } from '../../lib/cycle';
import { diffCalendarDays } from '../../lib/dates';

export interface PipelineEventInput {
  actor_id: string;
  event_type: string;
  schema_version: number;
  occurred_at: string;
  local_date: string;
  visibility?: string;
  client_event_id?: string;
  payload: Record<string, unknown>;
}

export interface DailyPulseRow {
  person: string;
  date: string;
  mood: number;
  energy: number;
  battery: number;
  cycle_day: number | null;
}

export interface CycleRow {
  person: string;
  start: string;
  length: number | null;
}

export interface QuestionLogRow {
  person: string;
  date: string;
  prompt_id: string;
  hours_to_answer: number;
}

export interface ChoiceRow {
  person: string;
  date: string;
  surface: string;
  offered_ids: string[];
  chosen_id: string;
}

export interface FeatureTables {
  daily_pulse: DailyPulseRow[];
  cycles: CycleRow[];
  question_log: QuestionLogRow[];
  choices: ChoiceRow[];
}

function resolveLocalDate(event: PipelineEventInput): string {
  if (event.local_date) return event.local_date;
  return event.occurred_at.slice(0, 10);
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * TypeScript twin of ml/pipeline/features.py.
 * Rules match Python identically:
 * - daily_pulse: one row per (person, local_date) using the latest pulse_logged event
 *   ordered by (occurred_at, client_event_id). cycle_day uses src/lib/cycle.ts from
 *   the latest cycle_event_logged event_date <= local_date, or null when none exist.
 * - cycles: unique sorted cycle start dates per person; length is days to next start,
 *   or null for the last (open) cycle.
 * - question_log: one row per daily_question_answered event.
 * - choices: one row per choice_made event.
 */
export function buildFeatureTables(events: ReadonlyArray<PipelineEventInput>): FeatureTables {
  const startsByPerson = new Map<string, Set<string>>();

  for (const event of events) {
    if (event.event_type !== 'cycle_event_logged') continue;
    const person = event.actor_id;
    const eventDate = typeof event.payload.event_date === 'string' ? event.payload.event_date : '';
    if (!person || !eventDate) continue;
    let bucket = startsByPerson.get(person);
    if (!bucket) {
      bucket = new Set<string>();
      startsByPerson.set(person, bucket);
    }
    bucket.add(eventDate);
  }

  const sortedStartsMap = new Map<string, string[]>();
  const cycles: CycleRow[] = [];

  for (const person of [...startsByPerson.keys()].sort(compareStrings)) {
    const starts = [...(startsByPerson.get(person) ?? [])].sort(compareStrings);
    sortedStartsMap.set(person, starts);
    for (let i = 0; i < starts.length; i++) {
      const start = starts[i];
      const length = i + 1 < starts.length ? diffCalendarDays(start, starts[i + 1]) : null;
      cycles.push({ person, start, length });
    }
  }

  const latestPulse = new Map<
    string,
    { person: string; date: string; occurredAt: string; clientEventId: string; payload: Record<string, unknown> }
  >();
  const questionLog: QuestionLogRow[] = [];
  const choices: ChoiceRow[] = [];

  for (const event of events) {
    const person = event.actor_id;
    const date = resolveLocalDate(event);
    const payload = event.payload;

    if (event.event_type === 'pulse_logged') {
      const key = `${person}\u0000${date}`;
      const occurredAt = event.occurred_at;
      const clientEventId = event.client_event_id ?? '';
      const existing = latestPulse.get(key);
      const isNewerOrEqual =
        !existing ||
        occurredAt > existing.occurredAt ||
        (occurredAt === existing.occurredAt && clientEventId >= existing.clientEventId);

      if (isNewerOrEqual) {
        latestPulse.set(key, { person, date, occurredAt, clientEventId, payload });
      }
    } else if (event.event_type === 'daily_question_answered') {
      questionLog.push({
        person,
        date,
        prompt_id: String(payload.prompt_id),
        hours_to_answer: Number(payload.hours_to_answer),
      });
    } else if (event.event_type === 'choice_made') {
      const rawOffered = Array.isArray(payload.offered_ids) ? payload.offered_ids : [];
      choices.push({
        person,
        date,
        surface: String(payload.surface),
        offered_ids: rawOffered.map((item) => String(item)),
        chosen_id: String(payload.chosen_id),
      });
    }
  }

  const dailyPulse: DailyPulseRow[] = [...latestPulse.values()]
    .sort((a, b) => compareStrings(a.person, b.person) || compareStrings(a.date, b.date))
    .map((entry) => {
      const priorStarts = (sortedStartsMap.get(entry.person) ?? []).filter((d) => d <= entry.date);
      const cycleStatus = computeCycleStatus(
        priorStarts.map((start_date) => ({ start_date })),
        false,
        entry.date
      );
      return {
        person: entry.person,
        date: entry.date,
        mood: Number(entry.payload.mood),
        energy: Number(entry.payload.energy),
        battery: Number(entry.payload.social_battery),
        cycle_day: cycleStatus ? cycleStatus.cycleDay : null,
      };
    });

  questionLog.sort(
    (a, b) =>
      compareStrings(a.person, b.person) ||
      compareStrings(a.date, b.date) ||
      compareStrings(a.prompt_id, b.prompt_id) ||
      a.hours_to_answer - b.hours_to_answer
  );

  choices.sort(
    (a, b) =>
      compareStrings(a.person, b.person) ||
      compareStrings(a.date, b.date) ||
      compareStrings(a.surface, b.surface) ||
      compareStrings(a.chosen_id, b.chosen_id) ||
      compareStrings(a.offered_ids.join(','), b.offered_ids.join(','))
  );

  return {
    daily_pulse: dailyPulse,
    cycles,
    question_log: questionLog,
    choices,
  };
}
