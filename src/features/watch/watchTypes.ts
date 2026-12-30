export type WatchMode = 'youtube' | 'local';
export type WatchPlaybackState = 'idle' | 'playing' | 'paused';

export type WatchEventName =
  | 'watch_load'
  | 'watch_play'
  | 'watch_pause'
  | 'watch_seek'
  | 'watch_rate'
  | 'watch_state_request'
  | 'watch_state_snapshot';

export const WATCH_DRIFT_THRESHOLD_SEC = 1.5;
export const WATCH_ECHO_SUPPRESSION_MS = 900;
export const WATCH_PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export interface WatchSyncPayload {
  senderId: string;
  seq: number;
  state: WatchPlaybackState;
  positionSec: number;
  playbackRate: number;
  sentAtMs: number;
  mode: WatchMode;
  videoId?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
}

export interface WatchPartnerStatus {
  present: boolean;
  mode: WatchMode | null;
  fileName: string | null;
  fileSize: number | null;
  ready: boolean;
}

export function isValidPlaybackRate(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0.25 &&
    value <= 4
  );
}

export function isValidWatchPayload(raw: unknown): raw is WatchSyncPayload {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Partial<WatchSyncPayload>;
  if (typeof p.senderId !== 'string' || p.senderId.length === 0) return false;
  if (typeof p.seq !== 'number' || !Number.isFinite(p.seq) || p.seq < 0) return false;
  if (p.state !== 'idle' && p.state !== 'playing' && p.state !== 'paused') return false;
  if (typeof p.positionSec !== 'number' || !Number.isFinite(p.positionSec) || p.positionSec < 0) {
    return false;
  }
  if (!isValidPlaybackRate(p.playbackRate)) return false;
  if (typeof p.sentAtMs !== 'number' || !Number.isFinite(p.sentAtMs)) return false;
  if (p.mode !== 'youtube' && p.mode !== 'local') return false;
  return true;
}
