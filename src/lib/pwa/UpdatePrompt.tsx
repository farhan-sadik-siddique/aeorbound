import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useI18n } from '../../i18n';
import { isActiveElementEditable } from './cachePolicy';

/**
 * Non-disruptive service-worker update prompt.
 * Never auto-reloads and warns before reloading if focus is inside an input/textarea.
 */
export function UpdatePrompt() {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(false);
  const [typingNotice, setTypingNotice] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh || dismissed) return null;

  function handleReload() {
    if (typeof document !== 'undefined' && isActiveElementEditable(document.activeElement)) {
      setTypingNotice(true);
      return;
    }
    void updateServiceWorker(true);
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-lg surface-raised rounded-2xl border border-accent p-3.5 shadow-lg space-y-2"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-fg font-medium">{t('pwa.updateReady')}</p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setDismissed(true);
              setNeedRefresh(false);
            }}
            className="min-h-[44px] px-3 rounded-xl btn-secondary text-xs font-medium cursor-pointer"
          >
            {t('pwa.later')}
          </button>
          <button
            type="button"
            onClick={handleReload}
            className="min-h-[44px] px-3 rounded-xl btn-primary text-xs font-semibold cursor-pointer"
          >
            {t('pwa.reload')}
          </button>
        </div>
      </div>
      {typingNotice && <p className="text-[11px] text-muted">{t('pwa.finishTyping')}</p>}
    </div>
  );
}
