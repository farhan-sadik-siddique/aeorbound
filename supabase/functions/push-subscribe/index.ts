import { createClient } from 'jsr:@supabase/supabase-js@2';
import { isAllowedPushEndpoint } from '../_shared/payload.ts';

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !anonKey || !authHeader.startsWith('Bearer ')) {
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  if (!endpoint || endpoint.length > 2048 || !isAllowedPushEndpoint(endpoint)) {
    return jsonResponse({ error: 'Invalid push endpoint' }, 400);
  }

  if (req.method === 'DELETE') {
    const { error } = await userClient
      .from('push_subscriptions')
      .delete()
      .eq('user_id', userId)
      .eq('endpoint', endpoint);
    if (error) {
      return jsonResponse({ error: 'Could not remove subscription' }, 500);
    }
    return jsonResponse({ ok: true });
  }

  const p256dh = typeof body.p256dh === 'string' ? body.p256dh.trim() : '';
  const auth = typeof body.auth === 'string' ? body.auth.trim() : '';
  if (!p256dh || p256dh.length > 512 || !auth || auth.length > 512) {
    return jsonResponse({ error: 'Invalid subscription keys' }, 400);
  }

  // Derive couple_id strictly from the authenticated user's membership.
  const { data: membership } = await userClient
    .from('couple_members')
    .select('couple_id')
    .eq('user_id', userId)
    .maybeSingle();

  const { error: upsertError } = await userClient.from('push_subscriptions').upsert(
    {
      user_id: userId,
      couple_id: membership?.couple_id ?? null,
      endpoint,
      p256dh,
      auth,
      enabled: true,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,endpoint' }
  );

  if (upsertError) {
    return jsonResponse({ error: 'Could not save subscription' }, 500);
  }

  return jsonResponse({ ok: true }, 201);
});
