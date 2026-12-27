import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const EMPIRE_BOARD_SIZE = 16;
export const EMPIRE_STARTING_CASH = 600;
export const EMPIRE_START_BONUS = 200;
export const EMPIRE_REST_BONUS = 40;
export const EMPIRE_TARGET_NET_WORTH = 1600;
export const EMPIRE_TURN_CAP = 32;
export const EMPIRE_MAX_LEVEL = 3;

export type EmpirePhase = 'awaiting_roll' | 'awaiting_decision' | 'completed';
export type EmpireTileKind = 'start' | 'property' | 'match' | 'surprise' | 'rest';
export type EmpirePendingAction = 'buy' | 'upgrade';
export type EmpireWinReason = 'net_worth_goal' | 'bankruptcy' | 'turn_cap';

export interface EmpireTileSpec {
  index: number;
  kind: EmpireTileKind;
  price?: number;
  rents?: readonly [number, number, number];
  upgrades?: readonly [number, number];
}

export interface EmpirePropertyState {
  owner: string;
  level: number;
  invested: number;
}

export interface EmpireLastRoll {
  actor_id: string;
  die: number;
  from_tile: number;
  to_tile: number;
  passed_start: boolean;
}

export interface EmpireLastCard {
  actor_id: string;
  deck: 'match' | 'surprise';
  card_id: string;
  delta_actor: number;
  delta_partner: number;
  note: string | null;
  upgraded_tile: number | null;
}

export interface EmpireLogEntry {
  actor_id: string;
  event: string;
  tile?: number;
  die?: number;
  amount?: number;
  partner_amount?: number;
  level?: number;
  deck?: 'match' | 'surprise';
  card_id?: string;
  action?: string;
  rent_due?: number;
  to_id?: string;
}

export interface EmpireConfig {
  board_size: number;
  starting_cash: number;
  start_bonus: number;
  rest_bonus: number;
  target_net_worth: number;
  turn_cap: number;
  max_level: number;
}

export interface EmpirePublicState {
  phase: EmpirePhase;
  positions: Record<string, number>;
  cash: Record<string, number>;
  net_worth: Record<string, number>;
  properties: Record<string, EmpirePropertyState>;
  turns_taken: number;
  pending_tile: number | null;
  pending_action: EmpirePendingAction | null;
  last_roll: EmpireLastRoll | null;
  last_card: EmpireLastCard | null;
  win_reason: EmpireWinReason | null;
  log: EmpireLogEntry[];
}

export interface EmpireRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export interface PerimeterCoord {
  row: number;
  col: number;
}

/**
 * Authoritative client mirror of server-side tile economics (tiles 0..15).
 * Server RPCs remain the sole source of truth for prices, rents, and mutations.
 */
export const EMPIRE_TILES: ReadonlyArray<EmpireTileSpec> = [
  { index: 0, kind: 'start' },
  { index: 1, kind: 'property', price: 120, rents: [50, 100, 170], upgrades: [80, 120] },
  { index: 2, kind: 'property', price: 140, rents: [60, 120, 200], upgrades: [90, 130] },
  { index: 3, kind: 'match' },
  { index: 4, kind: 'property', price: 160, rents: [70, 140, 230], upgrades: [100, 140] },
  { index: 5, kind: 'property', price: 180, rents: [80, 160, 260], upgrades: [110, 150] },
  { index: 6, kind: 'surprise' },
  { index: 7, kind: 'property', price: 200, rents: [90, 180, 290], upgrades: [120, 160] },
  { index: 8, kind: 'rest' },
  { index: 9, kind: 'property', price: 220, rents: [100, 200, 320], upgrades: [130, 170] },
  { index: 10, kind: 'match' },
  { index: 11, kind: 'property', price: 240, rents: [110, 220, 350], upgrades: [140, 180] },
  { index: 12, kind: 'property', price: 260, rents: [120, 240, 380], upgrades: [150, 190] },
  { index: 13, kind: 'surprise' },
  { index: 14, kind: 'property', price: 280, rents: [130, 260, 410], upgrades: [160, 200] },
  { index: 15, kind: 'property', price: 300, rents: [140, 280, 440], upgrades: [170, 210] },
];

/**
 * Clockwise 16-tile loop mapped onto the perimeter of a 5x5 grid:
 *   - Top row    (r=0, c=0..4): 0..4
 *   - Right col  (r=1..4, c=4): 5..8
 *   - Bottom row (r=4, c=3..0): 9..12
 *   - Left col   (r=3..1, c=0): 13..15
 */
export function empireTileToGrid(index: number): PerimeterCoord {
  if (index >= 0 && index <= 4) return { row: 0, col: index };
  if (index >= 5 && index <= 8) return { row: index - 4, col: 4 };
  if (index >= 9 && index <= 12) return { row: 4, col: 12 - index };
  if (index >= 13 && index <= 15) return { row: 16 - index, col: 0 };
  return { row: 0, col: 0 };
}

export function gridToEmpireTile(row: number, col: number): number | null {
  if (row === 0 && col >= 0 && col <= 4) return col;
  if (col === 4 && row >= 1 && row <= 4) return row + 4;
  if (row === 4 && col >= 0 && col <= 3) return 12 - col;
  if (col === 0 && row >= 1 && row <= 3) return 16 - row;
  return null;
}

export function getEmpireTileSpec(index: number): EmpireTileSpec {
  return EMPIRE_TILES[((index % EMPIRE_BOARD_SIZE) + EMPIRE_BOARD_SIZE) % EMPIRE_BOARD_SIZE];
}

export function getEmpireUpgradeCost(tileIndex: number, currentLevel: number): number | null {
  const spec = getEmpireTileSpec(tileIndex);
  if (!spec.upgrades || currentLevel < 1 || currentLevel >= EMPIRE_MAX_LEVEL) return null;
  return spec.upgrades[currentLevel - 1] ?? null;
}

export function getEmpireRent(tileIndex: number, level: number): number {
  const spec = getEmpireTileSpec(tileIndex);
  if (!spec.rents) return 0;
  const clamped = Math.max(1, Math.min(EMPIRE_MAX_LEVEL, level));
  return spec.rents[clamped - 1] ?? 0;
}

export function computeNetWorth(
  cash: number,
  properties: Record<string, EmpirePropertyState>,
  ownerId: string
): number {
  let total = cash;
  for (const prop of Object.values(properties)) {
    if (prop.owner === ownerId) {
      total += prop.invested;
    }
  }
  return total;
}

export function countOwnedProperties(
  properties: Record<string, EmpirePropertyState>,
  ownerId: string
): number {
  let count = 0;
  for (const prop of Object.values(properties)) {
    if (prop.owner === ownerId) {
      count += 1;
    }
  }
  return count;
}

export function parseEmpireConfig(raw: unknown): EmpireConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = (key: string, fallback: number): number =>
    typeof obj[key] === 'number' && Number.isFinite(obj[key] as number)
      ? (obj[key] as number)
      : fallback;

  return {
    board_size: num('board_size', EMPIRE_BOARD_SIZE),
    starting_cash: num('starting_cash', EMPIRE_STARTING_CASH),
    start_bonus: num('start_bonus', EMPIRE_START_BONUS),
    rest_bonus: num('rest_bonus', EMPIRE_REST_BONUS),
    target_net_worth: num('target_net_worth', EMPIRE_TARGET_NET_WORTH),
    turn_cap: num('turn_cap', EMPIRE_TURN_CAP),
    max_level: num('max_level', EMPIRE_MAX_LEVEL),
  };
}

export function parseEmpirePublicState(
  raw: unknown,
  playerA: string,
  playerB: string
): EmpirePublicState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const phase: EmpirePhase =
    obj.phase === 'awaiting_decision' || obj.phase === 'completed'
      ? obj.phase
      : 'awaiting_roll';

  const readPlayerNumMap = (value: unknown, fallback: number): Record<string, number> => {
    const rec = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    return {
      [playerA]: typeof rec[playerA] === 'number' ? (rec[playerA] as number) : fallback,
      [playerB]: typeof rec[playerB] === 'number' ? (rec[playerB] as number) : fallback,
    };
  };

  const rawProps =
    obj.properties && typeof obj.properties === 'object'
      ? (obj.properties as Record<string, unknown>)
      : {};
  const properties: Record<string, EmpirePropertyState> = {};
  for (const [key, val] of Object.entries(rawProps)) {
    if (!val || typeof val !== 'object') continue;
    const p = val as Record<string, unknown>;
    if (typeof p.owner === 'string' && typeof p.level === 'number') {
      properties[key] = {
        owner: p.owner,
        level: p.level,
        invested: typeof p.invested === 'number' ? p.invested : 0,
      };
    }
  }

  const cash = readPlayerNumMap(obj.cash, EMPIRE_STARTING_CASH);
  const netWorth =
    obj.net_worth && typeof obj.net_worth === 'object'
      ? readPlayerNumMap(obj.net_worth, EMPIRE_STARTING_CASH)
      : {
          [playerA]: computeNetWorth(cash[playerA], properties, playerA),
          [playerB]: computeNetWorth(cash[playerB], properties, playerB),
        };

  const pendingAction: EmpirePendingAction | null =
    obj.pending_action === 'buy' || obj.pending_action === 'upgrade'
      ? obj.pending_action
      : null;

  const winReason: EmpireWinReason | null =
    obj.win_reason === 'net_worth_goal' ||
    obj.win_reason === 'bankruptcy' ||
    obj.win_reason === 'turn_cap'
      ? obj.win_reason
      : null;

  const lastRoll =
    obj.last_roll && typeof obj.last_roll === 'object'
      ? (obj.last_roll as EmpireLastRoll)
      : null;

  const lastCard =
    obj.last_card && typeof obj.last_card === 'object'
      ? (obj.last_card as EmpireLastCard)
      : null;

  const log = Array.isArray(obj.log) ? (obj.log as EmpireLogEntry[]) : [];

  return {
    phase,
    positions: readPlayerNumMap(obj.positions, 0),
    cash,
    net_worth: netWorth,
    properties,
    turns_taken: typeof obj.turns_taken === 'number' ? obj.turns_taken : 0,
    pending_tile: typeof obj.pending_tile === 'number' ? obj.pending_tile : null,
    pending_action: pendingAction,
    last_roll: lastRoll,
    last_card: lastCard,
    win_reason: winReason,
    log,
  };
}
