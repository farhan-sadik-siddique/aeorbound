import { useEffect, useRef, useState } from 'react';
import { Download, FileText, Mic, Clock } from 'lucide-react';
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
      <div className="rounded-xl bg-surface border border-line px-3 py-2.5 flex items-center gap-2 text-xs text-muted">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{t('chat.mediaExpired')}</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-xl bg-surface border border-line px-3 py-2.5 text-xs text-muted">
        {t('chat.mediaLoading')}
      </div>
    );
  }

  if (loadError || !objectUrl) {
    return (
      <div className="rounded-xl bg-surface border border-line px-3 py-2.5 text-xs text-muted break-words">
        {loadError ?? t('chat.mediaLoadError')}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {kind === 'image' && (
        <img
          src={objectUrl}
          alt={attachmentMeta.filename}
          className="max-w-full max-h-72 rounded-xl border border-line object-contain bg-surface"
        />
      )}

      {kind === 'video' && (
        <video
          src={objectUrl}
          controls
          playsInline
          preload="metadata"
          className="max-w-full max-h-72 rounded-xl border border-line bg-surface"
        />
      )}

      {kind === 'audio' && (
        <div className="rounded-xl bg-surface border border-line p-2 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            <Mic className="w-3.5 h-3.5 text-accent shrink-0" />
            <span className="truncate">{attachmentMeta.filename}</span>
            {typeof attachmentMeta.durationSec === 'number' && (
              <span className="shrink-0">{formatDuration(attachmentMeta.durationSec)}</span>
            )}
          </div>
          <audio src={objectUrl} controls preload="metadata" className="w-full h-9" />
        </div>
      )}

      {kind === 'file' && (
        <div className="rounded-xl bg-surface border border-line px-3 py-2 flex items-center gap-2">
          <FileText className="w-4 h-4 text-accent shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-fg truncate">{attachmentMeta.filename}</p>
            <p className="text-[11px] text-muted">{formatFileSize(attachmentMeta.sizeBytes)}</p>
          </div>
        </div>
      )}

      <a
        href={objectUrl}
        download={attachmentMeta.filename}
        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-surface border border-line text-[11px] text-fg hover:border-accent hover:text-accent"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{t('chat.mediaSave')}</span>
        <span className="text-muted">({formatFileSize(attachmentMeta.sizeBytes)})</span>
      </a>
    </div>
  );
}
