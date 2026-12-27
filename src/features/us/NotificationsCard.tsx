import { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  DEFAULT_NOTIFICATION_PREFS,
  fetchNotificationPreferences,
  getCurrentBrowserSubscription,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
  saveNotificationPreferences,
  subscribeCurrentDevice,
  unsubscribeCurrentDevice,
  type NotificationPrefs,
} from '../../lib/push/pushClient';

interface NotificationsCardProps {
  userId: string;
}

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() ?? '';

export function NotificationsCard({ userId }: NotificationsCardProps) {
  const { t } = useI18n();
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const supported = isPushSupported();
  const showIosHint = isIosDevice() && !isStandalonePwa();

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchNotificationPreferences(userId),
      getCurrentBrowserSubscription(),
    ]).then(([loadedPrefs, sub]) => {
      if (!active) return;
      setPrefs(loadedPrefs);
      setSubscribed(Boolean(sub));
    });
    return () => {
      active = false;
    };
  }, [userId]);

  async function persistPrefs(next: NotificationPrefs) {
    setPrefs(next);
    setBusy(true);
    setSaved(false);
    setErrorMsg(null);
    const res = await saveNotificationPreferences(userId, next);
    setBusy(false);
    if (res.error) {
      setErrorMsg(t('us.pushSaveError'));
      return;
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  async function handleToggleDevice() {
    setBusy(true);
    setErrorMsg(null);
    setSaved(false);
    try {
      if (subscribed) {
        await unsubscribeCurrentDevice();
        setSubscribed(false);
      } else {
        const res = await subscribeCurrentDevice(VAPID_PUBLIC_KEY);
        if (!res.ok) {
          setErrorMsg(res.error ?? t('us.pushSaveError'));
          return;
        }
        setSubscribed(true);
      }
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface-card rounded-2xl p-4 space-y-3" aria-labelledby="push-heading">
      <div className="space-y-1">
        <p id="push-heading" className="text-xs text-accent flex items-center gap-1.5 font-medium">
          <Bell className="w-3.5 h-3.5" /> {t('us.pushTitle')}
        </p>
        <p className="text-xs text-muted">{t('us.pushBody')}</p>
      </div>

      {showIosHint && (
        <p className="text-xs text-muted bg-page border border-line rounded-xl px-3 py-2">
          {t('us.pushIosHint')}
        </p>
      )}

      {!supported ? (
        <p className="text-xs text-muted bg-page border border-line rounded-xl px-3 py-2">
          {t('us.pushUnsupported')}
        </p>
      ) : !VAPID_PUBLIC_KEY && !subscribed ? (
        <p className="text-xs text-muted bg-page border border-line rounded-xl px-3 py-2">
          {t('us.pushNotConfigured')}
        </p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleToggleDevice()}
          className={`w-full min-h-[44px] rounded-xl py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
            subscribed ? 'btn-secondary' : 'btn-primary'
          }`}
        >
          {subscribed ? t('us.pushDisableDevice') : t('us.pushEnableDevice')}
        </button>
      )}

      <div className="space-y-1 pt-2 border-t border-line">
        {(
          [
            ['signal_enabled', 'us.pushKindSignal'],
            ['letter_unlock_enabled', 'us.pushKindLetter'],
            ['daily_answer_enabled', 'us.pushKindAnswer'],
            ['repair_revisit_enabled', 'us.pushKindRepair'],
            ['message_enabled', 'us.pushKindMessage'],
            ['call_enabled', 'us.pushKindCall'],
          ] as const
        ).map(([field, labelKey]) => (
          <label
            key={field}
            className="flex items-center justify-between gap-3 min-h-[44px] text-xs text-fg cursor-pointer"
          >
            <span>{t(labelKey)}</span>
            <input
              type="checkbox"
              checked={prefs[field]}
              disabled={busy}
              onChange={(e) => void persistPrefs({ ...prefs, [field]: e.target.checked })}
              className="w-5 h-5 accent-accent cursor-pointer"
            />
          </label>
        ))}

        <label className="flex items-center justify-between gap-3 min-h-[44px] text-xs text-fg cursor-pointer pt-1 border-t border-line">
          <span className="min-w-0">
            <span className="block">{t('us.pushShowDetails')}</span>
            <span className="block text-[11px] text-muted">{t('us.pushShowDetailsHint')}</span>
          </span>
          <input
            type="checkbox"
            checked={prefs.show_details}
            disabled={busy}
            onChange={(e) => void persistPrefs({ ...prefs, show_details: e.target.checked })}
            className="w-5 h-5 accent-accent cursor-pointer shrink-0"
          />
        </label>

        <p className="text-[11px] text-muted leading-relaxed break-words pt-1">
          {t('calls.pwaRingNote')}
        </p>
      </div>

      <div className="space-y-1.5 pt-2 border-t border-line">
        <p className="text-xs text-muted">{t('us.pushQuietHours')}</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-muted space-y-1">
            <span>{t('us.pushQuietStart')}</span>
            <input
              type="time"
              value={prefs.quiet_start ?? ''}
              disabled={busy}
              onChange={(e) =>
                void persistPrefs({ ...prefs, quiet_start: e.target.value || null })
              }
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
            />
          </label>
          <label className="text-[11px] text-muted space-y-1">
            <span>{t('us.pushQuietEnd')}</span>
            <input
              type="time"
              value={prefs.quiet_end ?? ''}
              disabled={busy}
              onChange={(e) =>
                void persistPrefs({ ...prefs, quiet_end: e.target.value || null })
              }
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
            />
          </label>
        </div>
      </div>

      {saved && (
        <p role="status" className="text-xs text-accent flex items-center gap-1">
          <Check className="w-3.5 h-3.5" /> {t('us.pushSaved')}
        </p>
      )}
      {errorMsg && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {errorMsg}
        </p>
      )}
    </section>
  );
}
