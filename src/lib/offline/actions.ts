import type { OutboxOpType } from './offlineDb';

export const OFFLINE_SAVED_STATUS = 'Saved on this device, will sync';
export const NEEDS_CONNECTION_MESSAGE = 'needs a connection';

export const OFFLINE_CAPABLE_OPS: ReadonlySet<OutboxOpType> = new Set([
  'pulse_upsert',
  'goodnight_note_upsert',
  'bucket_crdt_op',
  'fund_contribution_upsert',
  'timeline_entry_upsert',
  'card_draw',
  'compass_pick',
  'reflection_draft_upsert',
]);

export type OnlineOnlyAction =
  | 'pairing'
  | 'timezone_change'
  | 'repair'
  | 'accord_vote'
  | 'lock_letter'
  | 'encryption_key_setup'
  | 'encryption_key_change'
  | 'encryption_key_recovery';

export const ONLINE_ONLY_ACTIONS: ReadonlySet<OnlineOnlyAction> = new Set([
  'pairing',
  'timezone_change',
  'repair',
  'accord_vote',
  'lock_letter',
  'encryption_key_setup',
  'encryption_key_change',
  'encryption_key_recovery',
]);

export function canRunOffline(op: OutboxOpType): boolean {
  return OFFLINE_CAPABLE_OPS.has(op);
}

export function getOnlineOnlyGuardMessage(
  action: OnlineOnlyAction,
  isOnline: boolean
): string | null {
  if (ONLINE_ONLY_ACTIONS.has(action) && !isOnline) {
    return NEEDS_CONNECTION_MESSAGE;
  }
  return null;
}

export interface ReplayErrorLike {
  code?: string;
  status?: number;
  message: string;
}

/**
 * Detects post-reveal lock conflicts on weekly_reflections or daily_answers
 * so replay moves the op to 'conflict' and preserves the user's draft instead
 * of retrying forever or discarding edits silently.
 */
export function classifyReplayConflict(
  opType: OutboxOpType,
  err: ReplayErrorLike
): string | null {
  const msg = err.message.toLowerCase();
  const isLockSensitive = opType === 'reflection_draft_upsert';
  const isRlsViolation =
    err.code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied') ||
    msg.includes('locked');

  if (isLockSensitive && isRlsViolation) {
    return 'Your partner already submitted for this period. Your draft is saved here for review.';
  }
  if (msg.includes('conflict') || msg.includes('already revealed')) {
    return 'This item changed while you were offline. Your draft is saved here for review.';
  }
  return null;
}
