export const DEFAULT_CHAT_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours

export interface ExpiredMessageRef {
  id: string;
  couple_id: string;
  kind: string;
}

export interface AttachmentDeletionResult {
  deletedCount: number;
  failedMessageIds: ReadonlyArray<string>;
}

export interface StorageObjectRef {
  path: string;
  createdAtMs: number;
}

export interface ChatCleanupResult {
  expiredFound: number;
  attachmentsDeleted: number;
  messagesDeleted: number;
  messagesDeferredForRetry: number;
  expiredCallsFound: number;
  callsDeleted: number;
  orphansScanned: number;
  orphansDeleted: number;
  orphansFailed: number;
  ttlMs: number;
}

export interface ChatCleanupDeps {
  getChatTtlMs?: () => Promise<number>;
  listExpiredMessages: (nowIso: string) => Promise<ExpiredMessageRef[]>;
  /**
   * Deletes encrypted binary attachments from private Storage strictly BEFORE
   * deleting the corresponding database rows. Any message whose Storage object
   * fails to remove is returned in failedMessageIds so the DB row stays alive
   * for the next Cron retry.
   */
  deleteAttachmentsForMessages: (
    messages: ReadonlyArray<ExpiredMessageRef>
  ) => Promise<AttachmentDeletionResult>;
  deleteMessagesByIds: (ids: ReadonlyArray<string>) => Promise<number>;
  listExpiredCallIds?: (nowIso: string) => Promise<string[]>;
  deleteCallsByIds?: (ids: ReadonlyArray<string>) => Promise<number>;
  listStorageObjects?: () => Promise<StorageObjectRef[]>;
  findExistingAttachmentPaths?: (paths: ReadonlyArray<string>) => Promise<Set<string>>;
  removeStoragePaths?: (paths: ReadonlyArray<string>) => Promise<{
    deleted: string[];
    failed: string[];
  }>;
}

/**
 * Parses common Postgres interval representations returned by PostgREST
 * (e.g. "03:00:00", "00:02:00", "1 day 03:00:00", "2 minutes", "PT3H") into ms.
 * Falls back safely to DEFAULT_CHAT_TTL_MS if blank or unparseable.
 */
export function parsePostgresIntervalMs(raw: unknown): number {
  if (typeof raw !== 'string') return DEFAULT_CHAT_TTL_MS;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_CHAT_TTL_MS;

  // ISO-8601 duration (e.g. PT3H, PT2M, P1DT2H30M)
  const isoMatch = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(trimmed);
  if (isoMatch && isoMatch.slice(1).some(Boolean)) {
    const days = Number(isoMatch[1] ?? 0);
    const hours = Number(isoMatch[2] ?? 0);
    const mins = Number(isoMatch[3] ?? 0);
    const secs = Number(isoMatch[4] ?? 0);
    const total = ((days * 86400 + hours * 3600 + mins * 60 + secs) * 1000);
    return total > 0 && Number.isFinite(total) ? Math.round(total) : DEFAULT_CHAT_TTL_MS;
  }

  let totalMs = 0;
  let matched = false;

  const dayMatch = /(\d+(?:\.\d+)?)\s+days?/i.exec(trimmed);
  if (dayMatch) {
    totalMs += Number(dayMatch[1]) * 86_400_000;
    matched = true;
  }
  const hourMatch = /(\d+(?:\.\d+)?)\s+hours?|(\d+(?:\.\d+)?)\s+hrs?/i.exec(trimmed);
  if (hourMatch) {
    totalMs += Number(hourMatch[1] ?? hourMatch[2]) * 3_600_000;
    matched = true;
  }
  const minMatch = /(\d+(?:\.\d+)?)\s+minutes?|(\d+(?:\.\d+)?)\s+mins?/i.exec(trimmed);
  if (minMatch) {
    totalMs += Number(minMatch[1] ?? minMatch[2]) * 60_000;
    matched = true;
  }
  const secMatch = /(\d+(?:\.\d+)?)\s+seconds?|(\d+(?:\.\d+)?)\s+secs?/i.exec(trimmed);
  if (secMatch) {
    totalMs += Number(secMatch[1] ?? secMatch[2]) * 1_000;
    matched = true;
  }

  const clockMatch = /(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(trimmed);
  if (clockMatch) {
    totalMs +=
      Number(clockMatch[1]) * 3_600_000 +
      Number(clockMatch[2]) * 60_000 +
      Number(clockMatch[3]) * 1_000;
    matched = true;
  }

  if (!matched || totalMs <= 0 || !Number.isFinite(totalMs)) {
    return DEFAULT_CHAT_TTL_MS;
  }
  return Math.round(totalMs);
}

/**
 * Selects Storage objects that are older than (nowMs - ttlMs) and have no
 * matching row in public.attachments.
 */
export function selectOrphanPaths(
  objects: ReadonlyArray<StorageObjectRef>,
  existingAttachmentPaths: ReadonlySet<string>,
  nowMs: number,
  ttlMs: number
): string[] {
  const cutoffMs = nowMs - ttlMs;
  const orphans: string[] = [];
  for (const obj of objects) {
    if (!Number.isFinite(obj.createdAtMs) || obj.createdAtMs > cutoffMs) continue;
    if (existingAttachmentPaths.has(obj.path)) continue;
    orphans.push(obj.path);
  }
  return orphans;
}

/**
 * Helper to delete expired attachment objects per message via Storage API.
 * If any object belonging to a message fails to remove, that messageId is
 * returned in failedMessageIds so its DB rows are preserved for Cron retry.
 */
export async function deleteAttachmentsByMessage(
  attachments: ReadonlyArray<{ message_id: string; storage_path: string }>,
  removePaths: (paths: ReadonlyArray<string>) => Promise<{ deleted: string[]; failed: string[] }>
): Promise<AttachmentDeletionResult> {
  if (attachments.length === 0) {
    return { deletedCount: 0, failedMessageIds: [] };
  }

  const byMsg = new Map<string, string[]>();
  for (const row of attachments) {
    const list = byMsg.get(row.message_id) ?? [];
    list.push(row.storage_path);
    byMsg.set(row.message_id, list);
  }

  let deletedCount = 0;
  const failedMessageIds: string[] = [];

  for (const [messageId, paths] of byMsg.entries()) {
    try {
      const outcome = await removePaths(paths);
      deletedCount += outcome.deleted.length;
      if (outcome.failed.length > 0) {
        failedMessageIds.push(messageId);
      }
    } catch {
      failedMessageIds.push(messageId);
    }
  }

  return { deletedCount, failedMessageIds };
}

/**
 * Layer 2 disappearing-message and media erasure orchestration.
 * 1. Deletes expired Storage objects FIRST.
 * 2. Keeps any message row whose Storage removal failed so the next 5-min Cron retries.
 * 3. Deletes DB rows only for messages whose Storage objects succeeded (or had none).
 * 4. Scans and deletes orphan Storage objects older than server TTL with no attachments row.
 */
export async function runChatCleanup(
  deps: ChatCleanupDeps,
  nowIso: string = new Date().toISOString()
): Promise<ChatCleanupResult> {
  const nowMs = Date.parse(nowIso);
  const ttlMs = deps.getChatTtlMs ? await deps.getChatTtlMs() : DEFAULT_CHAT_TTL_MS;

  const expired = await deps.listExpiredMessages(nowIso);
  let attachmentsDeleted = 0;
  let messagesDeleted = 0;
  let messagesDeferredForRetry = 0;

  if (expired.length > 0) {
    const attOutcome = await deps.deleteAttachmentsForMessages(expired);
    attachmentsDeleted = attOutcome.deletedCount;

    const failedSet = new Set(attOutcome.failedMessageIds);
    const deletableIds = expired.map((m) => m.id).filter((id) => !failedSet.has(id));
    messagesDeferredForRetry = failedSet.size;

    if (deletableIds.length > 0) {
      messagesDeleted = await deps.deleteMessagesByIds(deletableIds);
    }
  }

  let expiredCallsFound = 0;
  let callsDeleted = 0;
  if (deps.listExpiredCallIds && deps.deleteCallsByIds) {
    const expiredCallIds = await deps.listExpiredCallIds(nowIso);
    expiredCallsFound = expiredCallIds.length;
    if (expiredCallIds.length > 0) {
      callsDeleted = await deps.deleteCallsByIds(expiredCallIds);
    }
  }

  let orphansScanned = 0;
  let orphansDeleted = 0;
  let orphansFailed = 0;

  if (deps.listStorageObjects && deps.findExistingAttachmentPaths && deps.removeStoragePaths) {
    const objects = await deps.listStorageObjects();
    orphansScanned = objects.length;

    const cutoffMs = nowMs - ttlMs;
    const oldObjects = objects.filter(
      (obj) => Number.isFinite(obj.createdAtMs) && obj.createdAtMs <= cutoffMs
    );

    if (oldObjects.length > 0) {
      const existing = await deps.findExistingAttachmentPaths(oldObjects.map((o) => o.path));
      const orphanPaths = selectOrphanPaths(oldObjects, existing, nowMs, ttlMs);
      if (orphanPaths.length > 0) {
        const orphanOutcome = await deps.removeStoragePaths(orphanPaths);
        orphansDeleted = orphanOutcome.deleted.length;
        orphansFailed = orphanOutcome.failed.length;
      }
    }
  }

  return {
    expiredFound: expired.length,
    attachmentsDeleted,
    messagesDeleted,
    messagesDeferredForRetry,
    expiredCallsFound,
    callsDeleted,
    orphansScanned,
    orphansDeleted,
    orphansFailed,
    ttlMs,
  };
}
