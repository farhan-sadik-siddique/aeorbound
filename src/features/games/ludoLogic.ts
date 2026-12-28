import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const LUDO_TRACK_LENGTH = 28;
export const LUDO_HOME_LENGTH = 4;
export const LUDO_TOKENS_PER_PLAYER = 3;
export const LUDO_FINISH_POS = 32;
export const LUDO_YARD_POS = -1;
export const LUDO_RANSOM_POS = -2;
export const LUDO_MAX_RANSOM_LENGTH = 120;

export const LUDO_START_A = 4;
export const LUDO_START_B = 18;
export const LUDO_SAFE_SQUARES: ReadonlyArray<number> = [4, 11, 18, 25];

export type LudoPhase =
  | 'awaiting_roll'
  | 'awaiting_move'
  | 'awaiting_ransom_prompt'
  | 'completed';

export interface LudoHeldRansom {
  status: 'pending_prompt' | 'held';
  prompt: string | null;
  set_by?: string;
  square?: number;
  at?: string;
  set_at?: string;
}

export interface LudoPendingRansom {
  victim_id: string;
  token_indices: number[];
  square: number;
}

export interface LudoRansomLogEntry {
  action: 'set' | 'accepted';
  by_id: string;
  victim_id: string;
  token_indices: number[];
  prompt: string;
  at: string;
}

export interface LudoLastRoll {
  actor_id: string;
  die: number;
  forfeited: boolean;
  auto_passed: boolean;
  turn_number: number;
}

export interface LudoPublicState {
  phase: LudoPhase;
  tokens: Record<string, number[]>;
  pending_die: number | null;
  legal_tokens: number[];
  consecutive_sixes: number;
  pending_ransom: LudoPendingRansom | null;
  held_ransoms: Record<string, Record<string, LudoHeldRansom>>;
  ransom_log: LudoRansomLogEntry[];
  last_roll: LudoLastRoll | null;
}

export interface LudoConfig {
  track_length: number;
  home_length: number;
  tokens_per_player: number;
  safe_squares: number[];
  start_squares: Record<string, number>;
}

export interface LudoRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export interface GridCoord {
  row: number;
  col: number;
}

export const LUDO_RANSOM_PRESET_KEYS = [
  'games.ludoPresetTea',
  'games.ludoPresetSong',
  'games.ludoPresetNote',
  'games.ludoPresetMovie',
  'games.ludoPresetWalk',
] as const;

export type LudoRansomPresetKey = (typeof LUDO_RANSOM_PRESET_KEYS)[number];

/**
 * Clockwise 28-square outer ring mapped onto an 8x8 grid border:
 *   - Top row    (r=0, c=0..7): indices 0..7
 *   - Right col  (r=1..7, c=7): indices 8..14
 *   - Bottom row (r=7, c=6..0): indices 15..21
 *   - Left col   (r=6..1, c=0): indices 22..27
 */
export function trackIndexToGrid(trackIndex: number): GridCoord {
  const idx = ((trackIndex % LUDO_TRACK_LENGTH) + LUDO_TRACK_LENGTH) % LUDO_TRACK_LENGTH;
  if (idx <= 7) return { row: 0, col: idx };
  if (idx <= 14) return { row: idx - 7, col: 7 };
  if (idx <= 21) return { row: 7, col: 7 - (idx - 14) };
  return { row: 7 - (idx - 21), col: 0 };
}

/**
 * Reverse lookup from 8x8 cell coordinate to outer track index (or null).
 */
export function gridToTrackIndex(row: number, col: number): number | null {
  if (row === 0 && col >= 0 && col <= 7) return col;
  if (col === 7 && row >= 1 && row <= 7) return 7 + row;
  if (row === 7 && col >= 0 && col <= 6) return 14 + (7 - col);
  if (col === 0 && row >= 1 && row <= 6) return 21 + (7 - row);
  return null;
}

/**
 * Player A home stretch runs straight down col 3 (rows 1..4).
 * Player B home stretch runs straight up col 4 (rows 6..3).
 */
export function homeStretchCoord(side: 'a' | 'b', relPos: number): GridCoord | null {
  if (relPos < 28 || relPos > 31) return null;
  const step = relPos - 27; // 1..4
  if (side === 'a') {
    return { row: step, col: 3 };
  }
  return { row: 7 - step, col: 4 };
}

export function gridToHomeStretch(row: number, col: number): { side: 'a' | 'b'; relPos: number } | null {
  if (col === 3 && row >= 1 && row <= 4) {
    return { side: 'a', relPos: 27 + row };
  }
  if (col === 4 && row >= 3 && row <= 6) {
    return { side: 'b', relPos: 27 + (7 - row) };
  }
  return null;
}

export function isSafeTrackSquare(trackIndex: number): boolean {
  const idx = ((trackIndex % LUDO_TRACK_LENGTH) + LUDO_TRACK_LENGTH) % LUDO_TRACK_LENGTH;
  return LUDO_SAFE_SQUARES.includes(idx);
}

export function relativeToGlobalTrack(startSquare: number, relPos: number): number | null {
  if (relPos < 0 || relPos > 27) return null;
  return (startSquare + relPos) % LUDO_TRACK_LENGTH;
}

export function getLegalTokenIndices(tokens: ReadonlyArray<number>, die: number | null): number[] {
  if (die === null || !Number.isInteger(die) || die < 1 || die > 6) return [];
  if (tokens.length !== LUDO_TOKENS_PER_PLAYER) return [];
  const legal: number[] = [];
  for (let i = 0; i < LUDO_TOKENS_PER_PLAYER; i += 1) {
    const pos = tokens[i];
    if (pos === LUDO_YARD_POS || pos === LUDO_RANSOM_POS) {
      if (die === 6) legal.push(i);
    } else if (pos >= 0 && pos < LUDO_FINISH_POS && pos + die <= LUDO_FINISH_POS) {
      legal.push(i);
    }
  }
  return legal;
}

export function parseLudoConfig(raw: unknown, playerA: string, playerB: string): LudoConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const startsRaw =
    obj.start_squares && typeof obj.start_squares === 'object'
      ? (obj.start_squares as Record<string, unknown>)
      : {};
  const startA = typeof startsRaw[playerA] === 'number' ? (startsRaw[playerA] as number) : LUDO_START_A;
  const startB = typeof startsRaw[playerB] === 'number' ? (startsRaw[playerB] as number) : LUDO_START_B;
  const safeSquares = Array.isArray(obj.safe_squares)
    ? obj.safe_squares.filter((n): n is number => typeof n === 'number')
    : [...LUDO_SAFE_SQUARES];

  return {
    track_length: typeof obj.track_length === 'number' ? obj.track_length : LUDO_TRACK_LENGTH,
    home_length: typeof obj.home_length === 'number' ? obj.home_length : LUDO_HOME_LENGTH,
    tokens_per_player:
      typeof obj.tokens_per_player === 'number' ? obj.tokens_per_player : LUDO_TOKENS_PER_PLAYER,
    safe_squares: safeSquares,
    start_squares: {
      [playerA]: startA,
      [playerB]: startB,
    },
  };
}

function parseTokenArray(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length !== LUDO_TOKENS_PER_PLAYER) {
    return [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  }
  return raw.map((val) =>
    typeof val === 'number' && Number.isInteger(val) ? val : LUDO_YARD_POS
  );
}

export function parseLudoPublicState(raw: unknown, playerA: string, playerB: string): LudoPublicState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const phaseRaw = obj.phase;
  const phase: LudoPhase =
    phaseRaw === 'awaiting_move' ||
    phaseRaw === 'awaiting_ransom_prompt' ||
    phaseRaw === 'completed'
      ? phaseRaw
      : 'awaiting_roll';

  const tokensRaw =
    obj.tokens && typeof obj.tokens === 'object'
      ? (obj.tokens as Record<string, unknown>)
      : {};

  const pendingDie =
    typeof obj.pending_die === 'number' &&
    Number.isInteger(obj.pending_die) &&
    obj.pending_die >= 1 &&
    obj.pending_die <= 6
      ? obj.pending_die
      : null;

  const legalTokens = Array.isArray(obj.legal_tokens)
    ? obj.legal_tokens.filter((n): n is number => typeof n === 'number' && Number.isInteger(n))
    : [];

  const consecutiveSixes =
    typeof obj.consecutive_sixes === 'number' && Number.isInteger(obj.consecutive_sixes)
      ? obj.consecutive_sixes
      : 0;

  let pendingRansom: LudoPendingRansom | null = null;
  if (obj.pending_ransom && typeof obj.pending_ransom === 'object') {
    const pr = obj.pending_ransom as Record<string, unknown>;
    if (typeof pr.victim_id === 'string' && Array.isArray(pr.token_indices)) {
      pendingRansom = {
        victim_id: pr.victim_id,
        token_indices: pr.token_indices.filter(
          (n): n is number => typeof n === 'number' && Number.isInteger(n)
        ),
        square: typeof pr.square === 'number' ? pr.square : 0,
      };
    }
  }

  const heldRansoms: Record<string, Record<string, LudoHeldRansom>> = {};
  if (obj.held_ransoms && typeof obj.held_ransoms === 'object') {
    const hrObj = obj.held_ransoms as Record<string, unknown>;
    for (const [playerId, playerMap] of Object.entries(hrObj)) {
      if (!playerMap || typeof playerMap !== 'object') continue;
      const cleaned: Record<string, LudoHeldRansom> = {};
      for (const [tokKey, entryRaw] of Object.entries(playerMap as Record<string, unknown>)) {
        if (!entryRaw || typeof entryRaw !== 'object') continue;
        const entry = entryRaw as Record<string, unknown>;
        cleaned[tokKey] = {
          status: entry.status === 'held' ? 'held' : 'pending_prompt',
          prompt: typeof entry.prompt === 'string' ? entry.prompt : null,
          set_by: typeof entry.set_by === 'string' ? entry.set_by : undefined,
          square: typeof entry.square === 'number' ? entry.square : undefined,
          at: typeof entry.at === 'string' ? entry.at : undefined,
          set_at: typeof entry.set_at === 'string' ? entry.set_at : undefined,
        };
      }
      heldRansoms[playerId] = cleaned;
    }
  }

  const ransomLog: LudoRansomLogEntry[] = [];
  if (Array.isArray(obj.ransom_log)) {
    for (const entryRaw of obj.ransom_log) {
      if (!entryRaw || typeof entryRaw !== 'object') continue;
      const e = entryRaw as Record<string, unknown>;
      if (typeof e.prompt !== 'string' || typeof e.by_id !== 'string') continue;
      ransomLog.push({
        action: e.action === 'accepted' ? 'accepted' : 'set',
        by_id: e.by_id,
        victim_id: typeof e.victim_id === 'string' ? e.victim_id : '',
        token_indices: Array.isArray(e.token_indices)
          ? e.token_indices.filter((n): n is number => typeof n === 'number')
          : [],
        prompt: e.prompt,
        at: typeof e.at === 'string' ? e.at : '',
      });
    }
  }

  let lastRoll: LudoLastRoll | null = null;
  if (obj.last_roll && typeof obj.last_roll === 'object') {
    const lr = obj.last_roll as Record<string, unknown>;
    if (typeof lr.actor_id === 'string' && typeof lr.die === 'number') {
      lastRoll = {
        actor_id: lr.actor_id,
        die: lr.die,
        forfeited: Boolean(lr.forfeited),
        auto_passed: Boolean(lr.auto_passed),
        turn_number: typeof lr.turn_number === 'number' ? lr.turn_number : 0,
      };
    }
  }

  return {
    phase,
    tokens: {
      [playerA]: parseTokenArray(tokensRaw[playerA]),
      [playerB]: parseTokenArray(tokensRaw[playerB]),
    },
    pending_die: pendingDie,
    legal_tokens: legalTokens,
    consecutive_sixes: consecutiveSixes,
    pending_ransom: pendingRansom,
    held_ransoms: heldRansoms,
    ransom_log: ransomLog,
    last_roll: lastRoll,
  };
}
