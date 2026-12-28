import { createClient } from 'jsr:@supabase/supabase-js@2';
import * as webpush from 'npm:web-push@4.0.0';
import { buildCorsHeaders, handleCorsPreflight } from '../_shared/cors.ts';
import {
  dispatchToSubscriptions,
  isPushPrefEnabled,
  type DispatchSubscription,
} from '../_shared/payload.ts';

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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * JWT-verified Edge Function that sends a strictly generic "New message"
 * (or "You have something new" when show_details is off) Web Push alert to
 * the sender's paired partner. Accepts only { message_id } and derives the
 * recipient server-side from public.messages + public.couple_members so zero
 * plaintext, filenames, sender names, or arbitrary recipient IDs are ever accepted.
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
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: 'Server configuration missing' }, 500);
  }
  if (!authHeader.startsWith('Bearer ')) {
    return respond({ error: 'Missing authorization' }, 401);
  }
  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return respond({ error: 'VAPID secrets not configured' }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return respond({ error: 'Invalid session' }, 401);
  }
  const senderId = userData.user.id;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return respond({ error: 'Invalid JSON body' }, 400);
  }

  const messageId = typeof body.message_id === 'string' ? body.message_id.trim() : '';
  if (!UUID_RE.test(messageId)) {
    return respond({ error: 'Invalid message_id' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Verify the caller owns this unexpired message.
  const { data: msg, error: msgError } = await adminClient
    .from('messages')
    .select('id, couple_id, sender_id, expires_at')
    .eq('id', messageId)
    .maybeSingle();

  if (msgError || !msg) {
    return respond({ error: 'Message not found' }, 404);
  }
  if (msg.sender_id !== senderId) {
    return respond({ error: 'Forbidden' }, 403);
  }
  if (Date.parse(String(msg.expires_at)) <= Date.now()) {
    return respond({ ok: true, status: 'expired' });
  }

  // Verify sender belongs to couple and derive partner recipient server-side.
  const { data: members } = await adminClient
    .from('couple_members')
    .select('user_id')
    .eq('couple_id', msg.couple_id);

  const memberIds = (members ?? []).map((m) => String(m.user_id));
  if (!memberIds.includes(senderId)) {
    return respond({ error: 'Forbidden' }, 403);
  }
  const recipientUserId = memberIds.find((id) => id !== senderId);
  if (!recipientUserId) {
    return respond({ ok: true, status: 'no_partner' });
  }

  const { data: prefs } = await adminClient
    .from('notification_preferences')
    .select('message_enabled, show_details')
    .eq('user_id', recipientUserId)
    .maybeSingle();

  if (!isPushPrefEnabled('message', (prefs as Record<string, unknown> | null) ?? null)) {
    await adminClient.from('push_log').insert({
      user_id: recipientUserId,
      kind: 'message',
      status: 'skipped_pref',
      http_status: null,
    });
    return respond({ ok: true, status: 'skipped_pref' });
  }

  const { data: isQuiet } = await adminClient.rpc('is_in_quiet_hours', {
    p_user_id: recipientUserId,
    p_at: new Date().toISOString(),
  });
  if (isQuiet === true) {
    await adminClient.from('push_log').insert({
      user_id: recipientUserId,
      kind: 'message',
      status: 'skipped_quiet',
      http_status: null,
    });
    return respond({ ok: true, status: 'skipped_quiet' });
  }

  const { data: subs } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', recipientUserId)
    .eq('enabled', true);

  const rows = (subs ?? []) as DispatchSubscription[];
  if (rows.length === 0) {
    return respond({ ok: true, status: 'no_subscriptions' });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const showDetails = Boolean(prefs?.show_details);

  const outcomes = await dispatchToSubscriptions(rows, 'message', showDetails, async (sub, payload) => {
    const res = await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      },
      payload,
      { TTL: 3600 }
    );
    return { statusCode: res.statusCode };
  });

  const prunedIds = outcomes.filter((o) => o.status === 'pruned').map((o) => o.subscriptionId);
  if (prunedIds.length > 0) {
    await adminClient.from('push_subscriptions').delete().in('id', prunedIds);
  }

  if (outcomes.length > 0) {
    await adminClient.from('push_log').insert(
      outcomes.map((o) => ({
        user_id: recipientUserId,
        kind: 'message',
        status: o.status,
        http_status: o.httpStatus,
      }))
    );
  }

  await adminClient.rpc('prune_old_push_logs');

  return respond({
    ok: true,
    sent: outcomes.filter((o) => o.status === 'sent').length,
    pruned: prunedIds.length,
    failed: outcomes.filter((o) => o.status === 'failed').length,
  });
});
