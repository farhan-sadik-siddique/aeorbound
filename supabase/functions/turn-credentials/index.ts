import { createClient } from 'jsr:@supabase/supabase-js@2';
import { resolveTurnCredentials } from '../_shared/turnCredentials.ts';

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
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
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Server configuration missing' }, 500);
  }
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing authorization' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return jsonResponse({ error: 'Invalid session' }, 401);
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
    return jsonResponse({ error: 'Forbidden: paired couple membership required' }, 403);
  }

  const { count, error: countError } = await adminClient
    .from('couple_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('couple_id', membership.couple_id);

  if (countError || (count ?? 0) < 2) {
    return jsonResponse({ error: 'Forbidden: partner has not joined yet' }, 403);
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

  return jsonResponse({
    iceServers: result.iceServers,
    provider: result.provider,
    relayAvailable: result.relayAvailable,
    ttlSeconds: result.ttlSeconds,
    warning: result.warning,
  });
});
