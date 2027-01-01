import type { GameKind } from './gameTypes';

export interface GameRegistryEntry {
  kind: GameKind;
  availability: 'playable' | 'coming_soon';
  stageNumber: 5 | 6 | 7 | 8 | 9 | 10;
  titleKey:
    | 'games.buriedFindTitle'
    | 'games.ransomLudoTitle'
    | 'games.empireTitle'
    | 'games.mindSyncTitle'
    | 'games.wordRaceTitle'
    | 'games.dotsBoxesTitle'
    | 'games.fourInRowTitle'
    | 'games.mancalaTitle'
    | 'games.reversiTitle'
    | 'games.quartoTitle'
    | 'games.chessTitle';
  descriptionKey:
    | 'games.buriedFindDesc'
    | 'games.ransomLudoDesc'
    | 'games.empireDesc'
    | 'games.mindSyncDesc'
    | 'games.wordRaceDesc'
    | 'games.dotsBoxesDesc'
    | 'games.fourInRowDesc'
    | 'games.mancalaDesc'
    | 'games.reversiDesc'
    | 'games.quartoDesc'
    | 'games.chessDesc';
}

/**
 * Shared registry for Stages 5-10. All eleven hub games are playable.
 */
export const GAME_REGISTRY: ReadonlyArray<GameRegistryEntry> = [
  {
    kind: 'buried_treasure',
    availability: 'playable',
    stageNumber: 5,
    titleKey: 'games.buriedFindTitle',
    descriptionKey: 'games.buriedFindDesc',
  },
  {
    kind: 'ransom_ludo',
    availability: 'playable',
    stageNumber: 6,
    titleKey: 'games.ransomLudoTitle',
    descriptionKey: 'games.ransomLudoDesc',
  },
  {
    kind: 'our_little_empire',
    availability: 'playable',
    stageNumber: 7,
    titleKey: 'games.empireTitle',
    descriptionKey: 'games.empireDesc',
  },
  {
    kind: 'mind_sync',
    availability: 'playable',
    stageNumber: 8,
    titleKey: 'games.mindSyncTitle',
    descriptionKey: 'games.mindSyncDesc',
  },
  {
    kind: 'word_race',
    availability: 'playable',
    stageNumber: 9,
    titleKey: 'games.wordRaceTitle',
    descriptionKey: 'games.wordRaceDesc',
  },
  {
    kind: 'dots_boxes',
    availability: 'playable',
    stageNumber: 9,
    titleKey: 'games.dotsBoxesTitle',
    descriptionKey: 'games.dotsBoxesDesc',
  },
  {
    kind: 'four_in_a_row',
    availability: 'playable',
    stageNumber: 9,
    titleKey: 'games.fourInRowTitle',
    descriptionKey: 'games.fourInRowDesc',
  },
  {
    kind: 'mancala',
    availability: 'playable',
    stageNumber: 10,
    titleKey: 'games.mancalaTitle',
    descriptionKey: 'games.mancalaDesc',
  },
  {
    kind: 'reversi',
    availability: 'playable',
    stageNumber: 10,
    titleKey: 'games.reversiTitle',
    descriptionKey: 'games.reversiDesc',
  },
  {
    kind: 'quarto',
    availability: 'playable',
    stageNumber: 10,
    titleKey: 'games.quartoTitle',
    descriptionKey: 'games.quartoDesc',
  },
  {
    kind: 'chess',
    availability: 'playable',
    stageNumber: 10,
    titleKey: 'games.chessTitle',
    descriptionKey: 'games.chessDesc',
  },
];

export function getGameRegistryEntry(kind: string): GameRegistryEntry | undefined {
  return GAME_REGISTRY.find((entry) => entry.kind === kind);
}
