import { createClient } from 'jsr:@supabase/supabase-js@2';
import { constantTimeEquals } from '../_shared/payload.ts';
import { runChatCleanup, type ExpiredMessageRef } from '../_shared/chatCleanup.ts';

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const CLEANUP_BATCH_LIMIT = 500;

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Server configuration missing' }, 500);
  }
  if (!(await constantTimeEquals(authHeader, `Bearer ${serviceRoleKey}`))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  const nowIso = new Date().toISOString();

  try {
    const result = await runChatCleanup(
      {
        listExpiredMessages: async (cutoffIso) => {
          const { data, error } = await adminClient
            .from('messages')
            .select('id, couple_id, kind')
            .lte('expires_at', cutoffIso)
            .order('expires_at', { ascending: true })
            .limit(CLEANUP_BATCH_LIMIT);
          if (error) {
            throw new Error(`Failed listing expired messages: ${error.message}`);
          }
          return (data ?? []) as ExpiredMessageRef[];
        },
        // Stage 3 will delete private Storage objects at couple_id/message_id here
        // BEFORE database rows are removed.
        deleteAttachmentsForMessages: async () => 0,
        deleteMessagesByIds: async (ids) => {
          const { error, count } = await adminClient
            .from('messages')
            .delete({ count: 'exact' })
            .in('id', [...ids]);
          if (error) {
            throw new Error(`Failed deleting expired messages: ${error.message}`);
          }
          return count ?? ids.length;
        },
      },
      nowIso
    );

    return jsonResponse({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cleanup failed';
    return jsonResponse({ error: message }, 500);
  }
});
