import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildCorsHeaders, handleCorsPreflight } from '../_shared/cors.ts';
import { resolveTurnCredentials } from '../_shared/turnCredentials.ts';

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
 * JWT-verified Edge Function that verifies the caller belongs to a paired
 * couple (2 members in couple_members) and returns short-lived ICE/TURN
 * credentials fetched server-side. TURN API keys never leave the server.
 * Falls back cleanly to public STUN with relayAvailable=false if TURN env
 * vars are not configured yet.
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

  // Verify the caller is a member of a paired couple.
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

  const result = await resolveTurnCredentials({
    provider: Deno.env.get('TURN_PROVIDER'),
    meteredDomain: Deno.env.get('METERED_DOMAIN'),
    meteredApiKey: Deno.env.get('METERED_API_KEY'),
    cloudflareKeyId: Deno.env.get('CLOUDFLARE_TURN_KEY_ID'),
    cloudflareApiToken: Deno.env.get('CLOUDFLARE_TURN_API_TOKEN'),
    staticUrls: Deno.env.get('TURN_STATIC_URLS'),
    staticUsername: Deno.env.get('TURN_STATIC_USERNAME'),
    staticCredential: Deno.env.get('TURN_STATIC_CREDENTIAL'),
  });

  return respond({
    iceServers: result.iceServers,
    provider: result.provider,
    relayAvailable: result.relayAvailable,
    ttlSeconds: result.ttlSeconds,
    warning: result.warning,
  });
});
