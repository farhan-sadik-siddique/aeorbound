import type { GameMoveRow, GameSessionRow } from './gameTypes';

export const CHESS_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type ChessPromotion = 'q' | 'r' | 'b' | 'n';

export interface ChessPublicState {
  fen: string;
  ply: number;
  white_user_id: string;
  black_user_id: string;
  history: string[];
  in_check: boolean;
  status: 'playing' | 'checkmate' | 'stalemate' | 'draw' | 'threefold' | 'insufficient_material' | 'resigned';
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  last_move: { from: string; to: string; san: string; promotion: string | null; by: string } | null;
  outcome: 'win' | 'draw' | null;
}

export interface ChessMoveRpcResponse {
  session: GameSessionRow;
  move: GameMoveRow;
}

export function activeColorFromFen(fen: string): 'w' | 'b' {
  const parts = fen.split(' ');
  return parts[1] === 'b' ? 'b' : 'w';
}

export function parseChessPublicState(
  raw: unknown,
  fallbackWhiteId = '',
  fallbackBlackId = ''
): ChessPublicState {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const validStatuses = new Set([
    'playing',
    'checkmate',
    'stalemate',
    'draw',
    'threefold',
    'insufficient_material',
    'resigned',
  ]);
  const status =
    typeof rec.status === 'string' && validStatuses.has(rec.status)
      ? (rec.status as ChessPublicState['status'])
      : 'playing';
  const result =
    rec.result === '1-0' || rec.result === '0-1' || rec.result === '1/2-1/2' ? rec.result : null;
  const lastRaw =
    rec.last_move && typeof rec.last_move === 'object'
      ? (rec.last_move as Record<string, unknown>)
      : null;

  return {
    fen: typeof rec.fen === 'string' && rec.fen.length > 0 ? rec.fen : CHESS_START_FEN,
    ply: typeof rec.ply === 'number' && Number.isFinite(rec.ply) ? rec.ply : 0,
    white_user_id:
      typeof rec.white_user_id === 'string' ? rec.white_user_id : fallbackWhiteId,
    black_user_id:
      typeof rec.black_user_id === 'string' ? rec.black_user_id : fallbackBlackId,
    history: Array.isArray(rec.history)
      ? rec.history.filter((x): x is string => typeof x === 'string')
      : [],
    in_check: Boolean(rec.in_check),
    status,
    result,
    last_move:
      lastRaw &&
      typeof lastRaw.from === 'string' &&
      typeof lastRaw.to === 'string' &&
      typeof lastRaw.san === 'string'
        ? {
            from: lastRaw.from,
            to: lastRaw.to,
            san: lastRaw.san,
            promotion: typeof lastRaw.promotion === 'string' ? lastRaw.promotion : null,
            by: typeof lastRaw.by === 'string' ? lastRaw.by : '',
          }
        : null,
    outcome: rec.outcome === 'win' || rec.outcome === 'draw' ? rec.outcome : null,
  };
}
