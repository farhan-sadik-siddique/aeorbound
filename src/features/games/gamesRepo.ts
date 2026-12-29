import { supabase } from '../../lib/supabase';
import type { Json } from '../../types/database';
import {
  parseBoardSecret,
  type BuriedBoardSecret,
  type ClaimRewardRpcResponse,
  type DigRpcResponse,
  type GameKind,
  type GameMoveRow,
  type GameSessionRow,
  type GridSpot,
} from './gameTypes';

/**
 * Client repository for shared Games Hub and Buried Find.
 * Reads use RLS-filtered public.game_sessions and public.game_moves.
 * All mutations and secret reads go strictly through SECURITY DEFINER RPCs.
 * This module never queries game_secrets directly.
 */

export async function listGameSessions(coupleId: string): Promise<{
  data: GameSessionRow[];
  error: string | null;
}> {
  const { data, error } = await supabase
    .from('game_sessions')
    .select('*')
    .eq('couple_id', coupleId)
    .order('updated_at', { ascending: false })
    .limit(30);

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as GameSessionRow[], error: null };
}

export async function getGameSession(sessionId: string): Promise<{
  data: GameSessionRow | null;
  error: string | null;
}> {
  const { data, error } = await supabase
    .from('game_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  return { data: (data as GameSessionRow | null) ?? null, error: null };
}

export async function listGameMoves(sessionId: string): Promise<{
  data: GameMoveRow[];
  error: string | null;
}> {
  const { data, error } = await supabase
    .from('game_moves')
    .select('*')
    .eq('session_id', sessionId)
    .order('turn_number', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as GameMoveRow[], error: null };
}

export async function createGameSession(
  kind: GameKind,
  rewardTitle?: string,
  rewardDescription?: string
): Promise<{ data: GameSessionRow | null; error: string | null }> {
  const { data, error } = await supabase.rpc('create_game_session', {
    p_kind: kind,
    p_reward_title: rewardTitle?.trim() || null,
    p_reward_description: rewardDescription?.trim() || null,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as GameSessionRow | null) ?? null, error: null };
}

export async function lockBuriedBoard(
  sessionId: string,
  spots: GridSpot[],
  clue?: string
): Promise<{ data: GameSessionRow | null; error: string | null }> {
  const payload = spots.map((s) => ({ x: s.x, y: s.y })) as unknown as Json;
  const { data, error } = await supabase.rpc('lock_buried_treasure_board', {
    p_session_id: sessionId,
    p_spots: payload,
    p_clue: clue?.trim() || null,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as GameSessionRow | null) ?? null, error: null };
}

export async function getMyBuriedBoard(sessionId: string): Promise<{
  data: BuriedBoardSecret | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('get_my_buried_treasure_board', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: parseBoardSecret(data), error: null };
}

export async function submitBuriedDig(
  sessionId: string,
  x: number,
  y: number
): Promise<{ data: DigRpcResponse | null; error: string | null }> {
  const { data, error } = await supabase.rpc('submit_buried_treasure_dig', {
    p_session_id: sessionId,
    p_x: x,
    p_y: y,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as DigRpcResponse | null) ?? null, error: null };
}

export async function cancelGameSession(sessionId: string): Promise<{
  data: GameSessionRow | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('cancel_game_session', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as GameSessionRow | null) ?? null, error: null };
}

export async function claimGameReward(sessionId: string): Promise<{
  data: ClaimRewardRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('claim_game_reward', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as ClaimRewardRpcResponse | null) ?? null, error: null };
}

export async function rollLudoDie(sessionId: string): Promise<{
  data: import('./ludoLogic').LudoRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('roll_ludo_die', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./ludoLogic').LudoRpcResponse | null) ?? null, error: null };
}

export async function moveLudoToken(
  sessionId: string,
  tokenIndex: number
): Promise<{
  data: import('./ludoLogic').LudoRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('move_ludo_token', {
    p_session_id: sessionId,
    p_token_index: tokenIndex,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./ludoLogic').LudoRpcResponse | null) ?? null, error: null };
}

export async function setLudoRansom(
  sessionId: string,
  prompt: string
): Promise<{
  data: import('./ludoLogic').LudoRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('set_ludo_ransom', {
    p_session_id: sessionId,
    p_prompt: prompt.trim(),
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./ludoLogic').LudoRpcResponse | null) ?? null, error: null };
}

export async function releaseLudoRansom(
  sessionId: string,
  tokenIndex: number
): Promise<{
  data: import('./ludoLogic').LudoRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('release_ludo_ransom', {
    p_session_id: sessionId,
    p_token_index: tokenIndex,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./ludoLogic').LudoRpcResponse | null) ?? null, error: null };
}

export async function rollEmpireTurn(sessionId: string): Promise<{
  data: import('./empireLogic').EmpireRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('roll_empire_turn', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./empireLogic').EmpireRpcResponse | null) ?? null, error: null };
}

export async function buyEmpireProperty(sessionId: string): Promise<{
  data: import('./empireLogic').EmpireRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('buy_empire_property', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./empireLogic').EmpireRpcResponse | null) ?? null, error: null };
}

export async function upgradeEmpireProperty(sessionId: string): Promise<{
  data: import('./empireLogic').EmpireRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('upgrade_empire_property', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./empireLogic').EmpireRpcResponse | null) ?? null, error: null };
}

export async function skipEmpireAction(sessionId: string): Promise<{
  data: import('./empireLogic').EmpireRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('skip_empire_action', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as unknown as import('./empireLogic').EmpireRpcResponse | null) ?? null, error: null };
}

export async function getMindSyncTarget(sessionId: string): Promise<{
  data: import('./mindSyncLogic').MindSyncTargetPayload | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('get_mind_sync_target', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./mindSyncLogic').MindSyncTargetPayload | null) ?? null,
    error: null,
  };
}

export async function submitMindSyncClue(
  sessionId: string,
  clue: string
): Promise<{
  data: import('./mindSyncLogic').MindSyncRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('submit_mind_sync_clue', {
    p_session_id: sessionId,
    p_clue: clue.trim(),
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./mindSyncLogic').MindSyncRpcResponse | null) ?? null,
    error: null,
  };
}

export async function submitMindSyncGuess(
  sessionId: string,
  guess: number
): Promise<{
  data: import('./mindSyncLogic').MindSyncRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('submit_mind_sync_guess', {
    p_session_id: sessionId,
    p_guess: guess,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./mindSyncLogic').MindSyncRpcResponse | null) ?? null,
    error: null,
  };
}

export async function submitWordRaceGuess(
  sessionId: string,
  guess: string
): Promise<{
  data: import('./wordRaceLogic').WordRaceRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('submit_word_race_guess', {
    p_session_id: sessionId,
    p_guess: guess.trim().toLowerCase(),
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./wordRaceLogic').WordRaceRpcResponse | null) ?? null,
    error: null,
  };
}

export async function placeDotsBoxesEdge(
  sessionId: string,
  orient: import('./dotsBoxesLogic').EdgeOrient,
  row: number,
  col: number
): Promise<{
  data: import('./dotsBoxesLogic').DotsBoxesRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('place_dots_boxes_edge', {
    p_session_id: sessionId,
    p_orient: orient,
    p_row: row,
    p_col: col,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./dotsBoxesLogic').DotsBoxesRpcResponse | null) ?? null,
    error: null,
  };
}

export async function dropFourInRowDisc(
  sessionId: string,
  col: number
): Promise<{
  data: import('./fourInRowLogic').FourInRowRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('drop_four_in_a_row_disc', {
    p_session_id: sessionId,
    p_col: col,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./fourInRowLogic').FourInRowRpcResponse | null) ?? null,
    error: null,
  };
}

export async function playMancalaPit(
  sessionId: string,
  pit: number
): Promise<{
  data: import('./mancalaLogic').MancalaRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('play_mancala_pit', {
    p_session_id: sessionId,
    p_pit: pit,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./mancalaLogic').MancalaRpcResponse | null) ?? null,
    error: null,
  };
}

export async function placeReversiDisc(
  sessionId: string,
  row: number,
  col: number
): Promise<{
  data: import('./reversiLogic').ReversiRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('place_reversi_disc', {
    p_session_id: sessionId,
    p_row: row,
    p_col: col,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./reversiLogic').ReversiRpcResponse | null) ?? null,
    error: null,
  };
}

export async function selectQuartoPiece(
  sessionId: string,
  piece: number
): Promise<{
  data: import('./quartoLogic').QuartoRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('select_quarto_piece', {
    p_session_id: sessionId,
    p_piece: piece,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./quartoLogic').QuartoRpcResponse | null) ?? null,
    error: null,
  };
}

export async function placeQuartoPiece(
  sessionId: string,
  row: number,
  col: number
): Promise<{
  data: import('./quartoLogic').QuartoRpcResponse | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('place_quarto_piece', {
    p_session_id: sessionId,
    p_row: row,
    p_col: col,
  });

  if (error) return { data: null, error: error.message };
  return {
    data: (data as unknown as import('./quartoLogic').QuartoRpcResponse | null) ?? null,
    error: null,
  };
}

export async function submitChessMove(params: {
  sessionId: string;
  from: string;
  to: string;
  promotion?: import('./chessLogic').ChessPromotion;
  expectedPly: number;
}): Promise<{
  data: import('./chessLogic').ChessMoveRpcResponse | null;
  error: string | null;
  conflict?: boolean;
}> {
  const { data, error } = await supabase.functions.invoke('chess-move', {
    body: {
      sessionId: params.sessionId,
      from: params.from,
      to: params.to,
      promotion: params.promotion,
      expectedPly: params.expectedPly,
    },
  });

  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    return {
      data: null,
      error: error.message,
      conflict: status === 409,
    };
  }
  return {
    data: (data as unknown as import('./chessLogic').ChessMoveRpcResponse | null) ?? null,
    error: null,
  };
}

export async function resignChessGame(sessionId: string): Promise<{
  data: GameSessionRow | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('resign_chess_game', {
    p_session_id: sessionId,
  });

  if (error) return { data: null, error: error.message };
  return { data: (data as GameSessionRow | null) ?? null, error: null };
}



