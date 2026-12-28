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
 * JWT-verified Edge Function that sends a strictly generic "Incoming call"
 * (or "You have something new" when show_details is off) Web Push alert to
 * the caller's paired partner. Accepts only { call_id }, verifies ownership
 * and ringing/unexpired status, deduplicates atomically per call_id via
 * push_sent_at, and derives the recipient server-side from public.calls +
 * public.couple_members.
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
  const callerId = userData.user.id;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return respond({ error: 'Invalid JSON body' }, 400);
  }

  const callId = typeof body.call_id === 'string' ? body.call_id.trim() : '';
  if (!UUID_RE.test(callId)) {
    return respond({ error: 'Invalid call_id' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: callRow, error: callError } = await adminClient
    .from('calls')
    .select('id, couple_id, caller_id, status, expires_at, push_sent_at')
    .eq('id', callId)
    .maybeSingle();

  if (callError || !callRow) {
    return respond({ error: 'Call not found' }, 404);
  }
  if (callRow.caller_id !== callerId) {
    return respond({ error: 'Forbidden' }, 403);
  }
  if (Date.parse(String(callRow.expires_at)) <= Date.now()) {
    return respond({ ok: true, status: 'expired' });
  }
  if (callRow.status !== 'ringing') {
    return respond({ ok: true, status: 'not_ringing' });
  }
  if (callRow.push_sent_at) {
    return respond({ ok: true, status: 'already_sent' });
  }

  // Verify caller belongs to couple and derive partner recipient server-side.
  const { data: members } = await adminClient
    .from('couple_members')
    .select('user_id')
    .eq('couple_id', callRow.couple_id);

  const memberIds = (members ?? []).map((m) => String(m.user_id));
  if (!memberIds.includes(callerId)) {
    return respond({ error: 'Forbidden' }, 403);
  }
  const recipientUserId = memberIds.find((id) => id !== callerId);
  if (!recipientUserId) {
    return respond({ ok: true, status: 'no_partner' });
  }

  // Atomic per-call_id deduplication claim.
  const nowIso = new Date().toISOString();
  const { data: claimed, error: claimError } = await adminClient
    .from('calls')
    .update({ push_sent_at: nowIso })
    .eq('id', callId)
    .eq('status', 'ringing')
    .gt('expires_at', nowIso)
    .is('push_sent_at', null)
    .select('id')
    .maybeSingle();

  if (claimError) {
    return respond({ error: 'Could not claim call notification' }, 500);
  }
  if (!claimed) {
    return respond({ ok: true, status: 'already_sent' });
  }

  const { data: prefs } = await adminClient
    .from('notification_preferences')
    .select('call_enabled, show_details')
    .eq('user_id', recipientUserId)
    .maybeSingle();

  if (!isPushPrefEnabled('call', (prefs as Record<string, unknown> | null) ?? null)) {
    await adminClient.from('push_log').insert({
      user_id: recipientUserId,
      kind: 'call',
      status: 'skipped_pref',
      http_status: null,
    });
    return respond({ ok: true, status: 'skipped_pref' });
  }

  const { data: isQuiet } = await adminClient.rpc('is_in_quiet_hours', {
    p_user_id: recipientUserId,
    p_at: nowIso,
  });
  if (isQuiet === true) {
    await adminClient.from('push_log').insert({
      user_id: recipientUserId,
      kind: 'call',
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

  // Short TTL (60s) so stale incoming-call pushes are dropped by push services.
  const outcomes = await dispatchToSubscriptions(rows, 'call', showDetails, async (sub, payload) => {
    const res = await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      },
      payload,
      { TTL: 60 }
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
        kind: 'call',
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
