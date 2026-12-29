import type { GameMoveRow, GameSessionRow } from './gameTypes';

export type LetterStatus = 'exact' | 'present' | 'absent';

export const WORD_RACE_LENGTH = 5;
export const WORD_RACE_MAX_GUESSES = 6;

export interface WordRaceGuessEntry {
  by: string;
  word: string;
  statuses: LetterStatus[];
  turn: number;
}

export interface WordRacePublicState {
  phase: 'playing' | 'completed';
  word_length: number;
  max_guesses: number;
  guesses: WordRaceGuessEntry[];
  revealed_word: string | null;
  outcome: 'win' | 'draw' | null;
}

export interface WordRaceRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export const KEYBOARD_ROWS: ReadonlyArray<ReadonlyArray<string>> = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

const STATUS_RANK: Readonly<Record<LetterStatus, number>> = {
  absent: 1,
  present: 2,
  exact: 3,
};

function isLetterStatus(v: unknown): v is LetterStatus {
  return v === 'exact' || v === 'present' || v === 'absent';
}

export function normalizeWordRaceGuess(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z]/g, '').slice(0, WORD_RACE_LENGTH);
}

export function isValidWordRaceGuess(raw: string): boolean {
  return /^[a-z]{5}$/.test(raw.trim().toLowerCase());
}

/**
 * Pure two-pass evaluator mirroring public.word_race_eval_guess() in SQL.
 * Used for tests and local validation only; the server always scores real matches.
 */
export function evaluateWordRaceGuess(targetRaw: string, guessRaw: string): LetterStatus[] {
  const target = targetRaw.toLowerCase();
  const guess = guessRaw.toLowerCase();
  const statuses: LetterStatus[] = ['absent', 'absent', 'absent', 'absent', 'absent'];
  const used = [false, false, false, false, false];

  for (let i = 0; i < WORD_RACE_LENGTH; i += 1) {
    if (guess[i] === target[i]) {
      statuses[i] = 'exact';
      used[i] = true;
    }
  }

  for (let i = 0; i < WORD_RACE_LENGTH; i += 1) {
    if (statuses[i] === 'exact') continue;
    for (let j = 0; j < WORD_RACE_LENGTH; j += 1) {
      if (!used[j] && target[j] === guess[i]) {
        statuses[i] = 'present';
        used[j] = true;
        break;
      }
    }
  }

  return statuses;
}

export function aggregateKeyboardStatuses(
  guesses: ReadonlyArray<WordRaceGuessEntry>
): Record<string, LetterStatus> {
  const result: Record<string, LetterStatus> = {};
  for (const entry of guesses) {
    const word = entry.word.toLowerCase();
    for (let i = 0; i < word.length && i < entry.statuses.length; i += 1) {
      const ch = word[i];
      const next = entry.statuses[i];
      const prev = result[ch];
      if (!prev || STATUS_RANK[next] > STATUS_RANK[prev]) {
        result[ch] = next;
      }
    }
  }
  return result;
}

export function parseWordRacePublicState(raw: unknown): WordRacePublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawGuesses = Array.isArray(rec.guesses) ? rec.guesses : [];
  const guesses: WordRaceGuessEntry[] = [];

  for (const item of rawGuesses) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Record<string, unknown>;
    if (typeof g.word !== 'string' || !Array.isArray(g.statuses)) continue;
    const statuses = g.statuses.filter(isLetterStatus);
    if (statuses.length !== WORD_RACE_LENGTH) continue;
    guesses.push({
      by: typeof g.by === 'string' ? g.by : '',
      word: g.word.toLowerCase(),
      statuses,
      turn: typeof g.turn === 'number' ? g.turn : guesses.length + 1,
    });
  }

  const outcome = rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null;

  return {
    phase: rec.phase === 'completed' ? 'completed' : 'playing',
    word_length: typeof rec.word_length === 'number' ? rec.word_length : WORD_RACE_LENGTH,
    max_guesses: typeof rec.max_guesses === 'number' ? rec.max_guesses : WORD_RACE_MAX_GUESSES,
    guesses,
    revealed_word: typeof rec.revealed_word === 'string' ? rec.revealed_word : null,
    outcome,
  };
}
