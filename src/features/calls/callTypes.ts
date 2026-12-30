export type CallKind = 'voice' | 'video';

export type CallDbStatus = 'ringing' | 'answered' | 'missed' | 'declined' | 'failed';

export type CallPhase =
  | 'idle'
  | 'outgoing'
  | 'incoming'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ended';

export type CallEndReason =
  | 'hangup'
  | 'declined'
  | 'missed'
  | 'failed'
  | 'canceled'
  | 'stale';

export type CallErrorCode =
  | 'permission_denied'
  | 'partner_offline'
  | 'ice_disconnected'
  | 'screen_share_unavailable'
  | 'negotiation_failed'
  | 'call_failed';

export type CameraFacingMode = 'user' | 'environment';

export interface CallMediaState {
  muted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
}

export const DEFAULT_MEDIA_STATE: CallMediaState = {
  muted: false,
  cameraOff: false,
  screenSharing: false,
};

export const CALL_RING_TIMEOUT_MS = 45_000;
export const CALL_STALE_INVITE_MS = 60_000;
export const CALL_ENDED_AUTO_DISMISS_MS = 3_000;
export const CALL_LOG_PURGE_INTERVAL_MS = 15_000;

export interface ActiveCallRecord {
  id: string;
  couple_id: string;
  caller_id: string;
  kind: CallKind;
  status: CallDbStatus;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  expires_at: string;
}

export type CallSignalEvent =
  | 'call_invite'
  | 'call_accept'
  | 'call_decline'
  | 'call_offer'
  | 'call_answer'
  | 'call_ice'
  | 'call_hangup'
  | 'call_media_state';

export interface BaseCallSignalPayload {
  callId: string;
  coupleId: string;
  fromUserId: string;
  sentAt: number;
}

export interface CallInvitePayload extends BaseCallSignalPayload {
  kind: CallKind;
  expiresAtMs: number;
}

export interface CallSdpPayload extends BaseCallSignalPayload {
  sdp: RTCSessionDescriptionInit;
}

export interface CallIcePayload extends BaseCallSignalPayload {
  candidate: RTCIceCandidateInit;
}

export interface CallHangupPayload extends BaseCallSignalPayload {
  reason: CallEndReason;
}

export interface CallMediaStatePayload extends BaseCallSignalPayload {
  mediaState: CallMediaState;
}

export type CallSignalPayloadMap = {
  call_invite: CallInvitePayload;
  call_accept: BaseCallSignalPayload;
  call_decline: BaseCallSignalPayload;
  call_offer: CallSdpPayload;
  call_answer: CallSdpPayload;
  call_ice: CallIcePayload;
  call_hangup: CallHangupPayload;
  call_media_state: CallMediaStatePayload;
};

export interface TurnIceResponse {
  iceServers: RTCIceServer[];
  provider: 'metered' | 'cloudflare' | 'static' | 'stun' | 'stun_turn' | 'stun_fallback';
  relayAvailable: boolean;
  ttlSeconds: number;
  warning: string | null;
}

export function isValidCallKind(value: unknown): value is CallKind {
  return value === 'voice' || value === 'video';
}

export function canScreenShare(
  mediaDevices: { getDisplayMedia?: unknown } | undefined =
    typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
): boolean {
  return Boolean(mediaDevices && typeof mediaDevices.getDisplayMedia === 'function');
}

export function classifyMediaError(err: unknown): CallErrorCode {
  if (!err || typeof err !== 'object') return 'call_failed';
  const name = (err as { name?: unknown }).name;
  const message = typeof (err as { message?: unknown }).message === 'string'
    ? (err as { message: string }).message.toLowerCase()
    : '';
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    message.includes('permission denied')
  ) {
    return 'permission_denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'call_failed';
  }
  return 'call_failed';
}

export function isCallLogExpired(expiresAtIso: string, nowMs = Date.now()): boolean {
  const ms = Date.parse(expiresAtIso);
  return !Number.isFinite(ms) || ms <= nowMs;
}

export function filterUnexpiredCalls<T extends { expires_at: string }>(
  calls: ReadonlyArray<T>,
  nowMs = Date.now()
): T[] {
  return calls.filter((c) => !isCallLogExpired(c.expires_at, nowMs));
}

export function isSignalForCoupleAndPartner(
  payload: BaseCallSignalPayload | null | undefined,
  coupleId: string,
  myUserId: string
): payload is BaseCallSignalPayload {
  if (!payload || typeof payload !== 'object') return false;
  if (!payload.callId || typeof payload.callId !== 'string') return false;
  if (payload.coupleId !== coupleId) return false;
  if (!payload.fromUserId || payload.fromUserId === myUserId) return false;
  if (typeof payload.sentAt !== 'number' || !Number.isFinite(payload.sentAt)) return false;
  return true;
}

export function isInviteStale(
  invite: CallInvitePayload,
  nowMs = Date.now(),
  maxAgeMs = CALL_STALE_INVITE_MS
): boolean {
  if (!Number.isFinite(invite.sentAt)) return true;
  if (nowMs - invite.sentAt > maxAgeMs) return true;
  if (invite.sentAt - nowMs > maxAgeMs) return true;
  if (Number.isFinite(invite.expiresAtMs) && invite.expiresAtMs <= nowMs) return true;
  return false;
}

export function formatCallDuration(
  answeredAtIso: string | null,
  endedAtIso: string | null
): string | null {
  if (!answeredAtIso || !endedAtIso) return null;
  const start = Date.parse(answeredAtIso);
  const end = Date.parse(endedAtIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const totalSec = Math.round((end - start) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function isTerminalCallStatus(status: CallDbStatus): boolean {
  return status === 'missed' || status === 'declined' || status === 'failed';
}

export function computeElapsedCallSeconds(connectedAtMs: number | null, nowMs = Date.now()): number {
  if (connectedAtMs === null || !Number.isFinite(connectedAtMs)) return 0;
  return Math.max(0, Math.floor((nowMs - connectedAtMs) / 1000));
}

export function formatElapsedTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
