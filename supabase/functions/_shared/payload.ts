export type PushNotificationKind =
  | 'signal'
  | 'letter_unlock'
  | 'daily_answer'
  | 'repair_revisit'
  | 'message'
  | 'call';

export interface PushLockScreenPayload {
  title: 'Aeorbound';
  body: string;
  tag: PushNotificationKind;
}

export const DEFAULT_PUSH_TITLE = 'Aeorbound' as const;
export const DEFAULT_PRIVATE_PUSH_BODY = 'You have something new';

const GENERIC_DETAIL_BODY: Record<PushNotificationKind, string> = {
  signal: 'You received a signal.',
  letter_unlock: 'A letter is ready to open.',
  daily_answer: 'Your partner answered the question.',
  repair_revisit: 'A revisit day is here.',
  message: 'New message',
  call: 'Incoming call',
};

const PREF_COLUMN_BY_KIND: Record<PushNotificationKind, string> = {
  signal: 'signal_enabled',
  letter_unlock: 'letter_unlock_enabled',
  daily_answer: 'daily_answer_enabled',
  repair_revisit: 'repair_revisit_enabled',
  message: 'message_enabled',
  call: 'call_enabled',
};

export function isValidPushKind(value: unknown): value is PushNotificationKind {
  return (
    value === 'signal' ||
    value === 'letter_unlock' ||
    value === 'daily_answer' ||
    value === 'repair_revisit' ||
    value === 'message' ||
    value === 'call'
  );
}

export function isPushPrefEnabled(
  kind: PushNotificationKind,
  prefs: Record<string, unknown> | null
): boolean {
  if (!prefs) {
    return (
      kind === 'signal' ||
      kind === 'letter_unlock' ||
      kind === 'message' ||
      kind === 'call'
    );
  }
  const value = prefs[PREF_COLUMN_BY_KIND[kind]];
  if (value === undefined && (kind === 'message' || kind === 'call')) {
    return true;
  }
  return Boolean(value);
}

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function shouldPrunePushStatus(httpStatus: number): boolean {
  return httpStatus === 404 || httpStatus === 410;
}

/**
 * Constant-time string comparison using SHA-256 digests so neither content
 * nor length leaks through comparison timing.
 */
export async function constantTimeEquals(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    globalThis.crypto.subtle.digest('SHA-256', encoder.encode(a)),
    globalThis.crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

/**
 * Builds a strictly private lock-screen payload.
 * Never embeds partner names, message text, filenames, letter titles/bodies, or Repair text.
 */
export function buildPushPayload(
  kind: PushNotificationKind,
  showDetails: boolean
): PushLockScreenPayload {
  return {
    title: DEFAULT_PUSH_TITLE,
    body: showDetails ? GENERIC_DETAIL_BODY[kind] : DEFAULT_PRIVATE_PUSH_BODY,
    tag: kind,
  };
}

export interface DispatchSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface DispatchOutcome {
  subscriptionId: string;
  status: 'sent' | 'failed' | 'pruned';
  httpStatus: number | null;
}

export type PushSenderFn = (
  sub: DispatchSubscription,
  payloadJson: string
) => Promise<{ statusCode: number }>;

export async function dispatchToSubscriptions(
  subscriptions: ReadonlyArray<DispatchSubscription>,
  kind: PushNotificationKind,
  showDetails: boolean,
  sender: PushSenderFn
): Promise<DispatchOutcome[]> {
  const payloadJson = JSON.stringify(buildPushPayload(kind, showDetails));
  const outcomes: DispatchOutcome[] = [];

  for (const sub of subscriptions) {
    try {
      const res = await sender(sub, payloadJson);
      if (shouldPrunePushStatus(res.statusCode)) {
        outcomes.push({
          subscriptionId: sub.id,
          status: 'pruned',
          httpStatus: res.statusCode,
        });
      } else if (res.statusCode >= 200 && res.statusCode < 300) {
        outcomes.push({
          subscriptionId: sub.id,
          status: 'sent',
          httpStatus: res.statusCode,
        });
      } else {
        outcomes.push({
          subscriptionId: sub.id,
          status: 'failed',
          httpStatus: res.statusCode,
        });
      }
    } catch (err) {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'statusCode' in err &&
        typeof (err as { statusCode: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : null;
      if (status !== null && shouldPrunePushStatus(status)) {
        outcomes.push({
          subscriptionId: sub.id,
          status: 'pruned',
          httpStatus: status,
        });
      } else {
        outcomes.push({
          subscriptionId: sub.id,
          status: 'failed',
          httpStatus: status,
        });
      }
    }
  }

  return outcomes;
}
