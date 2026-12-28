import { createClient } from 'jsr:@supabase/supabase-js@2';
import { constantTimeEquals } from '../_shared/payload.ts';
import {
  DEFAULT_CHAT_TTL_MS,
  deleteAttachmentsByMessage,
  parsePostgresIntervalMs,
  runChatCleanup,
  type ExpiredMessageRef,
  type StorageObjectRef,
} from '../_shared/chatCleanup.ts';

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const CLEANUP_BATCH_LIMIT = 500;
const CHAT_MEDIA_BUCKET = 'chat-media';
const STORAGE_LIST_PAGE_SIZE = 100;
const ORPHAN_MAX_DEPTH = 3;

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

  async function removeStoragePaths(
    paths: ReadonlyArray<string>
  ): Promise<{ deleted: string[]; failed: string[] }> {
    const deleted: string[] = [];
    const failed: string[] = [];

    for (const path of paths) {
      try {
        const { error } = await adminClient.storage.from(CHAT_MEDIA_BUCKET).remove([path]);
        if (error) {
          failed.push(path);
        } else {
          deleted.push(path);
        }
      } catch {
        failed.push(path);
      }
    }

    return { deleted, failed };
  }

  async function listStorageObjectsRecursive(
    prefix = '',
    depth = 0
  ): Promise<StorageObjectRef[]> {
    if (depth > ORPHAN_MAX_DEPTH) return [];
    const results: StorageObjectRef[] = [];
    let offset = 0;

    while (true) {
      const { data, error } = await adminClient.storage.from(CHAT_MEDIA_BUCKET).list(prefix, {
        limit: STORAGE_LIST_PAGE_SIZE,
        offset,
        sortBy: { column: 'created_at', order: 'asc' },
      });
      if (error) {
        throw new Error(`Failed listing chat-media objects at "${prefix}": ${error.message}`);
      }
      const items = data ?? [];
      for (const item of items) {
        if (!item?.name) continue;
        const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
        const isFolder = item.id === null || item.id === undefined;
        if (isFolder) {
          const nested = await listStorageObjectsRecursive(fullPath, depth + 1);
          results.push(...nested);
        } else {
          const ts = typeof item.created_at === 'string' ? Date.parse(item.created_at) : Number.NaN;
          results.push({ path: fullPath, createdAtMs: ts });
        }
      }
      if (items.length < STORAGE_LIST_PAGE_SIZE) break;
      offset += STORAGE_LIST_PAGE_SIZE;
    }

    return results;
  }

  try {
    const result = await runChatCleanup(
      {
        getChatTtlMs: async () => {
          const { data, error } = await adminClient
            .from('chat_config')
            .select('ttl')
            .eq('id', true)
            .maybeSingle();
          if (error || !data?.ttl) return DEFAULT_CHAT_TTL_MS;
          return parsePostgresIntervalMs(data.ttl);
        },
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
        deleteAttachmentsForMessages: async (expiredMessages) => {
          const msgIds = expiredMessages.map((m) => m.id);
          if (msgIds.length === 0) {
            return { deletedCount: 0, failedMessageIds: [] };
          }
          const { data, error } = await adminClient
            .from('attachments')
            .select('message_id, storage_path')
            .in('message_id', msgIds);
          if (error) {
            throw new Error(`Failed listing expired attachments: ${error.message}`);
          }
          const rows = (data ?? []) as Array<{ message_id: string; storage_path: string }>;
          return deleteAttachmentsByMessage(rows, removeStoragePaths);
        },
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
        listExpiredCallIds: async (cutoffIso) => {
          const { data, error } = await adminClient
            .from('calls')
            .select('id')
            .lte('expires_at', cutoffIso)
            .order('expires_at', { ascending: true })
            .limit(CLEANUP_BATCH_LIMIT);
          if (error) {
            throw new Error(`Failed listing expired calls: ${error.message}`);
          }
          return (data ?? []).map((row) => String(row.id));
        },
        deleteCallsByIds: async (ids) => {
          const { error, count } = await adminClient
            .from('calls')
            .delete({ count: 'exact' })
            .in('id', [...ids]);
          if (error) {
            throw new Error(`Failed deleting expired calls: ${error.message}`);
          }
          return count ?? ids.length;
        },
        listStorageObjects: () => listStorageObjectsRecursive(),
        findExistingAttachmentPaths: async (paths) => {
          const existing = new Set<string>();
          for (let i = 0; i < paths.length; i += 200) {
            const batch = paths.slice(i, i + 200);
            const { data, error } = await adminClient
              .from('attachments')
              .select('storage_path')
              .in('storage_path', batch);
            if (error) {
              throw new Error(`Failed checking existing attachments: ${error.message}`);
            }
            for (const row of data ?? []) {
              if (typeof row.storage_path === 'string') existing.add(row.storage_path);
            }
          }
          return existing;
        },
        removeStoragePaths,
      },
      nowIso
    );

    return jsonResponse({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cleanup failed';
    return jsonResponse({ error: message }, 500);
  }
});
