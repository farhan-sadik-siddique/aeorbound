import { useEffect, useMemo, useRef } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import { useI18n } from '../../i18n';
import { MediaUrlRegistry } from './mediaUrlRegistry';

export interface ChatLightboxProps {
  open: boolean;
  blob: Blob;
  alt: string;
  expiresAtMs: number;
  nowMs: number;
  onClose: () => void;
}

/**
 * Lazy-loaded E2EE media lightbox (core + Zoom plugin ONLY; no Download plugin).
 * Creates a dedicated decrypted `blob:` URL and revokes it deterministically on
 * close, unmount, or message TTL expiry.
 */
export function ChatLightbox({
  open,
  blob,
  alt,
  expiresAtMs,
  nowMs,
  onClose,
}: ChatLightboxProps) {
  const { t } = useI18n();
  const registryRef = useRef<MediaUrlRegistry | null>(null);
  if (!registryRef.current) {
    registryRef.current = new MediaUrlRegistry();
  }

  const isExpired = !Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs;

  const objectUrl = useMemo(() => {
    if (!open || isExpired) return null;
    return registryRef.current!.register('active', blob, expiresAtMs);
  }, [open, isExpired, blob, expiresAtMs]);

  useEffect(() => {
    const registry = registryRef.current!;
    if (!open || isExpired) {
      registry.revokeAll();
      if (open && isExpired) {
        onClose();
      }
    }
    return () => {
      registry.revokeAll();
    };
  }, [open, isExpired, onClose, objectUrl]);

  if (!open || !objectUrl || isExpired) {
    return null;
  }

  return (
    <Lightbox
      open={open}
      close={() => {
        registryRef.current?.revokeAll();
        onClose();
      }}
      slides={[{ src: objectUrl, alt }]}
      plugins={[Zoom]}
      className="chat-lightbox-root"
      controller={{ closeOnBackdropClick: true }}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
      render={{
        buttonPrev: () => null,
        buttonNext: () => null,
      }}
      labels={{
        Previous: t('chat.lightboxPrev'),
        Next: t('chat.lightboxNext'),
        Close: t('common.close'),
        'Zoom in': t('chat.lightboxZoomIn'),
        'Zoom out': t('chat.lightboxZoomOut'),
      }}
    />
  );
}

export default ChatLightbox;
