import { Chess } from 'npm:chess.js@1.4.0';

export type ChessPromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface ChessMoveRequest {
  sessionId: string;
  from: string;
  to: string;
  promotion?: ChessPromotionPiece;
  expectedPly: number;
}

export interface ChessMoveValidationSuccess {
  ok: true;
  nextFen: string;
  san: string;
  from: string;
  to: string;
  promotion: ChessPromotionPiece | null;
  inCheck: boolean;
  nextStatus: 'playing' | 'checkmate' | 'stalemate' | 'draw' | 'threefold' | 'insufficient_material';
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  winnerId: string | null;
  outcome: 'win' | 'draw' | null;
}

export interface ChessMoveValidationError {
  ok: false;
  status: number;
  error: string;
}

const SQUARE_RE = /^[a-h][1-8]$/;
const PROMO_RE = /^[qrbn]$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseChessMoveRequest(raw: unknown): ChessMoveRequest | ChessMoveValidationError {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, status: 400, error: 'Invalid JSON body' };
  }
  const obj = raw as Record<string, unknown>;
  const sessionId = typeof obj.sessionId === 'string' ? obj.sessionId.trim() : '';
  const from = typeof obj.from === 'string' ? obj.from.trim().toLowerCase() : '';
  const to = typeof obj.to === 'string' ? obj.to.trim().toLowerCase() : '';
  const expectedPly = obj.expectedPly;

  if (!UUID_RE.test(sessionId)) {
    return { ok: false, status: 400, error: 'Invalid sessionId' };
  }
  if (!SQUARE_RE.test(from) || !SQUARE_RE.test(to)) {
    return { ok: false, status: 400, error: 'Invalid chess square coordinates' };
  }
  if (typeof expectedPly !== 'number' || !Number.isInteger(expectedPly) || expectedPly < 0) {
    return { ok: false, status: 400, error: 'expectedPly must be a non-negative integer' };
  }

  let promotion: ChessPromotionPiece | undefined;
  if (obj.promotion !== undefined && obj.promotion !== null && obj.promotion !== '') {
    const p = typeof obj.promotion === 'string' ? obj.promotion.trim().toLowerCase() : '';
    if (!PROMO_RE.test(p)) {
      return { ok: false, status: 400, error: 'Invalid promotion piece' };
    }
    promotion = p as ChessPromotionPiece;
  }

  return { sessionId, from, to, promotion, expectedPly };
}

export function validateAndApplyChessMove(params: {
  fen: string;
  currentPly: number;
  whiteUserId: string;
  blackUserId: string;
  actorId: string;
  request: ChessMoveRequest;
}): ChessMoveValidationSuccess | ChessMoveValidationError {
  const { fen, currentPly, whiteUserId, blackUserId, actorId, request } = params;

  if (actorId !== whiteUserId && actorId !== blackUserId) {
    return { ok: false, status: 403, error: 'Forbidden: not a player in this chess match' };
  }

  if (currentPly !== request.expectedPly) {
    return { ok: false, status: 409, error: 'Conflict: board updated by another move' };
  }

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { ok: false, status: 500, error: 'Persisted FEN is invalid' };
  }

  const activeTurn = chess.turn();
  const expectedActor = activeTurn === 'w' ? whiteUserId : blackUserId;
  if (actorId !== expectedActor) {
    return { ok: false, status: 409, error: 'It is not your turn' };
  }

  let moveResult;
  try {
    moveResult = chess.move({
      from: request.from,
      to: request.to,
      promotion: request.promotion,
    });
  } catch {
    return { ok: false, status: 400, error: 'Illegal chess move' };
  }

  if (!moveResult) {
    return { ok: false, status: 400, error: 'Illegal chess move' };
  }

  const inCheck = chess.inCheck();
  let nextStatus: ChessMoveValidationSuccess['nextStatus'] = 'playing';
  let result: ChessMoveValidationSuccess['result'] = null;
  let winnerId: string | null = null;
  let outcome: ChessMoveValidationSuccess['outcome'] = null;

  if (chess.isCheckmate()) {
    nextStatus = 'checkmate';
    result = activeTurn === 'w' ? '1-0' : '0-1';
    winnerId = actorId;
    outcome = 'win';
  } else if (chess.isStalemate()) {
    nextStatus = 'stalemate';
    result = '1/2-1/2';
    outcome = 'draw';
  } else if (chess.isThreefoldRepetition()) {
    nextStatus = 'threefold';
    result = '1/2-1/2';
    outcome = 'draw';
  } else if (chess.isInsufficientMaterial()) {
    nextStatus = 'insufficient_material';
    result = '1/2-1/2';
    outcome = 'draw';
  } else if (chess.isDraw()) {
    nextStatus = 'draw';
    result = '1/2-1/2';
    outcome = 'draw';
  }

  return {
    ok: true,
    nextFen: chess.fen(),
    san: moveResult.san,
    from: moveResult.from,
    to: moveResult.to,
    promotion: (moveResult.promotion as ChessPromotionPiece | undefined) ?? null,
    inCheck,
    nextStatus,
    result,
    winnerId,
    outcome,
  };
}
