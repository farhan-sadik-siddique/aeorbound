import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const FOUR_IN_ROW_ROWS = 6;
export const FOUR_IN_ROW_COLS = 7;

export interface FourInRowLastMove {
  row: number;
  col: number;
  by: string;
}

export interface FourInRowPublicState {
  rows: number;
  cols: number;
  board: Array<Array<string | null>>;
  last_move: FourInRowLastMove | null;
  winning_cells: Array<[number, number]> | null;
  outcome: 'win' | 'draw' | null;
}

export interface FourInRowRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export function createEmptyFourInRowBoard(
  rows = FOUR_IN_ROW_ROWS,
  cols = FOUR_IN_ROW_COLS
): Array<Array<string | null>> {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
}

export function isColumnPlayable(
  board: ReadonlyArray<ReadonlyArray<string | null>>,
  col: number
): boolean {
  if (!Number.isInteger(col) || col < 0 || board.length === 0) return false;
  if (col >= board[0].length) return false;
  return board[0][col] === null;
}

export function findDropRow(
  board: ReadonlyArray<ReadonlyArray<string | null>>,
  col: number
): number {
  if (!Number.isInteger(col) || col < 0 || board.length === 0) return -1;
  for (let r = board.length - 1; r >= 0; r -= 1) {
    if (board[r]?.[col] === null) return r;
  }
  return -1;
}

export function findFourInRowWin(
  board: ReadonlyArray<ReadonlyArray<string | null>>,
  playerId: string
): Array<[number, number]> | null {
  const rows = board.length;
  const cols = rows > 0 ? board[0].length : 0;
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (board[r][c] !== playerId) continue;
      for (const [dr, dc] of dirs) {
        const cells: Array<[number, number]> = [[r, c]];
        let ok = true;
        for (let step = 1; step <= 3; step += 1) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || board[nr][nc] !== playerId) {
            ok = false;
            break;
          }
          cells.push([nr, nc]);
        }
        if (ok) return cells;
      }
    }
  }
  return null;
}

export function cellCoordKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function parseFourInRowPublicState(raw: unknown): FourInRowPublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rows = typeof rec.rows === 'number' ? rec.rows : FOUR_IN_ROW_ROWS;
  const cols = typeof rec.cols === 'number' ? rec.cols : FOUR_IN_ROW_COLS;

  let board = createEmptyFourInRowBoard(rows, cols);
  if (Array.isArray(rec.board) && rec.board.length === rows) {
    board = rec.board.map((rowArr) =>
      Array.isArray(rowArr) && rowArr.length === cols
        ? rowArr.map((cell) => (typeof cell === 'string' ? cell : null))
        : Array.from({ length: cols }, () => null)
    );
  }

  const lastRaw =
    rec.last_move && typeof rec.last_move === 'object'
      ? (rec.last_move as Record<string, unknown>)
      : null;
  const last_move: FourInRowLastMove | null =
    lastRaw && typeof lastRaw.row === 'number' && typeof lastRaw.col === 'number'
      ? {
          row: lastRaw.row,
          col: lastRaw.col,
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
    rows,
    cols,
    board,
    last_move,
    winning_cells,
    outcome: rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null,
  };
}
