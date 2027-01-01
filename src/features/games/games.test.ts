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

import {
  computeNetWorth,
  countOwnedProperties,
  EMPIRE_BOARD_SIZE,
  EMPIRE_STARTING_CASH,
  EMPIRE_TARGET_NET_WORTH,
  EMPIRE_TILES,
  empireTileToGrid,
  getEmpireRent,
  getEmpireUpgradeCost,
  gridToEmpireTile,
  parseEmpireConfig,
  parseEmpirePublicState,
} from './empireLogic';
import {
  EMPIRE_CARD_COPY,
  EMPIRE_COPY,
  EMPIRE_MATCH_PROMPTS,
  EMPIRE_SURPRISE_PROMPTS,
  EMPIRE_TILE_COPY,
  pickEmpireBonusPrompt,
  pickEmpireText,
} from './empireData';
import { DARE_MOOD_ORDER, LUDO_DARE_DECKS } from './ludoDareDecks';

const ROOT = path.resolve(__dirname, '../../..');

describe('Stage 10 shared Games Hub registry', () => {
  it('exposes all eleven hub games as playable with zero coming_soon slots left', () => {
    expect(GAME_REGISTRY.map((g) => g.kind)).toEqual([
      'buried_treasure',
      'ransom_ludo',
      'our_little_empire',
      'mind_sync',
      'word_race',
      'dots_boxes',
      'four_in_a_row',
      'mancala',
      'reversi',
      'quarto',
      'chess',
    ]);
    expect(GAME_REGISTRY.every((g) => g.availability === 'playable')).toBe(true);
    expect(getGameRegistryEntry('buried_treasure')?.stageNumber).toBe(5);
    expect(getGameRegistryEntry('ransom_ludo')?.stageNumber).toBe(6);
    expect(getGameRegistryEntry('our_little_empire')?.stageNumber).toBe(7);
    expect(getGameRegistryEntry('mind_sync')?.stageNumber).toBe(8);
    expect(getGameRegistryEntry('word_race')?.stageNumber).toBe(9);
    expect(getGameRegistryEntry('dots_boxes')?.stageNumber).toBe(9);
    expect(getGameRegistryEntry('four_in_a_row')?.stageNumber).toBe(9);
    expect(getGameRegistryEntry('mancala')?.stageNumber).toBe(10);
    expect(getGameRegistryEntry('reversi')?.stageNumber).toBe(10);
    expect(getGameRegistryEntry('quarto')?.stageNumber).toBe(10);
    expect(getGameRegistryEntry('chess')?.stageNumber).toBe(10);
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

describe('Our Little Empire board topology, economy, and state parsers', () => {
  it('maps all 16 perimeter tiles bijectively onto the 5x5 border', () => {
    const seen = new Set<string>();
    for (let i = 0; i < EMPIRE_BOARD_SIZE; i += 1) {
      const { row, col } = empireTileToGrid(i);
      expect(gridToEmpireTile(row, col)).toBe(i);
      expect(seen.has(`${row},${col}`)).toBe(false);
      seen.add(`${row},${col}`);
    }
    expect(seen.size).toBe(16);
    expect(gridToEmpireTile(2, 2)).toBeNull();
  });

  it('defines exact tile distribution (1 start, 10 properties, 2 match, 2 surprise, 1 rest)', () => {
    const counts = { start: 0, property: 0, match: 0, surprise: 0, rest: 0 };
    for (const tile of EMPIRE_TILES) {
      counts[tile.kind] += 1;
    }
    expect(counts).toEqual({
      start: 1,
      property: 10,
      match: 2,
      surprise: 2,
      rest: 1,
    });
    expect(getEmpireRent(1, 1)).toBe(50);
    expect(getEmpireRent(1, 3)).toBe(170);
    expect(getEmpireUpgradeCost(1, 1)).toBe(80);
    expect(getEmpireUpgradeCost(1, 2)).toBe(120);
    expect(getEmpireUpgradeCost(1, 3)).toBeNull();
  });

  it('computes net worth, property counts, and defensive parsers cleanly', () => {
    const props = {
      '1': { owner: 'a', level: 2, invested: 200 },
      '4': { owner: 'b', level: 1, invested: 160 },
      '5': { owner: 'a', level: 1, invested: 180 },
    };
    expect(computeNetWorth(420, props, 'a')).toBe(800);
    expect(countOwnedProperties(props, 'a')).toBe(2);
    expect(countOwnedProperties(props, 'b')).toBe(1);

    const cfg = parseEmpireConfig(null);
    expect(cfg.starting_cash).toBe(EMPIRE_STARTING_CASH);
    expect(cfg.target_net_worth).toBe(EMPIRE_TARGET_NET_WORTH);
    expect(cfg.turn_cap).toBe(32);

    const parsed = parseEmpirePublicState(null, 'a', 'b');
    expect(parsed.phase).toBe('awaiting_roll');
    expect(parsed.cash).toEqual({ a: 600, b: 600 });
    expect(parsed.positions).toEqual({ a: 0, b: 0 });
  });

  it('keeps full EN/BN parity and zero banned words, emojis, exclamation marks, or em dashes in empireData.ts', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    const bannedRe =
      /\b(royal|majestic|sanctuary|magic|enchant|kingdom|queen|throne|crown|sparkle|treasure|fairy-tale|wax|jar|vault|seal)\b/i;

    const checkEntry = (label: string, entry: { en: string; bn: string }) => {
      expect(entry.en.trim().length, `${label}.en empty`).toBeGreaterThan(0);
      expect(entry.bn.trim().length, `${label}.bn empty`).toBeGreaterThan(0);
      const enPh = [...entry.en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      const bnPh = [...entry.bn.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(bnPh, `${label} placeholders`).toEqual(enPh);

      for (const [lang, txt] of [
        ['en', entry.en],
        ['bn', entry.bn],
      ] as const) {
        expect(txt, `${label}.${lang} em dash`).not.toContain('\u2014');
        expect(txt, `${label}.${lang} emoji`).not.toMatch(emojiRe);
        expect(txt, `${label}.${lang} exclamation`).not.toContain('!');
        if (lang === 'en') {
          expect(txt, `${label}.en banned word`).not.toMatch(bannedRe);
        }
      }
    };

    expect(Object.keys(EMPIRE_TILE_COPY).map(Number).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 16 }, (_, i) => i)
    );
    for (const [idx, tile] of Object.entries(EMPIRE_TILE_COPY)) {
      checkEntry(`tile.${idx}.name`, tile.name);
      checkEntry(`tile.${idx}.short`, tile.short);
    }

    const expectedCards = [
      'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8',
      's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8',
    ];
    expect(Object.keys(EMPIRE_CARD_COPY).sort()).toEqual(expectedCards);
    for (const [cid, card] of Object.entries(EMPIRE_CARD_COPY)) {
      checkEntry(`card.${cid}.title`, card.title);
      checkEntry(`card.${cid}.body`, card.body);
    }

    for (const [key, entry] of Object.entries(EMPIRE_COPY)) {
      checkEntry(`copy.${key}`, entry);
    }

    expect(pickEmpireText(EMPIRE_COPY.buyButton, 'en', { amount: 120 })).toBe('Buy for 120');
    expect(pickEmpireText(EMPIRE_COPY.buyButton, 'bn', { amount: 120 })).toContain('120');

    expect(EMPIRE_MATCH_PROMPTS.length).toBeGreaterThanOrEqual(12);
    expect(EMPIRE_SURPRISE_PROMPTS.length).toBeGreaterThanOrEqual(12);
    for (const p of [...EMPIRE_MATCH_PROMPTS, ...EMPIRE_SURPRISE_PROMPTS]) {
      checkEntry(`prompt.${p.id}`, p.text);
    }
    const firstMatch = pickEmpireBonusPrompt('match', 'seed-1', 0);
    const secondMatch = pickEmpireBonusPrompt('match', 'seed-1', 1);
    expect(firstMatch.id).not.toBe(secondMatch.id);

    expect(DARE_MOOD_ORDER).toEqual(['cozy', 'playful', 'bold']);
    for (const mood of DARE_MOOD_ORDER) {
      expect(LUDO_DARE_DECKS[mood].length).toBeGreaterThanOrEqual(5);
      for (const item of LUDO_DARE_DECKS[mood]) {
        checkEntry(`dare.${mood}.${item.id}`, { en: item.en, bn: item.bn });
      }
    }
  });
});

describe('Stage 7 security, layout, and lazy-loading hygiene', () => {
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
    expect(hubRaw).toContain("import('./OurLittleEmpireGame')");
    expect(hubRaw).toContain("import('./MindSyncGame')");
    expect(hubRaw).toContain("import('./WordRaceGame')");
    expect(hubRaw).toContain("import('./DotsBoxesGame')");
    expect(hubRaw).toContain("import('./FourInRowGame')");
    expect(hubRaw).toContain("import('./MancalaGame')");
    expect(hubRaw).toContain("import('./ReversiGame')");
    expect(hubRaw).toContain("import('./QuartoGame')");
    expect(hubRaw).toContain("import('./ChessGame')");
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/empireData['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/empireLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/mindSyncData['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/mindSyncLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/wordRaceLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/dotsBoxesLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/fourInRowLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/mancalaLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/reversiLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/quartoLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]\.\/chessLogic['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]chess\.js['"]/);
    expect(hubRaw).not.toMatch(/from\s+['"]react-chessboard['"]/);
    const appRaw = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appRaw).not.toMatch(/from\s+['"]\.\/features\/games\//);
    const channelRaw = fs.readFileSync(
      path.join(ROOT, 'src/features/games/useGamesChannel.ts'),
      'utf8'
    );
    expect(channelRaw).toContain('subscribePrivateChannel');
    expect(channelRaw).toContain('private: true');
    expect(channelRaw).toContain('isSubscribed()');
    expect(hubRaw).toContain("coupleId: isDemo ? '' : coupleId");
  });
});
