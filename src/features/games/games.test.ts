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

const ROOT = path.resolve(__dirname, '../../..');

describe('Stage 5 shared Games Hub registry', () => {
  it('exposes Buried Find as playable and reserves Stages 6 and 7', () => {
    expect(GAME_REGISTRY.map((g) => g.kind)).toEqual([
      'buried_treasure',
      'ransom_ludo',
      'our_little_empire',
    ]);
    expect(getGameRegistryEntry('buried_treasure')?.availability).toBe('playable');
    expect(getGameRegistryEntry('buried_treasure')?.stageNumber).toBe(5);
    expect(getGameRegistryEntry('ransom_ludo')?.availability).toBe('coming_soon');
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

describe('Stage 5 security, layout, and lazy-loading hygiene', () => {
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

  it('keeps 360px wrapping rules, zero em dashes, zero whitespace-nowrap, and lazy shell loading', () => {
    for (const file of sourceFiles) {
      const raw = fs.readFileSync(path.join(gamesDir, file), 'utf8');
      expect(raw, `${file} contains U+2014`).not.toContain('\u2014');
      expect(raw, `${file} contains whitespace-nowrap`).not.toContain('whitespace-nowrap');
    }
    const shellRaw = fs.readFileSync(path.join(ROOT, 'src/app/WorkspaceShell.tsx'), 'utf8');
    expect(shellRaw).toContain("import('../features/games/GamesHubScreen')");
    const appRaw = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appRaw).not.toMatch(/from\s+['"]\.\/features\/games\//);
  });
});
