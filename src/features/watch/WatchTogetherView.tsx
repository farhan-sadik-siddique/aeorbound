import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Pause,
  Phone,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Tv,
  Upload,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useWatchChannel } from './useWatchChannel';
import {
  INITIAL_WATCH_STATE,
  applyRemoteWatchEvent,
  formatWatchTime,
  isEchoSuppressed,
  type WatchRoomState,
} from './watchSync';
import {
  WATCH_PLAYBACK_RATES,
  type WatchEventName,
  type WatchMode,
  type WatchPlaybackState,
  type WatchSyncPayload,
} from './watchTypes';
import {
  YOUTUBE_EMBED_ORIGIN,
  buildYouTubeEmbedUrl,
  parseYouTubeVideoId,
} from './youtubeParser';

export interface WatchTogetherViewProps {
  coupleId: string;
  myUserId: string;
  partnerName: string;
  onBack: () => void;
  onStartCall?: (kind: 'voice' | 'video') => void;
  previewMode?: boolean;
}

function postYouTubeCommand(
  iframe: HTMLIFrameElement | null,
  func: 'playVideo' | 'pauseVideo' | 'seekTo' | 'setPlaybackRate',
  args: ReadonlyArray<unknown> = []
): void {
  const win = iframe?.contentWindow;
  if (!win) return;
  win.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    YOUTUBE_EMBED_ORIGIN
  );
}

/**
 * Synced Watch Together room supporting privacy-enhanced YouTube embeds
 * (postMessage only, zero third-party scripts) and matched local video files
 * (object URL only, zero uploads). Designed to sit comfortably above the
 * floating v3.3 CoPlayDock voice/video bar.
 */
export function WatchTogetherView({
  coupleId,
  myUserId,
  partnerName,
  onBack,
  onStartCall,
  previewMode = false,
}: WatchTogetherViewProps) {
  const { t } = useI18n();
  const [room, setRoom] = useState<WatchRoomState>(() =>
    previewMode
      ? { ...INITIAL_WATCH_STATE, playbackState: 'paused', positionSec: 74 }
      : INITIAL_WATCH_STATE
  );
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [pendingSyncTarget, setPendingSyncTarget] = useState<{
    positionSec: number;
    playbackRate: number;
    state: WatchPlaybackState;
  } | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(previewMode ? 74 : 0);
  const [ytReady, setYtReady] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const roomRef = useRef(room);
  const seqRef = useRef(0);
  const currentTimeRef = useRef(currentTimeSec);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    currentTimeRef.current = currentTimeSec;
  }, [currentTimeSec]);

  // Revoke any local object URL deterministically on unmount.
  useEffect(() => {
    return () => {
      if (objectUrlRef.current && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Advance simulated preview clock when playing in Demo mode.
  useEffect(() => {
    if (!previewMode || room.playbackState !== 'playing') return;
    const timer = window.setInterval(() => {
      setCurrentTimeSec((prev) => prev + room.playbackRate);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [previewMode, room.playbackRate, room.playbackState]);

  const applyCommandToPlayer = useCallback(
    (command: {
      loadVideoId?: string;
      seekToSec?: number;
      setPlaybackRate?: number;
      play?: boolean;
      pause?: boolean;
    }, mode: WatchMode) => {
      if (previewMode) {
        if (typeof command.seekToSec === 'number') {
          setCurrentTimeSec(command.seekToSec);
        }
        return;
      }
      if (mode === 'youtube') {
        if (typeof command.setPlaybackRate === 'number') {
          postYouTubeCommand(iframeRef.current, 'setPlaybackRate', [command.setPlaybackRate]);
        }
        if (typeof command.seekToSec === 'number') {
          postYouTubeCommand(iframeRef.current, 'seekTo', [command.seekToSec, true]);
          setCurrentTimeSec(command.seekToSec);
        }
        if (command.play) {
          postYouTubeCommand(iframeRef.current, 'playVideo');
          if (!ytReady) {
            setPendingSyncTarget({
              positionSec: command.seekToSec ?? currentTimeRef.current,
              playbackRate: command.setPlaybackRate ?? roomRef.current.playbackRate,
              state: 'playing',
            });
            setAutoplayBlocked(true);
          }
        }
        if (command.pause) {
          postYouTubeCommand(iframeRef.current, 'pauseVideo');
        }
        return;
      }

      const el = videoRef.current;
      if (!el) return;
      if (typeof command.setPlaybackRate === 'number') {
        el.playbackRate = command.setPlaybackRate;
      }
      if (typeof command.seekToSec === 'number') {
        el.currentTime = command.seekToSec;
        setCurrentTimeSec(command.seekToSec);
      }
      if (command.play) {
        const res = el.play();
        if (res && typeof res.catch === 'function') {
          res
            .then(() => {
              setAutoplayBlocked(false);
              setPendingSyncTarget(null);
            })
            .catch(() => {
              setPendingSyncTarget({
                positionSec: command.seekToSec ?? el.currentTime,
                playbackRate: command.setPlaybackRate ?? el.playbackRate,
                state: 'playing',
              });
              setAutoplayBlocked(true);
            });
        }
      }
      if (command.pause) {
        el.pause();
        setAutoplayBlocked(false);
      }
    },
    [previewMode, ytReady]
  );

  const sendWatchRef = useRef<(event: WatchEventName, payload: WatchSyncPayload) => void>(() => {});

  const makePayload = useCallback(
    (overrides?: Partial<WatchSyncPayload>): WatchSyncPayload => {
      seqRef.current += 1;
      const cur = roomRef.current;
      return {
        senderId: myUserId,
        seq: seqRef.current,
        state: cur.playbackState,
        positionSec: currentTimeRef.current,
        playbackRate: cur.playbackRate,
        sentAtMs: Date.now(),
        mode: cur.mode,
        videoId: cur.videoId,
        fileName: cur.localFileName,
        fileSize: cur.localFileSize,
        ...overrides,
      };
    },
    [myUserId]
  );

  const handleRemoteEvent = useCallback(
    (event: WatchEventName, payload: WatchSyncPayload) => {
      if (event === 'watch_state_request') {
        if (payload.senderId !== myUserId) {
          sendWatchRef.current('watch_state_snapshot', makePayload());
        }
        return;
      }
      const res = applyRemoteWatchEvent(
        roomRef.current,
        event,
        payload,
        myUserId,
        currentTimeRef.current,
        Date.now()
      );
      if (res.ignored) return;
      setRoom(res.nextState);
      if (res.command) {
        applyCommandToPlayer(res.command, res.nextState.mode);
      }
      setSyncNotice(t('watch.syncedFromPartner', { partner: partnerName }));
    },
    [applyCommandToPlayer, makePayload, myUserId, partnerName, t]
  );

  const { connected, partnerStatus, sendWatchEvent, trackPresence } = useWatchChannel({
    coupleId,
    userId: myUserId,
    enabled: !previewMode,
    onRemoteEvent: handleRemoteEvent,
  });

  useEffect(() => {
    sendWatchRef.current = sendWatchEvent;
  }, [sendWatchEvent]);

  // Publish presence whenever mode or loaded media changes.
  useEffect(() => {
    if (previewMode || !connected) return;
    const ready = room.mode === 'youtube' ? Boolean(room.videoId) : Boolean(localObjectUrl);
    trackPresence({
      mode: room.mode,
      fileName: room.localFileName,
      fileSize: room.localFileSize,
      ready,
    });
  }, [
    connected,
    localObjectUrl,
    previewMode,
    room.localFileName,
    room.localFileSize,
    room.mode,
    room.videoId,
    trackPresence,
  ]);

  // Listen strictly to postMessage events from youtube-nocookie.com.
  useEffect(() => {
    if (previewMode || room.mode !== 'youtube' || !room.videoId) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YOUTUBE_EMBED_ORIGIN) return;
      interface YouTubePostMessage {
        event?: string;
        info?: { currentTime?: number; playerState?: number };
      }
      let parsed: YouTubePostMessage | null = null;
      if (typeof event.data === 'string') {
        try {
          parsed = JSON.parse(event.data) as YouTubePostMessage;
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        parsed = event.data as YouTubePostMessage;
      }
      if (!parsed) return;

      if (parsed.event === 'onReady') {
        setYtReady(true);
        return;
      }

      const info = parsed.info;
      if (info && typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)) {
        setCurrentTimeSec(info.currentTime);
      }

      if (parsed.event === 'onStateChange' && info && typeof info.playerState === 'number') {
        if (isEchoSuppressed(roomRef.current.lastRemoteApplyMs, Date.now())) return;
        const pos =
          typeof info.currentTime === 'number' ? info.currentTime : currentTimeRef.current;
        if (info.playerState === 1) {
          setAutoplayBlocked(false);
          setPendingSyncTarget(null);
          setRoom((prev) => ({ ...prev, playbackState: 'playing', positionSec: pos }));
          sendWatchEvent('watch_play', makePayload({ state: 'playing', positionSec: pos }));
        } else if (info.playerState === 2) {
          setRoom((prev) => ({ ...prev, playbackState: 'paused', positionSec: pos }));
          sendWatchEvent('watch_pause', makePayload({ state: 'paused', positionSec: pos }));
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [makePayload, previewMode, room.mode, room.videoId, sendWatchEvent]);

  function handleLoadYouTube(e: React.FormEvent) {
    e.preventDefault();
    setUrlError(null);
    const id = parseYouTubeVideoId(urlInput);
    if (!id) {
      setUrlError(t('watch.invalidYoutubeUrl'));
      return;
    }
    setYtReady(false);
    setAutoplayBlocked(false);
    setPendingSyncTarget(null);
    setCurrentTimeSec(0);
    setRoom((prev) => ({
      ...prev,
      mode: 'youtube',
      videoId: id,
      playbackState: 'paused',
      positionSec: 0,
    }));
    if (!previewMode) {
      sendWatchEvent(
        'watch_load',
        makePayload({ mode: 'youtube', videoId: id, state: 'paused', positionSec: 0 })
      );
    }
  }

  function handleSwitchMode(nextMode: WatchMode) {
    setUrlError(null);
    setAutoplayBlocked(false);
    setPendingSyncTarget(null);
    setRoom((prev) => ({ ...prev, mode: nextMode, playbackState: 'paused' }));
    if (!previewMode) {
      sendWatchEvent('watch_load', makePayload({ mode: nextMode, state: 'paused' }));
    }
  }

  function handleLocalFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (objectUrlRef.current && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const nextUrl =
      typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : null;
    objectUrlRef.current = nextUrl;
    setLocalObjectUrl(nextUrl);
    setAutoplayBlocked(false);
    setPendingSyncTarget(null);
    setCurrentTimeSec(0);
    setRoom((prev) => ({
      ...prev,
      mode: 'local',
      localFileName: file.name,
      localFileSize: file.size,
      playbackState: 'paused',
      positionSec: 0,
    }));
    if (!previewMode) {
      sendWatchEvent(
        'watch_load',
        makePayload({
          mode: 'local',
          fileName: file.name,
          fileSize: file.size,
          state: 'paused',
          positionSec: 0,
        })
      );
    }
  }

  function handlePlayPause() {
    const nextState: WatchPlaybackState = room.playbackState === 'playing' ? 'paused' : 'playing';
    setRoom((prev) => ({ ...prev, playbackState: nextState, positionSec: currentTimeSec }));
    applyCommandToPlayer(
      nextState === 'playing' ? { play: true } : { pause: true },
      room.mode
    );
    if (!previewMode) {
      sendWatchEvent(
        nextState === 'playing' ? 'watch_play' : 'watch_pause',
        makePayload({ state: nextState, positionSec: currentTimeSec })
      );
    }
  }

  function handleSeekBy(deltaSec: number) {
    const target = Math.max(0, currentTimeSec + deltaSec);
    setCurrentTimeSec(target);
    setRoom((prev) => ({ ...prev, positionSec: target }));
    applyCommandToPlayer({ seekToSec: target }, room.mode);
    if (!previewMode) {
      sendWatchEvent('watch_seek', makePayload({ positionSec: target }));
    }
  }

  function handleRateChange(rate: number) {
    setRoom((prev) => ({ ...prev, playbackRate: rate }));
    applyCommandToPlayer({ setPlaybackRate: rate }, room.mode);
    if (!previewMode) {
      sendWatchEvent('watch_rate', makePayload({ playbackRate: rate, positionSec: currentTimeSec }));
    }
  }

  function handleSyncNow() {
    if (previewMode) {
      setSyncNotice(t('watch.previewSyncedNote'));
      return;
    }
    sendWatchEvent('watch_state_request', makePayload());
    setSyncNotice(t('watch.syncRequested'));
  }

  function handleTapToSyncAndPlay() {
    const target = pendingSyncTarget;
    setAutoplayBlocked(false);
    setPendingSyncTarget(null);
    if (target) {
      applyCommandToPlayer(
        {
          seekToSec: target.positionSec,
          setPlaybackRate: target.playbackRate,
          play: true,
        },
        room.mode
      );
      setRoom((prev) => ({ ...prev, playbackState: 'playing', positionSec: target.positionSec }));
    } else {
      handlePlayPause();
    }
  }

  const embedUrl =
    !previewMode && room.mode === 'youtube' && room.videoId && typeof window !== 'undefined'
      ? buildYouTubeEmbedUrl(room.videoId, window.location.origin)
      : null;

  const fileMismatch =
    room.mode === 'local' &&
    Boolean(room.localFileName) &&
    partnerStatus.present &&
    partnerStatus.mode === 'local' &&
    Boolean(partnerStatus.fileName) &&
    (partnerStatus.fileName !== room.localFileName || partnerStatus.fileSize !== room.localFileSize);

  return (
    <section
      aria-label={t('watch.title')}
      className="space-y-4 pb-36"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-fg flex items-center gap-1.5 cursor-pointer hover:border-accent"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('common.back')}</span>
        </button>

        <div className="flex items-center gap-2">
          {onStartCall && (
            <button
              type="button"
              onClick={() => onStartCall('voice')}
              aria-label={t('watch.coPlayCallAria')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-accent font-medium flex items-center gap-1.5 cursor-pointer hover:border-accent"
            >
              <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('games.coPlayCall')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSyncNow}
            className="min-h-[44px] px-3 py-2 rounded-xl btn-secondary text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('watch.syncNow')}</span>
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <h2 className="font-display text-3xl font-semibold text-fg flex items-center gap-2">
          <Tv className="w-6 h-6 text-accent shrink-0" aria-hidden="true" />
          <span>{t('watch.title')}</span>
        </h2>
        <p className="text-xs text-muted break-words">{t('watch.subtitle')}</p>
      </div>

      {/* Partner presence and sync pill */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-surface border border-line text-fg">
          <span
            className={`w-2 h-2 rounded-full ${
              previewMode || partnerStatus.present ? 'bg-accent' : 'bg-line'
            }`}
            aria-hidden="true"
          />
          <span>
            {previewMode
              ? t('watch.previewPresence', { partner: partnerName })
              : partnerStatus.present
                ? partnerStatus.ready
                  ? t('watch.partnerReady', { partner: partnerName })
                  : t('watch.partnerJoined', { partner: partnerName })
                : t('watch.waitingPartner', { partner: partnerName })}
          </span>
        </span>
        {previewMode && (
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-raised border border-line text-muted">
            {t('calls.previewBadge')}
          </span>
        )}
        {syncNotice && (
          <span role="status" className="text-[11px] text-accent">
            {syncNotice}
          </span>
        )}
      </div>

      {/* Mode toggle */}
      <div
        role="tablist"
        aria-label={t('watch.modeAria')}
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-page border border-line"
      >
        <button
          type="button"
          role="tab"
          aria-selected={room.mode === 'youtube'}
          onClick={() => handleSwitchMode('youtube')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            room.mode === 'youtube' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Tv className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('watch.modeYoutube')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={room.mode === 'local'}
          onClick={() => handleSwitchMode('local')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            room.mode === 'local' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('watch.modeLocal')}</span>
        </button>
      </div>

      {/* Autoplay recovery banner */}
      {autoplayBlocked && (
        <div
          role="alert"
          className="surface-card border border-accent rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
        >
          <p className="text-xs text-fg break-words">{t('watch.autoplayBlocked')}</p>
          <button
            type="button"
            onClick={handleTapToSyncAndPlay}
            className="min-h-[44px] px-4 rounded-xl btn-primary text-xs font-semibold cursor-pointer"
          >
            {t('watch.tapToSyncPlay')}
          </button>
        </div>
      )}

      {/* Source selector */}
      {room.mode === 'youtube' ? (
        <form onSubmit={handleLoadYouTube} className="surface-card rounded-2xl p-4 space-y-2.5">
          <label htmlFor="watch-yt-url" className="block text-xs font-medium text-accent">
            {t('watch.youtubeLabel')}
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="watch-yt-url"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={t('watch.youtubePlaceholder')}
              className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl btn-primary text-xs font-semibold cursor-pointer shrink-0"
            >
              {t('watch.loadVideo')}
            </button>
          </div>
          {urlError && (
            <p role="alert" className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2">
              {urlError}
            </p>
          )}
          <p className="text-[11px] text-muted">{t('watch.youtubePrivacyNote')}</p>
        </form>
      ) : (
        <div className="surface-card rounded-2xl p-4 space-y-2.5">
          <p className="text-xs font-medium text-accent">{t('watch.localLabel')}</p>
          <label className="min-h-[44px] px-4 rounded-xl btn-secondary text-xs font-semibold inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('watch.pickLocalFile')}</span>
            <input
              type="file"
              accept="video/*"
              onChange={handleLocalFilePick}
              className="sr-only"
            />
          </label>
          {room.localFileName && (
            <p className="text-xs text-fg break-all">{room.localFileName}</p>
          )}
          {fileMismatch && (
            <p role="status" className="text-xs text-muted bg-raised border border-line rounded-xl px-3 py-2">
              {t('watch.localFileMismatch', { partner: partnerName })}
            </p>
          )}
          <p className="text-[11px] text-muted">{t('watch.localPrivacyNote')}</p>
        </div>
      )}

      {/* Player stage */}
      <div className="surface-card rounded-2xl overflow-hidden border border-line">
        {previewMode ? (
          <div className="aspect-video bg-raised flex flex-col items-center justify-center p-6 text-center space-y-2">
            <Tv className="w-8 h-8 text-accent" aria-hidden="true" />
            <p className="font-display text-xl text-fg">{t('watch.previewPlayerTitle')}</p>
            <p className="text-xs text-muted tabular-nums">
              {room.playbackState === 'playing' ? t('watch.statePlaying') : t('watch.statePaused')}
              {' · '}
              {formatWatchTime(currentTimeSec)}
              {' · '}
              {room.playbackRate}x
            </p>
          </div>
        ) : room.mode === 'youtube' ? (
          embedUrl ? (
            <div className="aspect-video w-full bg-page">
              <iframe
                ref={iframeRef}
                title={t('watch.youtubeFrameTitle')}
                src={embedUrl}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          ) : (
            <div className="aspect-video bg-raised flex items-center justify-center p-6 text-center text-xs text-muted">
              {t('watch.emptyYoutube')}
            </div>
          )
        ) : localObjectUrl ? (
          <video
            ref={videoRef}
            src={localObjectUrl}
            controls
            playsInline
            onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
            onPlay={(e) => {
              if (isEchoSuppressed(roomRef.current.lastRemoteApplyMs, Date.now())) return;
              const pos = e.currentTarget.currentTime;
              setRoom((prev) => ({ ...prev, playbackState: 'playing', positionSec: pos }));
              sendWatchEvent('watch_play', makePayload({ state: 'playing', positionSec: pos }));
            }}
            onPause={(e) => {
              if (isEchoSuppressed(roomRef.current.lastRemoteApplyMs, Date.now())) return;
              const pos = e.currentTarget.currentTime;
              setRoom((prev) => ({ ...prev, playbackState: 'paused', positionSec: pos }));
              sendWatchEvent('watch_pause', makePayload({ state: 'paused', positionSec: pos }));
            }}
            onSeeked={(e) => {
              if (isEchoSuppressed(roomRef.current.lastRemoteApplyMs, Date.now())) return;
              const pos = e.currentTarget.currentTime;
              setCurrentTimeSec(pos);
              sendWatchEvent('watch_seek', makePayload({ positionSec: pos }));
            }}
            onRateChange={(e) => {
              if (isEchoSuppressed(roomRef.current.lastRemoteApplyMs, Date.now())) return;
              const rate = e.currentTarget.playbackRate;
              setRoom((prev) => ({ ...prev, playbackRate: rate }));
              sendWatchEvent('watch_rate', makePayload({ playbackRate: rate }));
            }}
            className="w-full aspect-video bg-page"
          />
        ) : (
          <div className="aspect-video bg-raised flex items-center justify-center p-6 text-center text-xs text-muted">
            {t('watch.emptyLocal')}
          </div>
        )}
      </div>

      {/* Synced transport controls */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSeekBy(-10)}
              aria-label={t('watch.back10Aria')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line text-fg flex items-center justify-center cursor-pointer hover:border-accent"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handlePlayPause}
              aria-label={room.playbackState === 'playing' ? t('watch.pause') : t('watch.play')}
              className="min-h-[44px] px-4 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {room.playbackState === 'playing' ? (
                <>
                  <Pause className="w-4 h-4" aria-hidden="true" />
                  <span>{t('watch.pause')}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>{t('watch.play')}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleSeekBy(10)}
              aria-label={t('watch.forward10Aria')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line text-fg flex items-center justify-center cursor-pointer hover:border-accent"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <span className="text-xs text-muted tabular-nums">
            {formatWatchTime(currentTimeSec)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('watch.speedAria')}>
          {WATCH_PLAYBACK_RATES.map((rate) => (
            <button
              key={rate}
              type="button"
              aria-pressed={room.playbackRate === rate}
              onClick={() => handleRateChange(rate)}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border cursor-pointer tabular-nums ${
                room.playbackRate === rate
                  ? 'bg-accent text-on-accent border-accent'
                  : 'bg-raised text-fg border-line hover:border-accent'
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export default WatchTogetherView;
