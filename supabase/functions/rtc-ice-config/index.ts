import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildCorsHeaders, handleCorsPreflight } from '../_shared/cors.ts';
import { buildRtcIceConfig } from './iceConfig.ts';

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
 * Authenticated Edge Function returning WebRTC ICE server configuration
 * for paired couple members (zero anon access).
 *
 * Returns public Google STUN servers by default and appends TURN entries
 * only when optional server-side secrets (TURN_URLS, TURN_USERNAME,
 * TURN_CREDENTIAL) are configured.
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
  const userId = userData.user.id;

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Enforce paired couple membership (zero anon or unpaired access).
  const { data: membership, error: memberError } = await adminClient
    .from('couple_members')
    .select('couple_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (memberError || !membership?.couple_id) {
    return respond({ error: 'Forbidden: paired couple membership required' }, 403);
  }

  const { count, error: countError } = await adminClient
    .from('couple_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('couple_id', membership.couple_id);

  if (countError || (count ?? 0) < 2) {
    return respond({ error: 'Forbidden: partner has not joined yet' }, 403);
  }

  const config = buildRtcIceConfig({
    turnUrls: Deno.env.get('TURN_URLS'),
    turnUsername: Deno.env.get('TURN_USERNAME'),
    turnCredential: Deno.env.get('TURN_CREDENTIAL'),
  });

  return respond({
    iceServers: config.iceServers,
    provider: config.provider,
    relayAvailable: config.relayAvailable,
    ttlSeconds: config.ttlSeconds,
    warning: config.warning,
  });
});
