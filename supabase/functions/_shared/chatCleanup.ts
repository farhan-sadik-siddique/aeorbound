export interface ExpiredMessageRef {
  id: string;
  couple_id: string;
  kind: string;
}

export interface ChatCleanupResult {
  expiredFound: number;
  attachmentsDeleted: number;
  messagesDeleted: number;
}

export interface ChatCleanupDeps {
  listExpiredMessages: (nowIso: string) => Promise<ExpiredMessageRef[]>;
  /**
   * Stage 3 hook: delete encrypted binary attachments from private Storage
   * strictly BEFORE deleting the corresponding database rows.
   */
  deleteAttachmentsForMessages: (messages: ReadonlyArray<ExpiredMessageRef>) => Promise<number>;
  deleteMessagesByIds: (ids: ReadonlyArray<string>) => Promise<number>;
}

/**
 * Layer 2 disappearing-message erasure orchestration.
 * Runs Storage deletion before DB row deletion so Stage 3 binary objects
 * never become orphaned when message rows disappear.
 */
export async function runChatCleanup(
  deps: ChatCleanupDeps,
  nowIso: string = new Date().toISOString()
): Promise<ChatCleanupResult> {
  const expired = await deps.listExpiredMessages(nowIso);
  if (expired.length === 0) {
    return { expiredFound: 0, attachmentsDeleted: 0, messagesDeleted: 0 };
  }

  const attachmentsDeleted = await deps.deleteAttachmentsForMessages(expired);
  const ids = expired.map((m) => m.id);
  const messagesDeleted = await deps.deleteMessagesByIds(ids);

  return {
    expiredFound: expired.length,
    attachmentsDeleted,
    messagesDeleted,
  };
}
