import type { GameMoveRow, GameSessionRow } from './gameTypes';

export type MindSyncPhase = 'awaiting_clue' | 'awaiting_guess' | 'completed';

export interface MindSyncReveal {
  round: number;
  card_id: string;
  clue_giver_id: string;
  guesser_id: string;
  clue: string;
  target: number;
  guess: number;
  diff: number;
  points: number;
}

export interface MindSyncPublicState {
  phase: MindSyncPhase;
  round: number;
  total_rounds: number;
  deck: string[];
  card_id: string;
  clue_giver_id: string;
  guesser_id: string;
  clue: string | null;
  scores: Record<string, number>;
  bullseyes: Record<string, number>;
  total_diff: Record<string, number>;
  team_score: number;
  last_reveal: MindSyncReveal | null;
  rounds: MindSyncReveal[];
}

export interface MindSyncTargetPayload {
  round: number;
  card_id: string;
  target: number;
}

export interface MindSyncRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
  reveal?: MindSyncReveal;
}

export const MIND_SYNC_TOTAL_ROUNDS = 5;
export const MIND_SYNC_MAX_CLUE_LENGTH = 80;

export function clampDialValue(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function scoreMindSyncDiff(diff: number): number {
  const absDiff = Math.abs(Math.round(diff));
  if (absDiff <= 3) return 4;
  if (absDiff <= 8) return 3;
  if (absDiff <= 14) return 2;
  if (absDiff <= 22) return 1;
  return 0;
}

/** Convert dial value 0..100 to angle in radians from left (PI) to right (0). */
export function dialValueToRadians(value: number): number {
  const clamped = clampDialValue(value);
  return Math.PI * (1 - clamped / 100);
}

/** Convert dial value 0..100 to cartesian point on a semicircle centered at (cx, cy). */
export function dialPoint(cx: number, cy: number, radius: number, value: number): { x: number; y: number } {
  const rad = dialValueToRadians(value);
  return {
    x: cx + radius * Math.cos(rad),
    y: cy - radius * Math.sin(rad),
  };
}

/** SVG path for an arc wedge between two dial values (0..100). */
export function buildWedgePath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startValue: number,
  endValue: number
): string {
  const lo = clampDialValue(Math.min(startValue, endValue));
  const hi = clampDialValue(Math.max(startValue, endValue));
  if (hi <= lo) return '';

  const p1 = dialPoint(cx, cy, outerRadius, lo);
  const p2 = dialPoint(cx, cy, outerRadius, hi);
  const p3 = dialPoint(cx, cy, innerRadius, hi);
  const p4 = dialPoint(cx, cy, innerRadius, lo);
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerRadius} ${outerRadius} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerRadius} ${innerRadius} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/** Map a pointer event client coordinate relative to the SVG dial rect into 0..100. */
export function pointerToDialValue(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): number {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height * (148 / 172);
  const dx = clientX - cx;
  const dy = Math.max(0, cy - clientY);
  const angle = Math.atan2(dy, dx); // 0 on right, PI on left
  const normalized = (1 - angle / Math.PI) * 100;
  return clampDialValue(normalized);
}

function parseReveal(raw: unknown): MindSyncReveal | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.target !== 'number' || typeof obj.guess !== 'number') return null;
  return {
    round: typeof obj.round === 'number' ? obj.round : 1,
    card_id: typeof obj.card_id === 'string' ? obj.card_id : 'ms01',
    clue_giver_id: typeof obj.clue_giver_id === 'string' ? obj.clue_giver_id : '',
    guesser_id: typeof obj.guesser_id === 'string' ? obj.guesser_id : '',
    clue: typeof obj.clue === 'string' ? obj.clue : '',
    target: clampDialValue(obj.target),
    guess: clampDialValue(obj.guess),
    diff: typeof obj.diff === 'number' ? obj.diff : Math.abs(obj.target - obj.guess),
    points: typeof obj.points === 'number' ? obj.points : 0,
  };
}

export function parseMindSyncPublicState(
  raw: unknown,
  playerA: string,
  playerB: string
): MindSyncPublicState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const phaseRaw = obj.phase;
  const phase: MindSyncPhase =
    phaseRaw === 'awaiting_guess' || phaseRaw === 'completed' ? phaseRaw : 'awaiting_clue';
  const deck = Array.isArray(obj.deck)
    ? obj.deck.filter((item): item is string => typeof item === 'string')
    : [];
  const rounds = Array.isArray(obj.rounds)
    ? obj.rounds.map(parseReveal).filter((r): r is MindSyncReveal => r !== null)
    : [];

  const numMap = (src: unknown): Record<string, number> => {
    const out: Record<string, number> = { [playerA]: 0, [playerB]: 0 };
    if (src && typeof src === 'object') {
      const m = src as Record<string, unknown>;
      if (typeof m[playerA] === 'number') out[playerA] = m[playerA];
      if (typeof m[playerB] === 'number') out[playerB] = m[playerB];
    }
    return out;
  };

  return {
    phase,
    round: typeof obj.round === 'number' ? obj.round : 1,
    total_rounds: typeof obj.total_rounds === 'number' ? obj.total_rounds : MIND_SYNC_TOTAL_ROUNDS,
    deck,
    card_id: typeof obj.card_id === 'string' ? obj.card_id : 'ms01',
    clue_giver_id: typeof obj.clue_giver_id === 'string' ? obj.clue_giver_id : playerA,
    guesser_id: typeof obj.guesser_id === 'string' ? obj.guesser_id : playerB,
    clue: typeof obj.clue === 'string' ? obj.clue : null,
    scores: numMap(obj.scores),
    bullseyes: numMap(obj.bullseyes),
    total_diff: numMap(obj.total_diff),
    team_score: typeof obj.team_score === 'number' ? obj.team_score : 0,
    last_reveal: parseReveal(obj.last_reveal),
    rounds,
  };
}
