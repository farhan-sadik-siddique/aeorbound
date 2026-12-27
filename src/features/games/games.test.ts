import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_REGISTRY, getGameRegistryEntry } from './gameRegistry';
import {
  BURIED_GRID_SIZE,
  BURIED_SPOTS_PER_PLAYER,
  formatSpotLabel,
  isValidSpotSelection,
  parseBoardSecret,
  parseBuriedConfig,
  parseMovePayload,
  parseMoveResult,
  temperatureSymbol,
  toggleSpotSelection,
} from './gameTypes';

import {
  getLegalTokenIndices,
  gridToHomeStretch,
  gridToTrackIndex,
  homeStretchCoord,
  isSafeTrackSquare,
  LUDO_START_A,
  LUDO_START_B,
  LUDO_TRACK_LENGTH,
  parseLudoConfig,
  parseLudoPublicState,
  relativeToGlobalTrack,
  trackIndexToGrid,
} from './ludoLogic';

const ROOT = path.resolve(__dirname, '../../..');

describe('Stage 6 shared Games Hub registry', () => {
  it('exposes Buried Find and Ransom Ludo as playable and reserves Stage 7', () => {
    expect(GAME_REGISTRY.map((g) => g.kind)).toEqual([
      'buried_treasure',
      'ransom_ludo',
      'our_little_empire',
    ]);
    expect(getGameRegistryEntry('buried_treasure')?.availability).toBe('playable');
    expect(getGameRegistryEntry('buried_treasure')?.stageNumber).toBe(5);
    expect(getGameRegistryEntry('ransom_ludo')?.availability).toBe('playable');
    expect(getGameRegistryEntry('ransom_ludo')?.stageNumber).toBe(6);
    expect(getGameRegistryEntry('our_little_empire')?.availability).toBe('coming_soon');
    expect(getGameRegistryEntry('our_little_empire')?.stageNumber).toBe(7);
  });
});

describe('Buried Find coordinate and state helpers', () => {
  it('formats 6x6 grid coordinates as A1..F6', () => {
    expect(formatSpotLabel(0, 0)).toBe('A1');
    expect(formatSpotLabel(5, 5)).toBe('F6');
    expect(formatSpotLabel(2, 3)).toBe('C4');
  });

  it('toggles spot selections cleanly and enforces max spots and bounds', () => {
    let spots = toggleSpotSelection([], { x: 0, y: 0 });
    spots = toggleSpotSelection(spots, { x: 2, y: 1 });
    spots = toggleSpotSelection(spots, { x: 5, y: 5 });
    expect(spots).toHaveLength(BURIED_SPOTS_PER_PLAYER);
    expect(isValidSpotSelection(spots)).toBe(true);

    // 4th distinct spot is ignored while already at max
    const capped = toggleSpotSelection(spots, { x: 1, y: 4 });
    expect(capped).toHaveLength(BURIED_SPOTS_PER_PLAYER);

    // Out-of-bounds or non-integer ignored
    expect(toggleSpotSelection([], { x: BURIED_GRID_SIZE, y: 0 })).toEqual([]);
    expect(toggleSpotSelection([], { x: -1, y: 0 })).toEqual([]);
    expect(toggleSpotSelection([], { x: 1.5, y: 0 })).toEqual([]);

    // Re-tapping removes the spot
    const removed = toggleSpotSelection(spots, { x: 2, y: 1 });
    expect(removed).toHaveLength(2);
    expect(isValidSpotSelection(removed)).toBe(false);
  });

  it('rejects duplicate coordinates in isValidSpotSelection', () => {
    expect(
      isValidSpotSelection([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ])
    ).toBe(false);
  });

  it('parses configs, secrets, payloads, and move results defensively', () => {
    expect(parseBuriedConfig(null)).toEqual({ grid_size: 6, spots_per_player: 3 });
    expect(parseBuriedConfig({ grid_size: 6, spots_per_player: 3 })).toEqual({
      grid_size: 6,
      spots_per_player: 3,
    });
    expect(parseBoardSecret({ spots: [{ x: 1, y: 2 }], clue: 'near corner' })).toEqual({
      spots: [{ x: 1, y: 2 }],
      clue: 'near corner',
    });
    expect(parseBoardSecret({ spots: [], clue: '   ' })).toEqual({
      spots: [],
      clue: null,
    });
    expect(parseMovePayload({ x: 3, y: 4 })).toEqual({ x: 3, y: 4 });
    expect(parseMovePayload({ x: '3', y: 4 })).toBeNull();
    expect(
      parseMoveResult({
        outcome: 'miss',
        distance: 1,
        temperature: 'burning',
        found_count: 0,
        remaining_count: 3,
        won: false,
      })
    ).toEqual({
      outcome: 'miss',
      distance: 1,
      temperature: 'burning',
      found_count: 0,
      remaining_count: 3,
      won: false,
    });
    expect(parseMoveResult({ temperature: 'invalid' })).toBeNull();
    expect(temperatureSymbol('hit')).toBe('X');
    expect(temperatureSymbol('burning')).toBe('3');
    expect(temperatureSymbol('warm')).toBe('2');
    expect(temperatureSymbol('cool')).toBe('1');
    expect(temperatureSymbol('cold')).toBe('0');
  });
});

describe('Ransom Ludo board topology, rules, and state parsers', () => {
  it('maps all 28 outer track indices bijectively onto the 8x8 border', () => {
    const seen = new Set<string>();
    for (let i = 0; i < LUDO_TRACK_LENGTH; i += 1) {
      const { row, col } = trackIndexToGrid(i);
      expect(gridToTrackIndex(row, col)).toBe(i);
      expect(seen.has(`${row},${col}`)).toBe(false);
      seen.add(`${row},${col}`);
    }
    expect(seen.size).toBe(28);
  });

  it('keeps home stretches disjoint from the outer ring and from each other', () => {
    for (const side of ['a', 'b'] as const) {
      for (let pos = 28; pos <= 31; pos += 1) {
        const coord = homeStretchCoord(side, pos);
        expect(coord).not.toBeNull();
        expect(gridToTrackIndex(coord!.row, coord!.col)).toBeNull();
        expect(gridToHomeStretch(coord!.row, coord!.col)).toEqual({ side, relPos: pos });
      }
    }
  });

  it('identifies safe squares and symmetric relative-to-global mapping', () => {
    expect(isSafeTrackSquare(LUDO_START_A)).toBe(true);
    expect(isSafeTrackSquare(LUDO_START_B)).toBe(true);
    expect(isSafeTrackSquare(11)).toBe(true);
    expect(isSafeTrackSquare(25)).toBe(true);
    expect(isSafeTrackSquare(10)).toBe(false);
    expect(relativeToGlobalTrack(LUDO_START_A, 0)).toBe(4);
    expect(relativeToGlobalTrack(LUDO_START_A, 27)).toBe(3);
    expect(relativeToGlobalTrack(LUDO_START_B, 21)).toBe(11);
    expect(relativeToGlobalTrack(LUDO_START_A, 28)).toBeNull();
  });

  it('computes legal moves for yard, ransom hold, exact finish, and overshoot', () => {
    expect(getLegalTokenIndices([-1, -1, -1], 5)).toEqual([]);
    expect(getLegalTokenIndices([-1, -2, -1], 6)).toEqual([0, 1, 2]);
    expect(getLegalTokenIndices([30, 31, 32], 2)).toEqual([0]);
    expect(getLegalTokenIndices([30, 31, 32], 3)).toEqual([]);
    expect(getLegalTokenIndices([0, 29, 32], 3)).toEqual([0, 1]);
    expect(getLegalTokenIndices([0, 0, 0], null)).toEqual([]);
  });

  it('parses Ludo config and public_state defensively', () => {
    const cfg = parseLudoConfig(null, 'a', 'b');
    expect(cfg.track_length).toBe(28);
    expect(cfg.start_squares).toEqual({ a: 4, b: 18 });

    const st = parseLudoPublicState(
      {
        phase: 'awaiting_move',
        tokens: { a: [4, -1, 32], b: [-2, 10, -1] },
        pending_die: 4,
        legal_tokens: [0],
        consecutive_sixes: 1,
        held_ransoms: { b: { '0': { status: 'held', prompt: 'Tea tonight' } } },
        ransom_log: [{ action: 'set', by_id: 'a', victim_id: 'b', token_indices: [0], prompt: 'Tea tonight', at: '2026-01-01' }],
      },
      'a',
      'b'
    );
    expect(st.phase).toBe('awaiting_move');
    expect(st.tokens.a).toEqual([4, -1, 32]);
    expect(st.tokens.b).toEqual([-2, 10, -1]);
    expect(st.held_ransoms.b?.['0']?.prompt).toBe('Tea tonight');
    expect(st.ransom_log).toHaveLength(1);

    const fallback = parseLudoPublicState(null, 'a', 'b');
    expect(fallback.phase).toBe('awaiting_roll');
    expect(fallback.tokens.a).toEqual([-1, -1, -1]);
  });
});

describe('Stage 6 security, layout, and lazy-loading hygiene', () => {
  const gamesDir = path.join(ROOT, 'src/features/games');
  const sourceFiles = fs
    .readdirSync(gamesDir)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));

  it('never queries game_secrets directly from client code', () => {
    for (const file of sourceFiles) {
      const code = fs.readFileSync(path.join(gamesDir, file), 'utf8');
      expect(code, `${file} must not query game_secrets`).not.toMatch(/from\(\s*['"]game_secrets['"]\s*\)/);
    }
  });

  it('keeps 360px wrapping rules, zero em dashes, zero emojis, zero raw colors, zero whitespace-nowrap, and lazy loading', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const rawColorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
    for (const file of sourceFiles) {
      const raw = fs.readFileSync(path.join(gamesDir, file), 'utf8');
      expect(raw, `${file} contains U+2014`).not.toContain('\u2014');
      expect(raw, `${file} contains emoji`).not.toMatch(emojiRe);
      expect(raw, `${file} contains raw color`).not.toMatch(rawColorRe);
      expect(raw, `${file} contains whitespace-nowrap`).not.toContain('whitespace-nowrap');
    }
    const shellRaw = fs.readFileSync(path.join(ROOT, 'src/app/WorkspaceShell.tsx'), 'utf8');
    expect(shellRaw).toContain("import('../features/games/GamesHubScreen')");
    const hubRaw = fs.readFileSync(path.join(ROOT, 'src/features/games/GamesHubScreen.tsx'), 'utf8');
    expect(hubRaw).toContain("import('./RansomLudoGame')");
    const appRaw = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appRaw).not.toMatch(/from\s+['"]\.\/features\/games\//);
  });
});
