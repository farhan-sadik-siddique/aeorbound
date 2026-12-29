import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const QUARTO_SIZE = 4;

export interface QuartoTraits {
  tall: boolean;
  dark: boolean;
  round: boolean;
  solid: boolean;
}

export interface QuartoPublicState {
  phase: 'select_piece' | 'place_piece';
  board: Array<Array<number | null>>;
  available_pieces: number[];
  pending_piece: number | null;
  last_move: { row: number; col: number; piece: number; by: string } | null;
  winning_cells: Array<[number, number]> | null;
  outcome: 'win' | 'draw' | null;
}

export interface QuartoRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

/**
 * Decodes binary trait bits for piece 0..15:
 * bit0 = tall, bit1 = dark, bit2 = round, bit3 = solid.
 */
export function decodeQuartoPiece(piece: number): QuartoTraits {
  return {
    tall: Boolean(piece & 1),
    dark: Boolean(piece & 2),
    round: Boolean(piece & 4),
    solid: Boolean(piece & 8),
  };
}

export function findQuartoWin(
  board: ReadonlyArray<ReadonlyArray<number | null>>
): Array<[number, number]> | null {
  const lines: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[0, 0], [0, 1], [0, 2], [0, 3]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[3, 0], [3, 1], [3, 2], [3, 3]],
    [[0, 0], [1, 0], [2, 0], [3, 0]],
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[0, 3], [1, 3], [2, 3], [3, 3]],
    [[0, 0], [1, 1], [2, 2], [3, 3]],
    [[0, 3], [1, 2], [2, 1], [3, 0]],
  ];

  for (const line of lines) {
    const vals = line.map(([r, c]) => board[r]?.[c]);
    if (vals.some((v) => typeof v !== 'number')) continue;
    const [a, b, c, d] = vals as [number, number, number, number];
    const sharedOne = (a & b & c & d) !== 0;
    const sharedZero = (~a & ~b & ~c & ~d & 15) !== 0;
    if (sharedOne || sharedZero) {
      return line.map(([r, c]) => [r, c]);
    }
  }
  return null;
}

export function parseQuartoPublicState(raw: unknown): QuartoPublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const board: Array<Array<number | null>> =
    Array.isArray(rec.board) && rec.board.length === QUARTO_SIZE
      ? rec.board.map((row) =>
          Array.isArray(row) && row.length === QUARTO_SIZE
            ? row.map((v) => (typeof v === 'number' && v >= 0 && v <= 15 ? v : null))
            : Array.from({ length: QUARTO_SIZE }, () => null)
        )
      : Array.from({ length: QUARTO_SIZE }, () =>
          Array.from({ length: QUARTO_SIZE }, () => null)
        );

  const available_pieces = Array.isArray(rec.available_pieces)
    ? rec.available_pieces.filter((v): v is number => typeof v === 'number' && v >= 0 && v <= 15)
    : Array.from({ length: 16 }, (_, i) => i);

  const lastRaw =
    rec.last_move && typeof rec.last_move === 'object'
      ? (rec.last_move as Record<string, unknown>)
      : null;
  const last_move =
    lastRaw &&
    typeof lastRaw.row === 'number' &&
    typeof lastRaw.col === 'number' &&
    typeof lastRaw.piece === 'number'
      ? {
          row: lastRaw.row,
          col: lastRaw.col,
          piece: lastRaw.piece,
          by: typeof lastRaw.by === 'string' ? lastRaw.by : '',
        }
      : null;

  let winning_cells: Array<[number, number]> | null = null;
  if (Array.isArray(rec.winning_cells)) {
    const parsed: Array<[number, number]> = [];
    for (const pair of rec.winning_cells) {
      if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'number' && typeof pair[1] === 'number') {
        parsed.push([pair[0], pair[1]]);
      }
    }
    if (parsed.length === 4) winning_cells = parsed;
  }

  return {
    phase: rec.phase === 'place_piece' ? 'place_piece' : 'select_piece',
    board,
    available_pieces,
    pending_piece: typeof rec.pending_piece === 'number' ? rec.pending_piece : null,
    last_move,
    winning_cells,
    outcome: rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null,
  };
}
