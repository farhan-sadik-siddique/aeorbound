import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NEEDS_CONNECTION_MESSAGE,
  OFFLINE_SAVED_STATUS,
  assertCiphertextOnlyValue,
  canRunOffline,
  clearOfflineDb,
  computeBackoffMs,
  enqueueOutboxOp,
  getAllOutboxEntries,
  getOnlineOnlyGuardMessage,
  getPendingOutboxCount,
  putCacheEntry,
  putOutboxEntry,
  readWithSwrCache,
  recoverInflightOps,
  replayOutbox,
} from './index';

describe('offline IndexedDB foundation (Task 2.6.1)', () => {
  beforeEach(async () => {
    await clearOfflineDb();
  });

  it('classifies offline-capable and online-only actions accurately', () => {
    expect(canRunOffline('pulse_upsert')).toBe(true);
    expect(canRunOffline('bucket_crdt_op')).toBe(true);
    expect(canRunOffline('reflection_draft_upsert')).toBe(true);
    expect(getOnlineOnlyGuardMessage('pairing', false)).toBe(NEEDS_CONNECTION_MESSAGE);
    expect(getOnlineOnlyGuardMessage('lock_letter', false)).toBe(NEEDS_CONNECTION_MESSAGE);
    expect(getOnlineOnlyGuardMessage('repair', false)).toBe(NEEDS_CONNECTION_MESSAGE);
    expect(getOnlineOnlyGuardMessage('pairing', true)).toBeNull();
    expect(OFFLINE_SAVED_STATUS).toBe('Saved on this device, will sync');
  });

  it('enqueues idempotently by client_op_id and replays in strict FIFO order', async () => {
    const first = await enqueueOutboxOp({
      clientOpId: 'op-1',
      opType: 'pulse_upsert',
      payload: { mood: 7 },
      nowMs: 1_000,
    });
    const dup = await enqueueOutboxOp({
      clientOpId: 'op-1',
      opType: 'pulse_upsert',
      payload: { mood: 9 },
      nowMs: 2_000,
    });
    expect(dup.payload).toEqual(first.payload);

    await enqueueOutboxOp({
      clientOpId: 'op-2',
      opType: 'goodnight_note_upsert',
      payload: { note: 'Sleep well' },
      nowMs: 1_500,
    });

    const seen: string[] = [];
    const summary = await replayOutbox(
      async (op) => {
        seen.push(op.client_op_id);
      },
      { nowMs: 2_000 }
    );

    expect(seen).toEqual(['op-1', 'op-2']);
    expect(summary.synced).toBe(2);
    expect(await getPendingOutboxCount()).toBe(0);

    // Replaying again does not re-send synced ops.
    const secondRun = await replayOutbox(async (op) => {
      seen.push(op.client_op_id);
    }, { nowMs: 3_000 });
    expect(secondRun.attempted).toBe(0);
    expect(seen).toEqual(['op-1', 'op-2']);
  });

  it('schedules exponential backoff on transient network failures and stops at maxAttempts', async () => {
    await enqueueOutboxOp({
      clientOpId: 'op-net',
      opType: 'timeline_entry_upsert',
      payload: { title: 'Rainy walk' },
      nowMs: 1_000,
    });

    const fail = async () => {
      throw new Error('Network offline');
    };

    const r1 = await replayOutbox(fail, { nowMs: 1_000, maxAttempts: 3 });
    expect(r1.retried).toBe(1);
    const after1 = (await getAllOutboxEntries())[0];
    expect(after1.status).toBe('pending');
    expect(after1.next_retry_at).toBe(1_000 + computeBackoffMs(0));

    // Before backoff window passes, op is skipped.
    const skipped = await replayOutbox(fail, { nowMs: 1_500, maxAttempts: 3 });
    expect(skipped.skipped).toBe(1);

    await replayOutbox(fail, { nowMs: after1.next_retry_at, maxAttempts: 3 });
    const after2 = (await getAllOutboxEntries())[0];
    const r3 = await replayOutbox(fail, { nowMs: after2.next_retry_at, maxAttempts: 3 });
    expect(r3.failed).toBe(1);
    expect((await getAllOutboxEntries())[0].status).toBe('failed');
  });

  it('recovers ops left in inflight status after a crash mid-replay', async () => {
    await putOutboxEntry({
      client_op_id: 'op-crash',
      op_type: 'card_draw',
      payload: { card_id: 'c1' },
      created_at: 100,
      attempts: 1,
      status: 'inflight',
      next_retry_at: 100,
      last_error: null,
      conflict_reason: null,
    });

    expect(await recoverInflightOps()).toBe(1);
    const res = await replayOutbox(async () => undefined, { nowMs: 200 });
    expect(res.synced).toBe(1);
  });

  it('moves post-reveal RLS errors on reflection drafts into conflict state without dropping drafts', async () => {
    await enqueueOutboxOp({
      clientOpId: 'op-ref-conflict',
      opType: 'reflection_draft_upsert',
      payload: { went_well: 'My offline draft text' },
      nowMs: 100,
    });

    const summary = await replayOutbox(
      async () => {
        const err = new Error('new row violates row-level security policy') as Error & { code: string };
        err.code = '42501';
        throw err;
      },
      { nowMs: 200 }
    );

    expect(summary.conflicted).toBe(1);
    const stored = (await getAllOutboxEntries())[0];
    expect(stored.status).toBe('conflict');
    expect(stored.payload.went_well).toBe('My offline draft text');
    expect(stored.conflict_reason).toContain('partner already submitted');
    expect(await getPendingOutboxCount()).toBe(1);
  });

  it('serves cached rows immediately in SWR mode and falls back when offline', async () => {
    await putCacheEntry('k1', 'timeline_entries', [{ id: 't1', title: 'Cached' }], 100);
    const onRevalidated = vi.fn();

    const hit = await readWithSwrCache(
      'k1',
      'timeline_entries',
      async () => [{ id: 't1', title: 'Fresh' }],
      { onRevalidated, nowMs: 200 }
    );

    expect(hit.source).toBe('cache');
    expect(hit.stale).toBe(true);
    expect(hit.data).toEqual([{ id: 't1', title: 'Cached' }]);

    await new Promise((r) => setTimeout(r, 20));
    expect(onRevalidated).toHaveBeenCalledWith([{ id: 't1', title: 'Fresh' }]);

    const offline = await readWithSwrCache('k-miss', 'timeline_entries', async () => {
      throw new Error('offline');
    });
    expect(offline.source).toBe('empty');
    expect(offline.data).toBeNull();
  });

  it('rejects caching decrypted plaintext on encrypted vault_items or sealed_letters rows', async () => {
    expect(() =>
      assertCiphertextOnlyValue('vault_items', {
        id: 'v1',
        encrypted: true,
        title: 'SECRET_PLAINTEXT',
        ciphertext: 'abc',
      })
    ).toThrow(/plaintext/i);

    await expect(
      putCacheEntry('letters:l1', 'sealed_letters', [
        { id: 'l1', encrypted: true, title: null, body: 'LEAKED', ciphertext: 'xyz' },
      ])
    ).rejects.toThrow(/plaintext/i);

    // Ciphertext-only row succeeds cleanly.
    await expect(
      putCacheEntry('letters:l2', 'sealed_letters', [
        { id: 'l2', encrypted: true, title: null, body: null, ciphertext: 'xyz', nonce: 'n1' },
      ])
    ).resolves.toBeUndefined();
  });
});
