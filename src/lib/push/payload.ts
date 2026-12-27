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

/**
 * Builds a privacy-preserving Web Push lock-screen payload.
 * Never includes partner names, message text, letter text, or Repair entry content,
 * even when showDetails is enabled.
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

export function assertNoPrivateContentInPayload(
  payload: PushLockScreenPayload,
  forbiddenValues: ReadonlyArray<string>
): void {
  if (payload.title !== DEFAULT_PUSH_TITLE) {
    throw new Error(`Unexpected push title: ${payload.title}`);
  }
  const lowerBody = payload.body.toLowerCase();
  for (const raw of forbiddenValues) {
    const needle = raw.trim().toLowerCase();
    if (needle.length >= 2 && lowerBody.includes(needle)) {
      throw new Error('Push payload leaked forbidden private text.');
    }
  }
}
