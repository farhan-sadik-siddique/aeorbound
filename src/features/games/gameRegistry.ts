import type { GameKind } from './gameTypes';

export interface GameRegistryEntry {
  kind: GameKind;
  availability: 'playable' | 'coming_soon';
  stageNumber: 5 | 6 | 7 | 8;
  titleKey:
    | 'games.buriedFindTitle'
    | 'games.ransomLudoTitle'
    | 'games.empireTitle'
    | 'games.mindSyncTitle';
  descriptionKey:
    | 'games.buriedFindDesc'
    | 'games.ransomLudoDesc'
    | 'games.empireDesc'
    | 'games.mindSyncDesc';
}

/**
 * Shared registry for Stages 5-8. All four hub games are playable:
 * Buried Find (Stage 5), Ransom Ludo (Stage 6), Our Little Empire (Stage 7),
 * and Mind-Sync Spectrum (Stage 8).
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
];

export function getGameRegistryEntry(kind: string): GameRegistryEntry | undefined {
  return GAME_REGISTRY.find((entry) => entry.kind === kind);
}
