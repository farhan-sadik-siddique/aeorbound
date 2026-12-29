import type { Json } from '../../types/database';
import type { GameKind, GameSessionRow } from './gameTypes';

/**
 * Maps Supabase RPC errors from create_game_session into a clear, actionable
 * message. In particular, previews running before v3_9 / v3_9_1 SQL bundles
 * are applied return "Game kind is not yet available".
 */
export function isMissingGameMigrationError(rawError: string): boolean {
  const lower = rawError.toLowerCase();
  return (
    lower.includes('game kind is not yet available') ||
    lower.includes('game_sessions_kind_check') ||
    lower.includes('check constraint')
  );
}

/**
 * Builds a valid local-only initial session for all 11 games so `#demo` /
 * preview testing never hits Supabase RPCs or fails silently.
 */
export function createDemoGameSession(
  kind: GameKind,
  coupleId: string,
  meId: string,
  partnerId: string,
  rewardTitle?: string,
  rewardDescription?: string
): GameSessionRow {
  const now = new Date().toISOString();
  const base: GameSessionRow = {
    id: `demo-${kind}-${Date.now()}`,
    couple_id: coupleId,
    kind,
    status: kind === 'buried_treasure' ? 'setup' : 'active',
    created_by: meId,
    player_a: meId,
    player_b: partnerId,
    current_turn_user_id: kind === 'buried_treasure' ? null : meId,
    winner_id: null,
    turn_number: 0,
    config: {} as Json,
    public_state: {} as Json,
    reward_title: rewardTitle?.trim() || null,
    reward_description: rewardTitle?.trim() ? rewardDescription?.trim() || null : null,
    reward_coupon_id: null,
    started_at: kind === 'buried_treasure' ? null : now,
    completed_at: null,
    created_at: now,
    updated_at: now,
  };

  switch (kind) {
    case 'word_race':
      return {
        ...base,
        config: { word_length: 5, max_guesses: 6 },
        public_state: {
          phase: 'playing',
          word_length: 5,
          max_guesses: 6,
          guesses: [],
          revealed_word: null,
          outcome: null,
        },
      };
    case 'dots_boxes':
      return {
        ...base,
        config: { rows: 4, cols: 4 },
        public_state: {
          rows: 4,
          cols: 4,
          h_edges: {},
          v_edges: {},
          boxes: {},
          scores: { [meId]: 0, [partnerId]: 0 },
          last_edge: null,
          last_closed_boxes: [],
          bonus_turn: false,
          outcome: null,
        },
      };
    case 'four_in_a_row':
      return {
        ...base,
        config: { rows: 6, cols: 7 },
        public_state: {
          rows: 6,
          cols: 7,
          board: Array.from({ length: 6 }, () => Array.from({ length: 7 }, () => null)),
          last_move: null,
          winning_cells: null,
          outcome: null,
        },
      };
    case 'mancala':
      return {
        ...base,
        config: { pits_per_side: 6, seeds_per_pit: 4 },
        public_state: {
          pits: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0],
          last_pit: null,
          last_landed: null,
          free_turn: false,
          captured: 0,
          outcome: null,
        },
      };
    case 'reversi': {
      const board: Array<Array<string | null>> = Array.from({ length: 8 }, () =>
        Array.from({ length: 8 }, () => null)
      );
      board[3][3] = partnerId;
      board[3][4] = meId;
      board[4][3] = meId;
      board[4][4] = partnerId;
      return {
        ...base,
        config: { rows: 8, cols: 8 },
        public_state: {
          board,
          scores: { [meId]: 2, [partnerId]: 2 },
          last_move: null,
          last_flips: [],
          passed_player_id: null,
          outcome: null,
        },
      };
    }
    case 'quarto':
      return {
        ...base,
        config: { rows: 4, cols: 4, pieces: 16 },
        public_state: {
          phase: 'select_piece',
          board: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => null)),
          available_pieces: Array.from({ length: 16 }, (_, i) => i),
          pending_piece: null,
          last_move: null,
          winning_cells: null,
          outcome: null,
        },
      };
    case 'chess':
      return {
        ...base,
        config: { variant: 'standard' },
        public_state: {
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          ply: 0,
          white_user_id: meId,
          black_user_id: partnerId,
          history: [],
          in_check: false,
          status: 'playing',
          result: null,
          last_move: null,
          outcome: null,
        },
      };
    default:
      return base;
  }
}

export const SUPPORTED_GAME_KINDS: ReadonlySet<string> = new Set<GameKind>([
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
