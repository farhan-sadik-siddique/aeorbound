import { parseChessMoveRequest, validateAndApplyChessMove } from './chessEngine.ts';

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

const WHITE = '11111111-1111-1111-1111-111111111111';
const BLACK = '22222222-2222-2222-2222-222222222222';
const OUTSIDER = '33333333-3333-3333-3333-333333333333';
const SESSION = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

Deno.test('accepts a legal opening move for White and advances ply', () => {
  const req = parseChessMoveRequest({
    sessionId: SESSION,
    from: 'e2',
    to: 'e4',
    expectedPly: 0,
  });
  if ('ok' in req) throw new Error('Expected valid request');

  const res = validateAndApplyChessMove({
    fen: START_FEN,
    currentPly: 0,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: WHITE,
    request: req,
  });
  assertEquals(res.ok, true, 'legal opening should succeed');
  if (res.ok) {
    assertEquals(res.san, 'e4', 'SAN');
    assertEquals(res.nextStatus, 'playing', 'status');
    assertEquals(res.inCheck, false, 'not in check');
  }
});

Deno.test('rejects illegal move with HTTP 400', () => {
  const res = validateAndApplyChessMove({
    fen: START_FEN,
    currentPly: 0,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: WHITE,
    request: { sessionId: SESSION, from: 'e2', to: 'e5', expectedPly: 0 },
  });
  assertEquals(res.ok, false, 'illegal move rejected');
  if (!res.ok) assertEquals(res.status, 400, 'status 400');
});

Deno.test('rejects wrong player turn, outsider, and stale expectedPly', () => {
  const outsider = validateAndApplyChessMove({
    fen: START_FEN,
    currentPly: 0,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: OUTSIDER,
    request: { sessionId: SESSION, from: 'e2', to: 'e4', expectedPly: 0 },
  });
  assertEquals(outsider.ok, false, 'outsider rejected');
  if (!outsider.ok) assertEquals(outsider.status, 403, 'status 403');

  const wrongTurn = validateAndApplyChessMove({
    fen: START_FEN,
    currentPly: 0,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: BLACK,
    request: { sessionId: SESSION, from: 'e7', to: 'e5', expectedPly: 0 },
  });
  assertEquals(wrongTurn.ok, false, 'wrong turn rejected');
  if (!wrongTurn.ok) assertEquals(wrongTurn.status, 409, 'status 409');

  const stale = validateAndApplyChessMove({
    fen: START_FEN,
    currentPly: 2,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: WHITE,
    request: { sessionId: SESSION, from: 'e2', to: 'e4', expectedPly: 0 },
  });
  assertEquals(stale.ok, false, 'stale ply rejected');
  if (!stale.ok) assertEquals(stale.status, 409, 'status 409 conflict');
});

Deno.test('supports pawn promotion', () => {
  const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
  const res = validateAndApplyChessMove({
    fen,
    currentPly: 10,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: WHITE,
    request: { sessionId: SESSION, from: 'a7', to: 'a8', promotion: 'q', expectedPly: 10 },
  });
  assertEquals(res.ok, true, 'promotion succeeds');
  if (res.ok) {
    assertEquals(res.promotion, 'q', 'promoted to queen');
    assertEquals(res.san.includes('=Q'), true, 'SAN includes =Q');
  }
});

Deno.test('detects checkmate and stalemate accurately', () => {
  // Fool's mate setup: Black to play Qh4#
  const mateFen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
  const mate = validateAndApplyChessMove({
    fen: mateFen,
    currentPly: 3,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: BLACK,
    request: { sessionId: SESSION, from: 'd8', to: 'h4', expectedPly: 3 },
  });
  assertEquals(mate.ok, true, 'mate move legal');
  if (mate.ok) {
    assertEquals(mate.nextStatus, 'checkmate', 'checkmate status');
    assertEquals(mate.result, '0-1', 'black wins');
    assertEquals(mate.winnerId, BLACK, 'winnerId is black');
  }

  // Stalemate: White Qc6 delivers stalemate against Black King on a8
  const staleFen = 'k7/8/1Q6/8/8/8/8/4K3 w - - 0 1';
  const stale = validateAndApplyChessMove({
    fen: staleFen,
    currentPly: 40,
    whiteUserId: WHITE,
    blackUserId: BLACK,
    actorId: WHITE,
    request: { sessionId: SESSION, from: 'b6', to: 'c7', expectedPly: 40 },
  });
  assertEquals(stale.ok, true, 'stalemate move legal');
  if (stale.ok) {
    assertEquals(stale.nextStatus, 'stalemate', 'stalemate status');
    assertEquals(stale.result, '1/2-1/2', 'draw result');
    assertEquals(stale.winnerId, null, 'no winner');
  }
});
