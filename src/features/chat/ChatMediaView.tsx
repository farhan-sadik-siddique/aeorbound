import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Clock, Download, FileText, Pause, Play } from 'lucide-react';
import type { ChatAttachmentMeta } from '../../lib/crypto';
import type { ChatAttachmentRow } from '../../types';
import { useI18n } from '../../i18n';
import { loadAndDecryptAttachment } from './chatRepo';
import { MediaUrlRegistry } from './mediaUrlRegistry';
import { formatDuration, formatFileSize } from './mediaUtils';

const LazyChatLightbox = lazy(() =>
  import('./ChatLightbox').then((m) => ({ default: m.ChatLightbox }))
);

interface ChatMediaViewProps {
  kind: string;
  attachmentMeta: ChatAttachmentMeta;
  attachmentRow: ChatAttachmentRow | null | undefined;
  expiresAtMs: number;
  nowMs: number;
}

const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2] as const;
const WAVEFORM_BAR_COUNT = 32;
const WAVEFORM_CACHE_LIMIT = 100;
const DECODER_IDLE_CLOSE_MS = 5000;

const waveformPeakCache = new Map<string, number[]>();
let sharedDecoderCtx: AudioContext | null = null;
let activeDecodeCount = 0;
let decoderCloseTimer: number | null = null;

function rememberPeaks(cacheKey: string, peaks: number[]): void {
  if (waveformPeakCache.has(cacheKey)) {
    waveformPeakCache.delete(cacheKey);
  }
  waveformPeakCache.set(cacheKey, peaks);
  while (waveformPeakCache.size > WAVEFORM_CACHE_LIMIT) {
    const oldestKey = waveformPeakCache.keys().next().value;
    if (oldestKey === undefined) break;
    waveformPeakCache.delete(oldestKey);
  }
}

function getSharedDecoderContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (decoderCloseTimer !== null) {
    window.clearTimeout(decoderCloseTimer);
    decoderCloseTimer = null;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedDecoderCtx || sharedDecoderCtx.state === 'closed') {
      sharedDecoderCtx = new Ctor();
    }
    return sharedDecoderCtx;
  } catch {
    return null;
  }
}

function releaseDecoderContext(): void {
  if (typeof window === 'undefined') return;
  if (activeDecodeCount > 0 || !sharedDecoderCtx) return;
  if (decoderCloseTimer !== null) {
    window.clearTimeout(decoderCloseTimer);
  }
  decoderCloseTimer = window.setTimeout(() => {
    decoderCloseTimer = null;
    if (activeDecodeCount > 0 || !sharedDecoderCtx) return;
    const ctxToClose = sharedDecoderCtx;
    sharedDecoderCtx = null;
    if (ctxToClose.state !== 'closed') {
      void ctxToClose.close().catch(() => {});
    }
  }, DECODER_IDLE_CLOSE_MS);
}

function extractNormalizedPeaks(audioBuffer: AudioBuffer, barCount: number): number[] | null {
  const { numberOfChannels, length } = audioBuffer;
  if (numberOfChannels <= 0 || length <= 0 || barCount <= 0) return null;

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numberOfChannels; ch += 1) {
    channels.push(audioBuffer.getChannelData(ch));
  }

  const samplesPerBar = Math.max(1, Math.floor(length / barCount));
  const rawLevels: number[] = [];
  let maxLevel = 0;

  for (let i = 0; i < barCount; i += 1) {
    const start = i * samplesPerBar;
    const end = i === barCount - 1 ? length : Math.min(length, start + samplesPerBar);
    const span = Math.max(1, end - start);
    const stride = Math.max(1, Math.floor(span / 256));

    let peak = 0;
    let sumSq = 0;
    let sampled = 0;

    for (let s = start; s < end; s += stride) {
      let mixedAbs = 0;
      for (let ch = 0; ch < channels.length; ch += 1) {
        const val = Math.abs(channels[ch][s] ?? 0);
        if (val > mixedAbs) mixedAbs = val;
      }
      if (mixedAbs > peak) peak = mixedAbs;
      sumSq += mixedAbs * mixedAbs;
      sampled += 1;
    }

    const rms = sampled > 0 ? Math.sqrt(sumSq / sampled) : 0;
    const blended = Math.max(rms * 1.35, peak * 0.72);
    rawLevels.push(blended);
    if (blended > maxLevel) maxLevel = blended;
  }

  if (maxLevel <= 0.0001) return null;

  return rawLevels.map((lvl) => {
    const norm = Math.pow(Math.min(1, lvl / maxLevel), 0.82);
    return 0.18 + norm * 0.8;
  });
}

async function decodeBlobWaveform(
  attachmentId: string,
  blob: Blob
): Promise<{ peaks: number[]; durationSec: number } | null> {
  const ctx = getSharedDecoderContext();
  if (!ctx || typeof ctx.decodeAudioData !== 'function') return null;

  activeDecodeCount += 1;
  try {
    const arrayBuffer = await blob.arrayBuffer();
    if (arrayBuffer.byteLength === 0) return null;
    const copy = arrayBuffer.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    const peaks = extractNormalizedPeaks(decoded, WAVEFORM_BAR_COUNT);
    if (!peaks) return null;
    rememberPeaks(attachmentId, peaks);
    return {
      peaks,
      durationSec: Number.isFinite(decoded.duration) && decoded.duration > 0 ? decoded.duration : 0,
    };
  } catch {
    return null;
  } finally {
    activeDecodeCount = Math.max(0, activeDecodeCount - 1);
    releaseDecoderContext();
  }
}

function VoiceNotePlayer({
  attachmentId,
  blob,
  src,
  filename,
  sizeBytes,
  initialDurationSec,
}: {
  attachmentId: string;
  blob: Blob | null;
  src: string;
  filename: string;
  sizeBytes: number;
  initialDurationSec?: number | null;
}) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [duration, setDuration] = useState<number>(
    typeof initialDurationSec === 'number' && Number.isFinite(initialDurationSec)
      ? initialDurationSec
      : 0
  );
  const [peaks, setPeaks] = useState<number[] | null>(
    () => waveformPeakCache.get(attachmentId) ?? null
  );

  const playbackRate = PLAYBACK_SPEEDS[speedIdx] ?? 1;

  useEffect(() => {
    const cached = waveformPeakCache.get(attachmentId);
    if (cached) {
      setPeaks(cached);
      return;
    }
    setPeaks(null);
    if (!blob) return;

    let cancelled = false;
    void decodeBlobWaveform(attachmentId, blob).then((result) => {
      if (cancelled || !result) return;
      setPeaks(result.peaks);
      if (result.durationSec > 0) {
        setDuration((prev) => (prev > 0 ? prev : result.durationSec));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [attachmentId, blob]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate, src]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const handleLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
      el.playbackRate = playbackRate;
    };
    const handleTime = () => setCurrentTime(el.currentTime);
    const handleEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const handlePause = () => setPlaying(false);
    const handlePlay = () => setPlaying(true);

    el.addEventListener('loadedmetadata', handleLoaded);
    el.addEventListener('timeupdate', handleTime);
    el.addEventListener('ended', handleEnded);
    el.addEventListener('pause', handlePause);
    el.addEventListener('play', handlePlay);
    return () => {
      el.removeEventListener('loadedmetadata', handleLoaded);
      el.removeEventListener('timeupdate', handleTime);
      el.removeEventListener('ended', handleEnded);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('play', handlePlay);
    };
  }, [src, playbackRate]);

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  // Draw decoded waveform on HiDPI canvas bound strictly to live CSS theme tokens.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks || peaks.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = Math.max(120, canvas.clientWidth || 168);
    const height = Math.max(24, canvas.clientHeight || 32);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const styles = getComputedStyle(canvas);
    const activeColor = styles.getPropertyValue('--chat-accent').trim() || 'currentColor';
    const mutedColor = styles.getPropertyValue('--chat-muted').trim() || 'currentColor';

    const gap = 2;
    const barW = Math.max(2, (width - gap * (peaks.length - 1)) / peaks.length);
    const totalW = peaks.length * barW + (peaks.length - 1) * gap;
    const offsetX = Math.max(0, (width - totalW) / 2);

    for (let i = 0; i < peaks.length; i += 1) {
      const barH = Math.max(4, peaks[i] * (height - 4));
      const x = offsetX + i * (barW + gap);
      const y = (height - barH) / 2;
      const frac = (i + 0.5) / peaks.length;

      ctx.globalAlpha = frac <= progress ? 1 : 0.36;
      ctx.fillStyle = frac <= progress ? activeColor : mutedColor;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, barW, barH, barW / 2);
      } else {
        ctx.rect(x, y, barW, barH);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, [peaks, progress]);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
    }
  }

  function cycleSpeed() {
    setSpeedIdx((prev) => (prev + 1) % PLAYBACK_SPEEDS.length);
  }

  function seekToFraction(fraction: number) {
    const el = audioRef.current;
    const targetDuration =
      Number.isFinite(el?.duration) && (el?.duration ?? 0) > 0 ? el!.duration : duration;
    if (!el || targetDuration <= 0) return;
    const clamped = Math.min(1, Math.max(0, fraction));
    const nextTime = clamped * targetDuration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  function handleTrackClick(e: React.MouseEvent<HTMLDivElement>) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    seekToFraction((e.clientX - rect.left) / rect.width);
  }

  function handleTrackKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const el = audioRef.current;
    const targetDuration =
      Number.isFinite(el?.duration) && (el?.duration ?? 0) > 0 ? el!.duration : duration;
    if (!el || targetDuration <= 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      seekToFraction((currentTime + Math.max(1, targetDuration * 0.05)) / targetDuration);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      seekToFraction((currentTime - Math.max(1, targetDuration * 0.05)) / targetDuration);
    }
  }

  const displayedTime = playing || currentTime > 0 ? currentTime : duration;

  return (
    <div className="chat-voice-player rounded-2xl px-2.5 py-2 flex items-center gap-2 min-w-[238px] max-w-[304px]">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? t('chat.voicePauseAria') : t('chat.voicePlayAria')}
        className="chat-voice-play-btn w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer tactile-press"
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current translate-x-[1px]" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={t('chat.voiceScrubAria')}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(currentTime)}
          onClick={handleTrackClick}
          onKeyDown={handleTrackKeyDown}
          className="chat-voice-track flex items-center h-8 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-md"
        >
          {peaks ? (
            <canvas ref={canvasRef} className="chat-voice-canvas" aria-hidden="true" />
          ) : (
            <div className="chat-voice-fallback-bar w-full h-1.5 rounded-full overflow-hidden">
              <div
                style={{ width: `${Math.round(progress * 100)}%` }}
                className="chat-voice-fallback-fill h-full rounded-full transition-[width] duration-75"
              />
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-[10px] chat-muted-text tabular-nums">
          <span>{displayedTime > 0 ? formatDuration(displayedTime) : '0:00'}</span>
          <span>{formatFileSize(sizeBytes)}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={t('chat.voiceSpeedAria', { speed: playbackRate })}
        className="chat-voice-speed-btn min-w-[36px] min-h-[28px] px-1.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0 cursor-pointer tactile-press"
      >
        {playbackRate}x
      </button>

      <a
        href={src}
        download={filename}
        aria-label={t('chat.mediaSave')}
        className="chat-media-save-chip w-8 h-8 rounded-full flex items-center justify-center shrink-0 tactile-press"
      >
        <Download className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}

/**
 * Decrypts, renders, and offers Save/Download for disappearing encrypted media.
 * Strictly revokes object URLs on unmount or expiry, and shows an honest
 * "Media expired" state once expired or missing from Storage.
 */
export function ChatMediaView({
  kind,
  attachmentMeta,
  attachmentRow,
  expiresAtMs,
  nowMs,
}: ChatMediaViewProps) {
  const { t } = useI18n();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [decryptedBlob, setDecryptedBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(false);
  const [expired, setExpired] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const registryRef = useRef<MediaUrlRegistry | null>(null);
  if (!registryRef.current) {
    registryRef.current = new MediaUrlRegistry();
  }

  const isPastExpiry = !Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs;

  useEffect(() => {
    const registry = registryRef.current!;
    if (isPastExpiry || !attachmentRow || attachmentRow.deleted_at !== null) {
      registry.revokeAll();
      setLightboxOpen(false);
      setObjectUrl(null);
      setDecryptedBlob(null);
      setExpired(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setExpired(false);
    setLoadError(null);

    loadAndDecryptAttachment({
      attachment: attachmentRow,
      meta: attachmentMeta,
      nowMs: Date.now(),
    })
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          registry.revokeAll();
          setLightboxOpen(false);
          setExpired(true);
          setObjectUrl(null);
          setDecryptedBlob(null);
          return;
        }
        const nextUrl = registry.register(attachmentMeta.attachmentId, blob, expiresAtMs);
        setObjectUrl(nextUrl);
        setDecryptedBlob(blob);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : t('chat.mediaLoadError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      setLightboxOpen(false);
      setDecryptedBlob(null);
      registry.revokeAll();
    };
  }, [attachmentMeta, attachmentRow, expiresAtMs, isPastExpiry, t]);

  if (expired || isPastExpiry) {
    return (
      <div className="chat-voice-player rounded-xl px-3 py-2 flex items-center gap-2 text-xs chat-muted-text">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{t('chat.mediaExpired')}</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="chat-voice-player rounded-xl px-3 py-2 text-xs chat-muted-text">
        {t('chat.mediaLoading')}
      </div>
    );
  }

  if (loadError || !objectUrl) {
    return (
      <div className="chat-voice-player rounded-xl px-3 py-2 text-xs chat-muted-text break-words">
        {loadError ?? t('chat.mediaLoadError')}
      </div>
    );
  }

  if (kind === 'image') {
    return (
      <div className="relative overflow-hidden rounded-xl">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (decryptedBlob) setLightboxOpen(true);
          }}
          aria-label={t('chat.openLightboxAria')}
          className="block p-0 border-0 bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-xl"
        >
          <img
            src={objectUrl}
            alt={attachmentMeta.filename}
            className="block max-w-full max-h-72 w-auto object-cover rounded-xl"
          />
        </button>
        <a
          href={objectUrl}
          download={attachmentMeta.filename}
          aria-label={t('chat.mediaSave')}
          className="chat-media-save-chip absolute top-2 end-2 inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-full text-[11px] font-medium"
        >
          <Download className="w-3 h-3 shrink-0" />
          <span>{t('chat.mediaSave')}</span>
        </a>
        {lightboxOpen && decryptedBlob && (
          <Suspense fallback={null}>
            <LazyChatLightbox
              open={lightboxOpen}
              blob={decryptedBlob}
              alt={attachmentMeta.filename}
              expiresAtMs={expiresAtMs}
              nowMs={nowMs}
              onClose={() => setLightboxOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  if (kind === 'video') {
    return (
      <div className="relative overflow-hidden rounded-xl">
        <video
          src={objectUrl}
          controls
          playsInline
          preload="metadata"
          className="block max-w-full max-h-72 rounded-xl"
        />
        <a
          href={objectUrl}
          download={attachmentMeta.filename}
          aria-label={t('chat.mediaSave')}
          className="chat-media-save-chip absolute top-2 right-2 inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-full text-[11px] font-medium"
        >
          <Download className="w-3 h-3 shrink-0" />
          <span>{t('chat.mediaSave')}</span>
        </a>
      </div>
    );
  }

  if (kind === 'audio') {
    return (
      <VoiceNotePlayer
        attachmentId={attachmentMeta.attachmentId}
        blob={decryptedBlob}
        src={objectUrl}
        filename={attachmentMeta.filename}
        sizeBytes={attachmentMeta.sizeBytes}
        initialDurationSec={attachmentMeta.durationSec}
      />
    );
  }

  return (
    <div className="chat-voice-player rounded-xl px-3 py-2 flex items-center gap-2.5 min-w-[200px]">
      <div className="w-9 h-9 rounded-lg chat-avatar flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4 chat-accent-text" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium chat-fg-text truncate">{attachmentMeta.filename}</p>
        <p className="text-[10px] chat-muted-text">{formatFileSize(attachmentMeta.sizeBytes)}</p>
      </div>
      <a
        href={objectUrl}
        download={attachmentMeta.filename}
        aria-label={t('chat.mediaSave')}
        className="chat-media-save-chip w-8 h-8 rounded-full flex items-center justify-center shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}
