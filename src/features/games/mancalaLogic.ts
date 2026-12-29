import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const MANCALA_INITIAL_PITS: ReadonlyArray<number> = [
  4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0,
];

export interface MancalaPublicState {
  pits: number[];
  last_pit: number | null;
  last_landed: number | null;
  free_turn: boolean;
  captured: number;
  outcome: 'win' | 'draw' | null;
}

export interface MancalaRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export function isOwnedMancalaPit(pit: number, isPlayerA: boolean): boolean {
  if (!Number.isInteger(pit)) return false;
  return isPlayerA ? pit >= 0 && pit <= 5 : pit >= 7 && pit <= 12;
}

export function mancalaStoreIndex(isPlayerA: boolean): number {
  return isPlayerA ? 6 : 13;
}

export function mancalaBottomRowPits(isPlayerA: boolean): number[] {
  return isPlayerA ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
}

export function mancalaTopRowPits(isPlayerA: boolean): number[] {
  return isPlayerA ? [12, 11, 10, 9, 8, 7] : [5, 4, 3, 2, 1, 0];
}

export function simulateMancalaSow(
  pitsInput: ReadonlyArray<number>,
  pit: number,
  isPlayerA: boolean
): { pits: number[]; lastLanded: number; freeTurn: boolean; captured: number } {
  const pits = [...pitsInput];
  const myStore = isPlayerA ? 6 : 13;
  const oppStore = isPlayerA ? 13 : 6;
  let seeds = pits[pit] ?? 0;
  pits[pit] = 0;
  let idx = pit;

  while (seeds > 0) {
    idx = (idx + 1) % 14;
    if (idx === oppStore) continue;
    pits[idx] += 1;
    seeds -= 1;
  }

  let captured = 0;
  if (isOwnedMancalaPit(idx, isPlayerA) && pits[idx] === 1) {
    const oppPit = 12 - idx;
    if (pits[oppPit] > 0) {
      captured = pits[oppPit] + 1;
      pits[myStore] += captured;
      pits[idx] = 0;
      pits[oppPit] = 0;
    }
  }

  return {
    pits,
    lastLanded: idx,
    freeTurn: idx === myStore,
    captured,
  };
}

export function parseMancalaPublicState(raw: unknown): MancalaPublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pits =
    Array.isArray(rec.pits) && rec.pits.length === 14
      ? rec.pits.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
      : [...MANCALA_INITIAL_PITS];

  return {
    pits,
    last_pit: typeof rec.last_pit === 'number' ? rec.last_pit : null,
    last_landed: typeof rec.last_landed === 'number' ? rec.last_landed : null,
    free_turn: Boolean(rec.free_turn),
    captured: typeof rec.captured === 'number' ? rec.captured : 0,
    outcome: rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null,
  };
}
