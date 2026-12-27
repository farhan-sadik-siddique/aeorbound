import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Download, FileText, Pause, Play } from 'lucide-react';
import type { ChatAttachmentMeta } from '../../lib/crypto';
import type { ChatAttachmentRow } from '../../types';
import { useI18n } from '../../i18n';
import { loadAndDecryptAttachment } from './chatRepo';
import { formatDuration, formatFileSize } from './mediaUtils';

interface ChatMediaViewProps {
  kind: string;
  attachmentMeta: ChatAttachmentMeta;
  attachmentRow: ChatAttachmentRow | null | undefined;
  expiresAtMs: number;
  nowMs: number;
}

const WAVEFORM_BAR_COUNT = 24;

function buildBarHeights(seedText: string): number[] {
  let seed = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  const heights: number[] = [];
  for (let i = 0; i < WAVEFORM_BAR_COUNT; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const norm = (seed % 100) / 100;
    heights.push(24 + Math.round(norm * 68));
  }
  return heights;
}

function VoiceNotePlayer({
  src,
  filename,
  sizeBytes,
  initialDurationSec,
}: {
  src: string;
  filename: string;
  sizeBytes: number;
  initialDurationSec?: number | null;
}) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    typeof initialDurationSec === 'number' && Number.isFinite(initialDurationSec)
      ? initialDurationSec
      : 0
  );

  const barHeights = useMemo(
    () => buildBarHeights(`${filename}:${sizeBytes}`),
    [filename, sizeBytes]
  );

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const handleLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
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
  }, [src]);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
    }
  }

  function handleSeek(index: number) {
    const el = audioRef.current;
    const targetDuration = Number.isFinite(el?.duration) && (el?.duration ?? 0) > 0 ? el!.duration : duration;
    if (!el || targetDuration <= 0) return;
    const nextTime = ((index + 0.5) / WAVEFORM_BAR_COUNT) * targetDuration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const displayedTime = playing || currentTime > 0 ? currentTime : duration;

  return (
    <div className="chat-voice-player rounded-2xl px-2.5 py-2 flex items-center gap-2.5 min-w-[220px] max-w-[280px]">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? t('chat.voicePauseAria') : t('chat.voicePlayAria')}
        className="chat-voice-play-btn w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current translate-x-[1px]" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          className="flex items-center gap-[2px] h-7 cursor-pointer"
          role="group"
          aria-label={t('chat.voiceScrubAria')}
        >
          {barHeights.map((pct, idx) => {
            const barPos = (idx + 0.5) / WAVEFORM_BAR_COUNT;
            const played = barPos <= progress;
            return (
              <button
                key={idx}
                type="button"
                tabIndex={-1}
                onClick={() => handleSeek(idx)}
                style={{ height: `${pct}%` }}
                className={`flex-1 rounded-full transition-colors cursor-pointer ${
                  played ? 'chat-voice-bar-played' : 'chat-voice-bar'
                }`}
                aria-hidden="true"
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] chat-muted-text tabular-nums">
          <span>{displayedTime > 0 ? formatDuration(displayedTime) : '0:00'}</span>
          <span>{formatFileSize(sizeBytes)}</span>
        </div>
      </div>

      <a
        href={src}
        download={filename}
        aria-label={t('chat.mediaSave')}
        className="chat-media-save-chip w-8 h-8 rounded-full flex items-center justify-center shrink-0"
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
  const [loading, setLoading] = useState(false);
  const [expired, setExpired] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const isPastExpiry = !Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs;

  useEffect(() => {
    if (isPastExpiry || !attachmentRow || attachmentRow.deleted_at !== null) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setObjectUrl(null);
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
          setExpired(true);
          setObjectUrl(null);
          return;
        }
        const nextUrl = URL.createObjectURL(blob);
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
        }
        objectUrlRef.current = nextUrl;
        setObjectUrl(nextUrl);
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
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [attachmentMeta, attachmentRow, isPastExpiry, t]);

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
        <img
          src={objectUrl}
          alt={attachmentMeta.filename}
          className="block max-w-full max-h-72 w-auto object-cover rounded-xl"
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
