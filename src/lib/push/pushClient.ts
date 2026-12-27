import { supabase } from '../supabase';
import { isAllowedPushEndpoint } from './payload';

export interface NotificationPrefs {
  signal_enabled: boolean;
  letter_unlock_enabled: boolean;
  daily_answer_enabled: boolean;
  repair_revisit_enabled: boolean;
  message_enabled: boolean;
  call_enabled: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
  show_details: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  signal_enabled: true,
  letter_unlock_enabled: true,
  daily_answer_enabled: false,
  repair_revisit_enabled: false,
  message_enabled: true,
  call_enabled: true,
  quiet_start: null,
  quiet_end: null,
  show_details: false,
};

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export async function getCurrentBrowserSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeCurrentDevice(
  vapidPublicKey: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!isPushSupported()) {
    return { ok: false, error: 'Web Push is not supported in this browser.' };
  }
  if (!vapidPublicKey.trim()) {
    return { ok: false, error: 'Push notifications are not configured yet.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, error: 'Notification permission was not granted.' };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey.trim()),
    });
  }

  const json = sub.toJSON();
  const endpoint = json.endpoint ?? '';
  const p256dh = json.keys?.p256dh ?? '';
  const auth = json.keys?.auth ?? '';
  if (!isAllowedPushEndpoint(endpoint) || !p256dh || !auth) {
    return { ok: false, error: 'Browser returned an incomplete push subscription.' };
  }

  const { error } = await supabase.functions.invoke('push-subscribe', {
    method: 'POST',
    body: { endpoint, p256dh, auth },
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, error: null };
}

/**
 * Unsubscribes the current browser PushSubscription and removes the matching
 * push_subscriptions row before sign-out. Idempotent and never throws on
 * unsupported browsers or offline devices.
 */
export async function unsubscribeCurrentDevice(): Promise<void> {
  try {
    const sub = await getCurrentBrowserSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    try {
      await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    } catch {
      // Ignore network/RLS errors during best-effort sign-out cleanup.
    }
    try {
      await sub.unsubscribe();
    } catch {
      // Ignore unsubscribe errors on restricted browsers.
    }
  } catch {
    // Never block sign-out.
  }
}

export async function fetchNotificationPreferences(userId: string): Promise<NotificationPrefs> {
  const { data, error } = await supabase
    .from('notification_preferences')
    .select(
      'signal_enabled, letter_unlock_enabled, daily_answer_enabled, repair_revisit_enabled, message_enabled, call_enabled, quiet_start, quiet_end, show_details'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  return {
    signal_enabled: Boolean(data.signal_enabled),
    letter_unlock_enabled: Boolean(data.letter_unlock_enabled),
    daily_answer_enabled: Boolean(data.daily_answer_enabled),
    repair_revisit_enabled: Boolean(data.repair_revisit_enabled),
    message_enabled: data.message_enabled ?? true,
    call_enabled: data.call_enabled ?? true,
    quiet_start: data.quiet_start ? data.quiet_start.slice(0, 5) : null,
    quiet_end: data.quiet_end ? data.quiet_end.slice(0, 5) : null,
    show_details: Boolean(data.show_details),
  };
}

export async function saveNotificationPreferences(
  userId: string,
  prefs: NotificationPrefs
): Promise<{ error: string | null }> {
  const { error } = await supabase.from('notification_preferences').upsert(
    {
      user_id: userId,
      signal_enabled: prefs.signal_enabled,
      letter_unlock_enabled: prefs.letter_unlock_enabled,
      daily_answer_enabled: prefs.daily_answer_enabled,
      repair_revisit_enabled: prefs.repair_revisit_enabled,
      message_enabled: prefs.message_enabled,
      call_enabled: prefs.call_enabled,
      quiet_start: prefs.quiet_start || null,
      quiet_end: prefs.quiet_end || null,
      show_details: prefs.show_details,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  return { error: error?.message ?? null };
}

/**
 * Triggers the JWT-verified chat-push Edge Function with strictly { message_id }.
 * Zero plaintext, filenames, or recipient IDs ever leave the client.
 * Never throws so a push hiccup cannot block message sending.
 */
export async function triggerChatMessagePush(messageId: string): Promise<void> {
  try {
    await supabase.functions.invoke('chat-push', {
      method: 'POST',
      body: { message_id: messageId },
    });
  } catch {
    // Best-effort notification trigger.
  }
}

/**
 * Triggers the JWT-verified call-push Edge Function with strictly { call_id }.
 * Server enforces caller ownership, ringing/unexpired state, and deduplication.
 * Never throws so a push hiccup cannot block WebRTC call setup.
 */
export async function triggerIncomingCallPush(callId: string): Promise<void> {
  try {
    await supabase.functions.invoke('call-push', {
      method: 'POST',
      body: { call_id: callId },
    });
  } catch {
    // Best-effort notification trigger.
  }
}
