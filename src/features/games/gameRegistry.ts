import type { GameKind } from './gameTypes';

export interface GameRegistryEntry {
  kind: GameKind;
  availability: 'playable' | 'coming_soon';
  stageNumber: 5 | 6 | 7;
  titleKey: 'games.buriedFindTitle' | 'games.ransomLudoTitle' | 'games.empireTitle';
  descriptionKey: 'games.buriedFindDesc' | 'games.ransomLudoDesc' | 'games.empireDesc';
}

/**
 * Shared registry for Stages 5-7. Stage 5 ships Buried Find only;
 * Ransom Ludo (Stage 6) and Our Little Empire (Stage 7) are reserved slots.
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
    availability: 'coming_soon',
    stageNumber: 6,
    titleKey: 'games.ransomLudoTitle',
    descriptionKey: 'games.ransomLudoDesc',
  },
  {
    kind: 'our_little_empire',
    availability: 'coming_soon',
    stageNumber: 7,
    titleKey: 'games.empireTitle',
    descriptionKey: 'games.empireDesc',
  },
];

export function getGameRegistryEntry(kind: string): GameRegistryEntry | undefined {
  return GAME_REGISTRY.find((entry) => entry.kind === kind);
}
