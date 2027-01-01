import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildCorsHeaders, handleCorsPreflight } from '../_shared/cors.ts';
import { parseChessMoveRequest, validateAndApplyChessMove } from './chessEngine.ts';

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  corsHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...corsHeaders },
  });
}

/**
 * Authoritative Chess move Edge Function (deploy with --no-verify-jwt).
 * Verifies the caller's Bearer JWT via supabase.auth.getUser(), checks couple
 * membership and active color, validates the move with chess.js, and commits
 * atomically via service_role RPC commit_chess_move() with optimistic ply lock.
 */
Deno.serve(async (req: Request) => {
  const allowedOrigins = Deno.env.get('ALLOWED_ORIGINS');
  const preflight = handleCorsPreflight(req, allowedOrigins);
  if (preflight) return preflight;

  const corsHeaders = buildCorsHeaders(req.headers.get('Origin'), allowedOrigins);
  const respond = (body: Record<string, unknown>, status = 200) =>
    jsonResponse(body, status, corsHeaders);

  if (req.method !== 'POST') {
    return respond({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: 'Server configuration missing' }, 500);
  }
  if (!authHeader.startsWith('Bearer ')) {
    return respond({ error: 'Missing authorization' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return respond({ error: 'Invalid session' }, 401);
  }
  const actorId = userData.user.id;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return respond({ error: 'Invalid JSON body' }, 400);
  }

  const parsed = parseChessMoveRequest(rawBody);
  if ('ok' in parsed && !parsed.ok) {
    return respond({ error: parsed.error }, parsed.status);
  }
  const moveReq = parsed as Exclude<typeof parsed, { ok: false }>;

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: membership, error: memberError } = await adminClient
    .from('couple_members')
    .select('couple_id')
    .eq('user_id', actorId)
    .maybeSingle();

  if (memberError || !membership?.couple_id) {
    return respond({ error: 'Forbidden: paired couple membership required' }, 403);
  }

  const { data: sessionRow, error: sessionError } = await adminClient
    .from('game_sessions')
    .select('id, couple_id, kind, status, player_a, player_b, current_turn_user_id, public_state')
    .eq('id', moveReq.sessionId)
    .eq('couple_id', membership.couple_id)
    .eq('kind', 'chess')
    .maybeSingle();

  if (sessionError || !sessionRow) {
    return respond({ error: 'Chess session not found' }, 404);
  }

  if (sessionRow.status !== 'active') {
    return respond({ error: 'This match is not active' }, 409);
  }

  const state = (sessionRow.public_state ?? {}) as Record<string, unknown>;
  const fen =
    typeof state.fen === 'string'
      ? state.fen
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const currentPly = typeof state.ply === 'number' ? state.ply : 0;
  const whiteUserId =
    typeof state.white_user_id === 'string' ? state.white_user_id : String(sessionRow.player_a);
  const blackUserId =
    typeof state.black_user_id === 'string' ? state.black_user_id : String(sessionRow.player_b);

  const applied = validateAndApplyChessMove({
    fen,
    currentPly,
    whiteUserId,
    blackUserId,
    actorId,
    request: moveReq,
  });

  if (!applied.ok) {
    return respond({ error: applied.error }, applied.status);
  }

  const { data: committed, error: commitError } = await adminClient.rpc('commit_chess_move', {
    p_session_id: moveReq.sessionId,
    p_actor_id: actorId,
    p_expected_ply: moveReq.expectedPly,
    p_next_fen: applied.nextFen,
    p_san: applied.san,
    p_from: applied.from,
    p_to: applied.to,
    p_promotion: applied.promotion,
    p_in_check: applied.inCheck,
    p_next_status: applied.nextStatus,
    p_result: applied.result,
    p_winner_id: applied.winnerId,
    p_outcome: applied.outcome,
  });

  if (commitError) {
    const msg = commitError.message || 'Failed to commit chess move';
    if (msg.includes('PLY_CONFLICT') || msg.includes('NOT_YOUR_TURN') || msg.includes('SESSION_NOT_ACTIVE')) {
      return respond({ error: 'Conflict: board updated by another move' }, 409);
    }
    return respond({ error: msg }, 500);
  }

  return respond(committed as Record<string, unknown>, 200);
});
