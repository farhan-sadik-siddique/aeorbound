import {
  WATCH_DRIFT_THRESHOLD_SEC,
  WATCH_ECHO_SUPPRESSION_MS,
  type WatchEventName,
  type WatchMode,
  type WatchPlaybackState,
  type WatchSyncPayload,
} from './watchTypes';
import { parseYouTubeVideoId } from './youtubeParser';

export interface WatchRoomState {
  mode: WatchMode;
  videoId: string | null;
  localFileName: string | null;
  localFileSize: number | null;
  playbackState: WatchPlaybackState;
  positionSec: number;
  playbackRate: number;
  lastSeqBySender: Record<string, number>;
  lastRemoteApplyMs: number;
}

export const INITIAL_WATCH_STATE: WatchRoomState = {
  mode: 'youtube',
  videoId: null,
  localFileName: null,
  localFileSize: null,
  playbackState: 'idle',
  positionSec: 0,
  playbackRate: 1,
  lastSeqBySender: {},
  lastRemoteApplyMs: 0,
};

export interface WatchApplyCommand {
  loadVideoId?: string;
  seekToSec?: number;
  setPlaybackRate?: number;
  play?: boolean;
  pause?: boolean;
}

export interface WatchApplyResult {
  nextState: WatchRoomState;
  command: WatchApplyCommand | null;
  ignored: boolean;
}

/**
 * Projects target playback position accounting for transit delay when playing.
 */
export function projectTargetPosition(
  payload: Pick<WatchSyncPayload, 'state' | 'positionSec' | 'playbackRate' | 'sentAtMs'>,
  nowMs: number
): number {
  const base = Math.max(0, Number.isFinite(payload.positionSec) ? payload.positionSec : 0);
  if (payload.state !== 'playing') return base;
  const elapsedSec = Math.max(0, (nowMs - payload.sentAtMs) / 1000);
  // Clamp huge clock-skew jumps so a bad client clock cannot skip an entire video.
  const clampedElapsed = Math.min(elapsedSec, 30);
  return Math.max(0, base + clampedElapsed * payload.playbackRate);
}

/**
 * Only auto-seek when drift exceeds the configured threshold (default 1.5s).
 */
export function shouldAutoSeek(
  currentSec: number,
  targetSec: number,
  thresholdSec = WATCH_DRIFT_THRESHOLD_SEC
): boolean {
  if (!Number.isFinite(currentSec) || !Number.isFinite(targetSec)) return true;
  return Math.abs(targetSec - currentSec) > thresholdSec;
}

/**
 * Suppresses outgoing local events briefly after applying a remote update
 * so player callbacks never bounce into echo loops.
 */
export function isEchoSuppressed(
  lastRemoteApplyMs: number,
  nowMs: number,
  windowMs = WATCH_ECHO_SUPPRESSION_MS
): boolean {
  if (!lastRemoteApplyMs || !Number.isFinite(lastRemoteApplyMs)) return false;
  return nowMs - lastRemoteApplyMs < windowMs;
}

export function shouldIgnoreWatchEvent(
  payload: WatchSyncPayload,
  myUserId: string,
  lastSeqBySender: Record<string, number>
): boolean {
  if (payload.senderId === myUserId) return true;
  const lastSeq = lastSeqBySender[payload.senderId];
  if (typeof lastSeq === 'number' && payload.seq <= lastSeq) {
    return true;
  }
  return false;
}

export function applyRemoteWatchEvent(
  state: WatchRoomState,
  event: WatchEventName,
  payload: WatchSyncPayload,
  myUserId: string,
  currentMediaSec: number,
  nowMs: number
): WatchApplyResult {
  if (event === 'watch_state_request') {
    return { nextState: state, command: null, ignored: payload.senderId === myUserId };
  }
  if (shouldIgnoreWatchEvent(payload, myUserId, state.lastSeqBySender)) {
    return { nextState: state, command: null, ignored: true };
  }

  const nextSeqMap = {
    ...state.lastSeqBySender,
    [payload.senderId]: payload.seq,
  };
  const targetSec = projectTargetPosition(payload, nowMs);
  const command: WatchApplyCommand = {};

  let nextVideoId = state.videoId;
  let nextMode = state.mode;
  let nextPlaybackState = state.playbackState;
  let nextRate = state.playbackRate;

  if (event === 'watch_load' || event === 'watch_state_snapshot') {
    nextMode = payload.mode;
    if (payload.mode === 'youtube' && payload.videoId) {
      const safeId = parseYouTubeVideoId(payload.videoId);
      if (safeId) {
        nextVideoId = safeId;
        if (safeId !== state.videoId) {
          command.loadVideoId = safeId;
        }
      }
    }
    if (payload.playbackRate !== state.playbackRate) {
      nextRate = payload.playbackRate;
      command.setPlaybackRate = payload.playbackRate;
    }
    if (event === 'watch_state_snapshot' || payload.state !== 'idle') {
      if (shouldAutoSeek(currentMediaSec, targetSec)) {
        command.seekToSec = targetSec;
      }
      if (payload.state === 'playing') {
        nextPlaybackState = 'playing';
        command.play = true;
      } else if (payload.state === 'paused') {
        nextPlaybackState = 'paused';
        command.pause = true;
      }
    }
  } else if (event === 'watch_play') {
    nextPlaybackState = 'playing';
    if (shouldAutoSeek(currentMediaSec, targetSec)) {
      command.seekToSec = targetSec;
    }
    command.play = true;
  } else if (event === 'watch_pause') {
    nextPlaybackState = 'paused';
    if (shouldAutoSeek(currentMediaSec, targetSec)) {
      command.seekToSec = targetSec;
    }
    command.pause = true;
  } else if (event === 'watch_seek') {
    if (shouldAutoSeek(currentMediaSec, targetSec, 0.25)) {
      command.seekToSec = targetSec;
    }
  } else if (event === 'watch_rate') {
    nextRate = payload.playbackRate;
    command.setPlaybackRate = payload.playbackRate;
  }

  return {
    nextState: {
      ...state,
      mode: nextMode,
      videoId: nextVideoId,
      playbackState: nextPlaybackState,
      positionSec: targetSec,
      playbackRate: nextRate,
      lastSeqBySender: nextSeqMap,
      lastRemoteApplyMs: nowMs,
    },
    command,
    ignored: false,
  };
}

export function formatWatchTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
