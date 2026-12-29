import { createClient } from 'jsr:@supabase/supabase-js@2';
import * as webpush from 'npm:web-push@4.0.0';
import { buildCorsHeaders, handleCorsPreflight } from '../_shared/cors.ts';
import {
  constantTimeEquals,
  dispatchToSubscriptions,
  isPushPrefEnabled,
  isValidPushKind,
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
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return respond({ error: 'Server configuration missing' }, 500);
  }
  if (!(await constantTimeEquals(authHeader, `Bearer ${serviceRoleKey}`))) {
    return respond({ error: 'Unauthorized' }, 401);
  }
  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return respond({ error: 'VAPID secrets not configured' }, 500);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return respond({ error: 'Invalid JSON body' }, 400);
  }

  const recipientUserId = typeof body.user_id === 'string' ? body.user_id.trim() : '';
  const kind = body.kind;
  if (!recipientUserId || !isValidPushKind(kind)) {
    return respond({ error: 'Invalid dispatch parameters' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: prefs } = await adminClient
    .from('notification_preferences')
    .select(
      'signal_enabled, letter_unlock_enabled, daily_answer_enabled, repair_revisit_enabled, message_enabled, call_enabled, show_details'
    )
    .eq('user_id', recipientUserId)
    .maybeSingle();

  if (!isPushPrefEnabled(kind, (prefs as Record<string, unknown> | null) ?? null)) {
    await adminClient.from('push_log').insert({
      user_id: recipientUserId,
      kind,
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
      kind,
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

  const outcomes = await dispatchToSubscriptions(rows, kind, showDetails, async (sub, payload) => {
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
        kind,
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
