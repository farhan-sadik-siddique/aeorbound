import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const REVERSI_SIZE = 8;

export interface ReversiLastMove {
  row: number;
  col: number;
  by: string;
}

export interface ReversiPublicState {
  board: Array<Array<string | null>>;
  scores: Record<string, number>;
  last_move: ReversiLastMove | null;
  last_flips: Array<[number, number]>;
  passed_player_id: string | null;
  outcome: 'win' | 'draw' | null;
}

export interface ReversiRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function createInitialReversiBoard(
  playerA: string,
  playerB: string
): Array<Array<string | null>> {
  const board: Array<Array<string | null>> = Array.from({ length: REVERSI_SIZE }, () =>
    Array.from({ length: REVERSI_SIZE }, () => null)
  );
  board[3][3] = playerB;
  board[3][4] = playerA;
  board[4][3] = playerA;
  board[4][4] = playerB;
  return board;
}

export function getReversiFlips(
  board: ReadonlyArray<ReadonlyArray<string | null>>,
  row: number,
  col: number,
  player: string,
  opponent: string
): Array<[number, number]> {
  if (row < 0 || row >= REVERSI_SIZE || col < 0 || col >= REVERSI_SIZE) return [];
  if (board[row]?.[col] !== null) return [];

  const flips: Array<[number, number]> = [];
  for (const [dr, dc] of DIRS) {
    let nr = row + dr;
    let nc = col + dc;
    const line: Array<[number, number]> = [];

    while (nr >= 0 && nr < REVERSI_SIZE && nc >= 0 && nc < REVERSI_SIZE) {
      const cell = board[nr][nc];
      if (cell === opponent) {
        line.push([nr, nc]);
        nr += dr;
        nc += dc;
      } else if (cell === player) {
        if (line.length > 0) flips.push(...line);
        break;
      } else {
        break;
      }
    }
  }
  return flips;
}

export function getLegalReversiMoves(
  board: ReadonlyArray<ReadonlyArray<string | null>>,
  player: string,
  opponent: string
): Set<string> {
  const set = new Set<string>();
  for (let r = 0; r < REVERSI_SIZE; r += 1) {
    for (let c = 0; c < REVERSI_SIZE; c += 1) {
      if (getReversiFlips(board, r, c, player, opponent).length > 0) {
        set.add(`${r},${c}`);
      }
    }
  }
  return set;
}

export function parseReversiPublicState(raw: unknown): ReversiPublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const board: Array<Array<string | null>> =
    Array.isArray(rec.board) && rec.board.length === REVERSI_SIZE
      ? rec.board.map((row) =>
          Array.isArray(row) && row.length === REVERSI_SIZE
            ? row.map((v) => (typeof v === 'string' ? v : null))
            : Array.from({ length: REVERSI_SIZE }, () => null)
        )
      : Array.from({ length: REVERSI_SIZE }, () =>
          Array.from({ length: REVERSI_SIZE }, () => null)
        );

  const scores: Record<string, number> = {};
  if (rec.scores && typeof rec.scores === 'object') {
    for (const [k, v] of Object.entries(rec.scores as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) scores[k] = v;
    }
  }

  const lastRaw =
    rec.last_move && typeof rec.last_move === 'object'
      ? (rec.last_move as Record<string, unknown>)
      : null;
  const last_move: ReversiLastMove | null =
    lastRaw && typeof lastRaw.row === 'number' && typeof lastRaw.col === 'number'
      ? {
          row: lastRaw.row,
          col: lastRaw.col,
          by: typeof lastRaw.by === 'string' ? lastRaw.by : '',
        }
      : null;

  const last_flips: Array<[number, number]> = [];
  if (Array.isArray(rec.last_flips)) {
    for (const pair of rec.last_flips) {
      if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'number' && typeof pair[1] === 'number') {
        last_flips.push([pair[0], pair[1]]);
      }
    }
  }

  return {
    board,
    scores,
    last_move,
    last_flips,
    passed_player_id: typeof rec.passed_player_id === 'string' ? rec.passed_player_id : null,
    outcome: rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null,
  };
}
