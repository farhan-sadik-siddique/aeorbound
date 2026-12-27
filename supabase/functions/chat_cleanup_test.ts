import {
  DEFAULT_CHAT_TTL_MS,
  deleteAttachmentsByMessage,
  parsePostgresIntervalMs,
  runChatCleanup,
  selectOrphanPaths,
  type ExpiredMessageRef,
} from './_shared/chatCleanup.ts';

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

Deno.test('parsePostgresIntervalMs parses prod 3h, scratch 2m, and falls back safely', () => {
  assertEquals(parsePostgresIntervalMs('03:00:00'), 3 * 3_600_000, '3h clock');
  assertEquals(parsePostgresIntervalMs('00:02:00'), 2 * 60_000, '2m clock');
  assertEquals(parsePostgresIntervalMs('3 hours'), 3 * 3_600_000, '3 hours text');
  assertEquals(parsePostgresIntervalMs('2 minutes'), 2 * 60_000, '2 minutes text');
  assertEquals(parsePostgresIntervalMs('PT2M'), 2 * 60_000, 'ISO PT2M');
  assertEquals(parsePostgresIntervalMs('bad-input'), DEFAULT_CHAT_TTL_MS, 'fallback');
});

Deno.test('runChatCleanup returns zeros when no messages are expired', async () => {
  let deleteCalled = false;
  const result = await runChatCleanup({
    listExpiredMessages: async () => [],
    deleteAttachmentsForMessages: async () => {
      deleteCalled = true;
      return { deletedCount: 0, failedMessageIds: [] };
    },
    deleteMessagesByIds: async () => {
      deleteCalled = true;
      return 0;
    },
  });

  assertEquals(result.expiredFound, 0, 'expiredFound');
  assertEquals(result.attachmentsDeleted, 0, 'attachmentsDeleted');
  assertEquals(result.messagesDeleted, 0, 'messagesDeleted');
  assertEquals(result.messagesDeferredForRetry, 0, 'messagesDeferredForRetry');
  assertEquals(deleteCalled, false, 'should not invoke deletion when empty');
});

Deno.test('runChatCleanup deletes Storage attachments before DB rows and keeps failed rows for retry', async () => {
  const order: string[] = [];
  const sample: ExpiredMessageRef[] = [
    { id: 'm1', couple_id: 'c1', kind: 'text' },
    { id: 'm2', couple_id: 'c1', kind: 'image' },
    { id: 'm3', couple_id: 'c1', kind: 'video' },
  ];

  const result = await runChatCleanup(
    {
      listExpiredMessages: async (nowIso) => {
        order.push(`list:${nowIso}`);
        return sample;
      },
      deleteAttachmentsForMessages: async (msgs) => {
        order.push(`storage:${msgs.length}`);
        return deleteAttachmentsByMessage(
          [
            { message_id: 'm2', storage_path: 'c1/m2/a2' },
            { message_id: 'm3', storage_path: 'c1/m3/a3' },
          ],
          async (paths) => {
            if (paths[0] === 'c1/m3/a3') {
              return { deleted: [], failed: ['c1/m3/a3'] };
            }
            return { deleted: [...paths], failed: [] };
          }
        );
      },
      deleteMessagesByIds: async (ids) => {
        order.push(`db:${ids.join(',')}`);
        return ids.length;
      },
    },
    '2026-12-27T12:00:00.000Z'
  );

  assertEquals(order[0], 'list:2026-12-27T12:00:00.000Z', 'list runs first');
  assertEquals(order[1], 'storage:3', 'storage cleanup runs second');
  assertEquals(order[2], 'db:m1,m2', 'm3 kept for next Cron retry after Storage failure');
  assertEquals(result.expiredFound, 3, 'expiredFound');
  assertEquals(result.attachmentsDeleted, 1, 'attachmentsDeleted');
  assertEquals(result.messagesDeleted, 2, 'messagesDeleted');
  assertEquals(result.messagesDeferredForRetry, 1, 'messagesDeferredForRetry');
});

Deno.test('runChatCleanup scans and deletes orphan uploads older than server TTL only', async () => {
  const nowIso = '2026-12-27T12:00:00.000Z';
  const nowMs = Date.parse(nowIso);
  const twoMinMs = 2 * 60_000;

  const objects = [
    { path: 'c1/m-old-orphan/a1', createdAtMs: nowMs - twoMinMs - 10_000 },
    { path: 'c1/m-old-tracked/a2', createdAtMs: nowMs - twoMinMs - 10_000 },
    { path: 'c1/m-fresh-orphan/a3', createdAtMs: nowMs - 30_000 },
  ];
  const existing = new Set(['c1/m-old-tracked/a2']);
  const orphans = selectOrphanPaths(objects, existing, nowMs, twoMinMs);
  assertEquals(orphans.length, 1, 'only old orphan selected');
  assertEquals(orphans[0], 'c1/m-old-orphan/a1', 'correct orphan selected');

  const removed: string[] = [];
  const result = await runChatCleanup(
    {
      getChatTtlMs: async () => twoMinMs,
      listExpiredMessages: async () => [],
      deleteAttachmentsForMessages: async () => ({ deletedCount: 0, failedMessageIds: [] }),
      deleteMessagesByIds: async () => 0,
      listStorageObjects: async () => objects,
      findExistingAttachmentPaths: async () => existing,
      removeStoragePaths: async (paths) => {
        removed.push(...paths);
        return { deleted: [...paths], failed: [] };
      },
    },
    nowIso
  );

  assertEquals(removed.length, 1, 'removed count');
  assertEquals(removed[0], 'c1/m-old-orphan/a1', 'orphan removed');
  assertEquals(result.orphansScanned, 3, 'orphansScanned');
  assertEquals(result.orphansDeleted, 1, 'orphansDeleted');
  assertEquals(result.orphansFailed, 0, 'orphansFailed');
  assertEquals(result.ttlMs, twoMinMs, 'ttlMs');
});

Deno.test('runChatCleanup erases expired calls alongside expired messages', async () => {
  const deletedCalls: string[] = [];
  const result = await runChatCleanup(
    {
      listExpiredMessages: async () => [],
      deleteAttachmentsForMessages: async () => ({ deletedCount: 0, failedMessageIds: [] }),
      deleteMessagesByIds: async () => 0,
      listExpiredCallIds: async () => ['call-1', 'call-2'],
      deleteCallsByIds: async (ids) => {
        deletedCalls.push(...ids);
        return ids.length;
      },
    },
    '2026-12-27T12:00:00.000Z'
  );

  assertEquals(result.expiredCallsFound, 2, 'expiredCallsFound');
  assertEquals(result.callsDeleted, 2, 'callsDeleted');
  assertEquals(deletedCalls.join(','), 'call-1,call-2', 'deleted matching call IDs');
});

