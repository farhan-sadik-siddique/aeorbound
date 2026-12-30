import type { Database } from '../../types/database';

export type GameKind =
  | 'buried_treasure'
  | 'ransom_ludo'
  | 'our_little_empire'
  | 'mind_sync'
  | 'word_race'
  | 'dots_boxes'
  | 'four_in_a_row'
  | 'mancala'
  | 'reversi'
  | 'quarto'
  | 'chess';
export type GameStatus = 'setup' | 'active' | 'completed' | 'cancelled';
export type DigTemperature = 'hit' | 'burning' | 'warm' | 'cool' | 'cold';

export interface GridSpot {
  x: number;
  y: number;
}

export interface BuriedBoardSecret {
  spots: GridSpot[];
  clue: string | null;
}

export interface BuriedGameConfig {
  grid_size: number;
  spots_per_player: number;
}

export interface BuriedGamePublicState {
  locked_players?: string[];
  found_counts?: Record<string, number>;
  revealed_boards?: Record<string, BuriedBoardSecret> | null;
}

export interface DigMoveResult {
  outcome: 'hit' | 'miss';
  distance: number;
  temperature: DigTemperature;
  found_count: number;
  remaining_count: number;
  won: boolean;
}

export type GameSessionRow = Database['public']['Tables']['game_sessions']['Row'];
export type GameMoveRow = Database['public']['Tables']['game_moves']['Row'];
export type CouponRow = Database['public']['Tables']['coupons']['Row'];

export interface DigRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export interface ClaimRewardRpcResponse {
  session: GameSessionRow;
  coupon: CouponRow;
}

export const BURIED_GRID_SIZE = 6;
export const BURIED_SPOTS_PER_PLAYER = 3;
export const BURIED_MAX_CLUE_LENGTH = 140;
export const GAME_MAX_REWARD_TITLE = 80;
export const GAME_MAX_REWARD_DESC = 240;

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function spotKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function formatSpotLabel(x: number, y: number): string {
  const col = COL_LABELS[x] ?? String(x + 1);
  return `${col}${y + 1}`;
}

export function toggleSpotSelection(
  current: ReadonlyArray<GridSpot>,
  target: GridSpot,
  maxSpots: number = BURIED_SPOTS_PER_PLAYER,
  gridSize: number = BURIED_GRID_SIZE
): GridSpot[] {
  if (
    !Number.isInteger(target.x) ||
    !Number.isInteger(target.y) ||
    target.x < 0 ||
    target.x >= gridSize ||
    target.y < 0 ||
    target.y >= gridSize
  ) {
    return [...current];
  }
  const key = spotKey(target.x, target.y);
  const existingIdx = current.findIndex((s) => spotKey(s.x, s.y) === key);
  if (existingIdx >= 0) {
    return current.filter((_, idx) => idx !== existingIdx);
  }
  if (current.length >= maxSpots) {
    return [...current];
  }
  return [...current, { x: target.x, y: target.y }];
}

export function isValidSpotSelection(
  spots: ReadonlyArray<GridSpot>,
  required: number = BURIED_SPOTS_PER_PLAYER,
  gridSize: number = BURIED_GRID_SIZE
): boolean {
  if (spots.length !== required) return false;
  const seen = new Set<string>();
  for (const spot of spots) {
    if (
      !Number.isInteger(spot.x) ||
      !Number.isInteger(spot.y) ||
      spot.x < 0 ||
      spot.x >= gridSize ||
      spot.y < 0 ||
      spot.y >= gridSize
    ) {
      return false;
    }
    const key = spotKey(spot.x, spot.y);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export function parseBuriedConfig(raw: unknown): BuriedGameConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const gridSize =
    typeof obj.grid_size === 'number' && Number.isInteger(obj.grid_size) && obj.grid_size >= 3 && obj.grid_size <= 8
      ? obj.grid_size
      : BURIED_GRID_SIZE;
  const spots =
    typeof obj.spots_per_player === 'number' &&
    Number.isInteger(obj.spots_per_player) &&
    obj.spots_per_player >= 1 &&
    obj.spots_per_player <= 6
      ? obj.spots_per_player
      : BURIED_SPOTS_PER_PLAYER;
  return { grid_size: gridSize, spots_per_player: spots };
}

export function parsePublicState(raw: unknown): BuriedGamePublicState {
  if (!raw || typeof raw !== 'object') return {};
  return raw as BuriedGamePublicState;
}

export function parseBoardSecret(raw: unknown): BuriedBoardSecret | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.spots)) return null;
  const spots: GridSpot[] = [];
  for (const item of obj.spots) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.x === 'number' && typeof p.y === 'number') {
      spots.push({ x: p.x, y: p.y });
    }
  }
  const clue = typeof obj.clue === 'string' && obj.clue.trim().length > 0 ? obj.clue : null;
  return { spots, clue };
}

export function parseMovePayload(raw: unknown): GridSpot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.x !== 'number' || typeof obj.y !== 'number') return null;
  return { x: obj.x, y: obj.y };
}

export function parseMoveResult(raw: unknown): DigMoveResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const temp = obj.temperature;
  if (
    temp !== 'hit' &&
    temp !== 'burning' &&
    temp !== 'warm' &&
    temp !== 'cool' &&
    temp !== 'cold'
  ) {
    return null;
  }
  return {
    outcome: obj.outcome === 'hit' ? 'hit' : 'miss',
    distance: typeof obj.distance === 'number' ? obj.distance : 0,
    temperature: temp,
    found_count: typeof obj.found_count === 'number' ? obj.found_count : 0,
    remaining_count: typeof obj.remaining_count === 'number' ? obj.remaining_count : 0,
    won: Boolean(obj.won),
  };
}

export function temperatureSymbol(temp: DigTemperature): string {
  switch (temp) {
    case 'hit':
      return 'X';
    case 'burning':
      return '3';
    case 'warm':
      return '2';
    case 'cool':
      return '1';
    case 'cold':
      return '0';
  }
}
