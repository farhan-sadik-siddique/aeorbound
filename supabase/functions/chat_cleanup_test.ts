import { runChatCleanup, type ExpiredMessageRef } from './_shared/chatCleanup.ts';

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

Deno.test('runChatCleanup returns zeros when no messages are expired', async () => {
  let deleteCalled = false;
  const result = await runChatCleanup({
    listExpiredMessages: async () => [],
    deleteAttachmentsForMessages: async () => {
      deleteCalled = true;
      return 0;
    },
    deleteMessagesByIds: async () => {
      deleteCalled = true;
      return 0;
    },
  });

  assertEquals(result.expiredFound, 0, 'expiredFound');
  assertEquals(result.attachmentsDeleted, 0, 'attachmentsDeleted');
  assertEquals(result.messagesDeleted, 0, 'messagesDeleted');
  assertEquals(deleteCalled, false, 'should not invoke deletion when empty');
});

Deno.test('runChatCleanup deletes Storage attachments before deleting DB rows', async () => {
  const order: string[] = [];
  const sample: ExpiredMessageRef[] = [
    { id: 'm1', couple_id: 'c1', kind: 'text' },
    { id: 'm2', couple_id: 'c1', kind: 'image' },
  ];

  const result = await runChatCleanup(
    {
      listExpiredMessages: async (nowIso) => {
        order.push(`list:${nowIso}`);
        return sample;
      },
      deleteAttachmentsForMessages: async (msgs) => {
        order.push(`storage:${msgs.length}`);
        return 1;
      },
      deleteMessagesByIds: async (ids) => {
        order.push(`db:${ids.join(',')}`);
        return ids.length;
      },
    },
    '2026-12-27T12:00:00.000Z'
  );

  assertEquals(order[0], 'list:2026-12-27T12:00:00.000Z', 'list runs first');
  assertEquals(order[1], 'storage:2', 'storage cleanup runs second');
  assertEquals(order[2], 'db:m1,m2', 'db delete runs last');
  assertEquals(result.expiredFound, 2, 'expiredFound');
  assertEquals(result.attachmentsDeleted, 1, 'attachmentsDeleted');
  assertEquals(result.messagesDeleted, 2, 'messagesDeleted');
});
