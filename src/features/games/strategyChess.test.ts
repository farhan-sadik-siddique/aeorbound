import { describe, expect, it } from 'vitest';
import {
  isOwnedMancalaPit,
  MANCALA_INITIAL_PITS,
  mancalaBottomRowPits,
  mancalaTopRowPits,
  parseMancalaPublicState,
  simulateMancalaSow,
} from './mancalaLogic';
import {
  createInitialReversiBoard,
  getLegalReversiMoves,
  getReversiFlips,
  parseReversiPublicState,
} from './reversiLogic';
import {
  decodeQuartoPiece,
  findQuartoWin,
  parseQuartoPublicState,
} from './quartoLogic';
import {
  activeColorFromFen,
  CHESS_START_FEN,
  parseChessPublicState,
} from './chessLogic';

describe('Mancala pure helpers', () => {
  it('orients pits and validates ownership for both players', () => {
    expect(isOwnedMancalaPit(0, true)).toBe(true);
    expect(isOwnedMancalaPit(6, true)).toBe(false);
    expect(isOwnedMancalaPit(7, false)).toBe(true);
    expect(isOwnedMancalaPit(5, false)).toBe(false);
    expect(mancalaBottomRowPits(true)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(mancalaTopRowPits(true)).toEqual([12, 11, 10, 9, 8, 7]);
  });

  it('grants free turn when landing in own store and captures opposite pit', () => {
    const free = simulateMancalaSow(MANCALA_INITIAL_PITS, 2, true);
    expect(free.freeTurn).toBe(true);
    expect(free.lastLanded).toBe(6);
    expect(free.pits[6]).toBe(1);

    const captureBoard = [0, 0, 0, 0, 1, 0, 10, 5, 0, 0, 0, 0, 0, 8];
    const cap = simulateMancalaSow(captureBoard, 4, true);
    expect(cap.captured).toBe(6);
    expect(cap.pits[6]).toBe(16);
    expect(cap.pits[5]).toBe(0);
    expect(cap.pits[7]).toBe(0);
    expect(parseMancalaPublicState(null).pits).toHaveLength(14);
  });
});

describe('Reversi pure helpers', () => {
  it('computes initial legal moves and flips bracketed discs across directions', () => {
    const board = createInitialReversiBoard('a', 'b');
    const legal = getLegalReversiMoves(board, 'a', 'b');
    expect(legal.has('2,3')).toBe(true);
    expect(legal.has('3,2')).toBe(true);
    expect(legal.has('4,5')).toBe(true);
    expect(legal.has('5,4')).toBe(true);
    expect(legal.size).toBe(4);
    expect(getReversiFlips(board, 2, 3, 'a', 'b')).toEqual([[3, 3]]);
    expect(getReversiFlips(board, 0, 0, 'a', 'b')).toEqual([]);
    expect(parseReversiPublicState(null).board).toHaveLength(8);
  });
});

describe('Quarto pure helpers', () => {
  it('decodes 4 binary traits and detects shared-trait lines for 1-bits and 0-bits', () => {
    expect(decodeQuartoPiece(0)).toEqual({ tall: false, dark: false, round: false, solid: false });
    expect(decodeQuartoPiece(15)).toEqual({ tall: true, dark: true, round: true, solid: true });
    expect(decodeQuartoPiece(5)).toEqual({ tall: true, dark: false, round: true, solid: false });

    const rowWin = [
      [1, 3, 5, 7],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
    ];
    expect(findQuartoWin(rowWin)).toHaveLength(4);

    const zeroDiagWin = [
      [0, null, null, null],
      [null, 2, null, null],
      [null, null, 4, null],
      [null, null, null, 6],
    ];
    expect(findQuartoWin(zeroDiagWin)).toHaveLength(4);

    const noWin = [
      [0, 15, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
    ];
    expect(findQuartoWin(noWin)).toBeNull();
    expect(parseQuartoPublicState(null).available_pieces).toHaveLength(16);
  });
});

describe('Chess pure helpers', () => {
  it('reads active color from FEN and parses state defensively', () => {
    expect(activeColorFromFen(CHESS_START_FEN)).toBe('w');
    expect(activeColorFromFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe('b');
    const parsed = parseChessPublicState(null, 'w1', 'b1');
    expect(parsed.fen).toBe(CHESS_START_FEN);
    expect(parsed.ply).toBe(0);
    expect(parsed.white_user_id).toBe('w1');
    expect(parsed.black_user_id).toBe('b1');
    expect(parsed.status).toBe('playing');
  });
});
