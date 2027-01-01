import { describe, expect, it } from 'vitest';
import {
  aggregateKeyboardStatuses,
  evaluateWordRaceGuess,
  isValidWordRaceGuess,
  normalizeWordRaceGuess,
  parseWordRacePublicState,
} from './wordRaceLogic';
import {
  detectClosedBoxesForEdge,
  isValidEdgeCoord,
  parseDotsBoxesPublicState,
} from './dotsBoxesLogic';
import {
  createEmptyFourInRowBoard,
  findDropRow,
  findFourInRowWin,
  isColumnPlayable,
  parseFourInRowPublicState,
} from './fourInRowLogic';
import { diceFaceClass, diceFaceForValue } from './components/Dice3D';
import {
  computeScratchFraction,
  SCRATCH_REVEAL_THRESHOLD,
  shouldAutoRevealScratch,
} from './components/ScratchOffCoupon';

describe('Word Race pure helpers', () => {
  it('validates and normalizes 5-letter English guesses', () => {
    expect(normalizeWordRaceGuess('Ab-Cde!9')).toBe('abcde');
    expect(isValidWordRaceGuess('amber')).toBe(true);
    expect(isValidWordRaceGuess('abcd')).toBe(false);
    expect(isValidWordRaceGuess('ab1de')).toBe(false);
  });

  it('evaluates duplicate letters identically to SQL word_race_eval_guess', () => {
    expect(evaluateWordRaceGuess('apple', 'papal')).toEqual([
      'present',
      'present',
      'exact',
      'absent',
      'present',
    ]);
    expect(evaluateWordRaceGuess('amber', 'amber')).toEqual([
      'exact',
      'exact',
      'exact',
      'exact',
      'exact',
    ]);
    expect(evaluateWordRaceGuess('cloud', 'prism')).toEqual([
      'absent',
      'absent',
      'absent',
      'absent',
      'absent',
    ]);
  });

  it('upgrades keyboard letter statuses strictly by precedence', () => {
    const agg = aggregateKeyboardStatuses([
      { by: 'a', word: 'crane', statuses: ['absent', 'present', 'absent', 'absent', 'exact'], turn: 1 },
      { by: 'b', word: 'amber', statuses: ['exact', 'absent', 'absent', 'present', 'present'], turn: 2 },
    ]);
    expect(agg.e).toBe('exact');
    expect(agg.r).toBe('present');
    expect(agg.a).toBe('exact');
    expect(agg.c).toBe('absent');
  });

  it('parses public state defensively', () => {
    const parsed = parseWordRacePublicState(null);
    expect(parsed.phase).toBe('playing');
    expect(parsed.guesses).toEqual([]);
    expect(parsed.revealed_word).toBeNull();
  });
});

describe('Dots and Boxes pure helpers', () => {
  it('validates edge bounds for 4x4 grid', () => {
    expect(isValidEdgeCoord('h', 4, 3)).toBe(true);
    expect(isValidEdgeCoord('h', 4, 4)).toBe(false);
    expect(isValidEdgeCoord('v', 3, 4)).toBe(true);
    expect(isValidEdgeCoord('v', 4, 4)).toBe(false);
  });

  it('detects single and double box captures accurately', () => {
    const h = { '0,0': 'a', '1,0': 'a', '0,1': 'a', '1,1': 'a' };
    const v = { '0,0': 'a', '0,2': 'a' };
    expect(detectClosedBoxesForEdge(h, v, {}, 'v', 0, 1)).toEqual(['0,0', '0,1']);
    expect(detectClosedBoxesForEdge(h, v, { '0,0': 'b' }, 'v', 0, 1)).toEqual(['0,1']);
    expect(parseDotsBoxesPublicState(null).rows).toBe(4);
  });
});

describe('Four in a Row pure helpers', () => {
  it('computes gravity drop rows and column playability', () => {
    const board = createEmptyFourInRowBoard();
    expect(findDropRow(board, 2)).toBe(5);
    expect(isColumnPlayable(board, 2)).toBe(true);
    board[5][2] = 'a';
    expect(findDropRow(board, 2)).toBe(4);
    board[0][2] = 'b';
    expect(isColumnPlayable(board, 2)).toBe(false);
  });

  it('detects horizontal, vertical, and diagonal 4-in-a-row wins', () => {
    const hBoard = createEmptyFourInRowBoard();
    for (let c = 1; c <= 4; c += 1) hBoard[5][c] = 'a';
    expect(findFourInRowWin(hBoard, 'a')).toHaveLength(4);

    const vBoard = createEmptyFourInRowBoard();
    for (let r = 2; r <= 5; r += 1) vBoard[r][0] = 'b';
    expect(findFourInRowWin(vBoard, 'b')).toHaveLength(4);

    const dBoard = createEmptyFourInRowBoard();
    dBoard[5][0] = 'a';
    dBoard[4][1] = 'a';
    dBoard[3][2] = 'a';
    dBoard[2][3] = 'a';
    expect(findFourInRowWin(dBoard, 'a')).toHaveLength(4);

    expect(parseFourInRowPublicState(null).cols).toBe(7);
  });
});

describe('Dice3D face mapping', () => {
  it('maps server roll values 1..6 deterministically and clamps invalid values', () => {
    for (const face of [1, 2, 3, 4, 5, 6] as const) {
      expect(diceFaceForValue(face)).toBe(face);
      expect(diceFaceClass(face)).toBe(`dice3d-face-${face}`);
    }
    expect(diceFaceForValue(null)).toBe(1);
    expect(diceFaceForValue(0)).toBe(1);
    expect(diceFaceForValue(9)).toBe(6);
    expect(diceFaceForValue(Number.NaN)).toBe(1);
  });
});

describe('ScratchOffCoupon completion math', () => {
  it('computes cleared alpha fraction and respects 50% auto-reveal threshold', () => {
    expect(SCRATCH_REVEAL_THRESHOLD).toBe(0.5);
    // 4 RGBA pixels: 2 transparent (alpha=0), 2 opaque (alpha=255)
    const half = new Uint8ClampedArray([
      0, 0, 0, 0,
      0, 0, 0, 0,
      0, 0, 0, 255,
      0, 0, 0, 255,
    ]);
    expect(computeScratchFraction(half, 64, 1)).toBe(0.5);
    expect(shouldAutoRevealScratch(0.5)).toBe(true);
    expect(shouldAutoRevealScratch(0.49)).toBe(false);
    expect(computeScratchFraction(new Uint8ClampedArray(0))).toBe(0);
  });
});
