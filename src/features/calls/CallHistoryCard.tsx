import { useCallback, useEffect, useState } from 'react';
import { PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { useI18n } from '../../i18n';
import { formatRemainingParts } from '../chat/chatTypes';
import { fetchActiveCalls } from './callRepo';
import {
  CALL_LOG_PURGE_INTERVAL_MS,
  filterUnexpiredCalls,
  formatCallDuration,
  type ActiveCallRecord,
} from './callTypes';

interface CallHistoryCardProps {
  coupleId: string;
  myUserId: string;
  refreshVersion: number;
}

export function CallHistoryCard({ coupleId, myUserId, refreshVersion }: CallHistoryCardProps) {
  const { t } = useI18n();
  const [calls, setCalls] = useState<ActiveCallRecord[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const rows = await fetchActiveCalls(coupleId);
      setCalls(filterUnexpiredCalls(rows, Date.now()));
    } catch {
      // Non-fatal: chat remains usable if call history fails to refresh.
    }
  }, [coupleId]);

  useEffect(() => {
    void load();
  }, [load, refreshVersion]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const cutoff = Date.now();
      setNowMs(cutoff);
      setCalls((prev) => {
        const next = filterUnexpiredCalls(prev, cutoff);
        return next.length === prev.length ? prev : next;
      });
    }, CALL_LOG_PURGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  function formatExpiry(expiresAtIso: string): string {
    const parts = formatRemainingParts(Date.parse(expiresAtIso), nowMs);
    if (parts.mode === 'soon') return t('chat.expiresSoon');
    if (parts.mode === 'min') return t('chat.expiresInMin', { min: parts.minutes });
    return t('chat.expiresInHrMin', { hr: parts.hours, min: parts.minutes });
  }

  function statusLabel(call: ActiveCallRecord): string {
    const mine = call.caller_id === myUserId;
    if (call.status === 'ringing') return mine ? t('calls.ringingOut') : t('calls.incomingVoice');
    if (call.status === 'missed') return t('calls.logMissed');
    if (call.status === 'declined') return t('calls.logDeclined');
    if (call.status === 'failed') return t('calls.logFailed');
    const duration = formatCallDuration(call.answered_at, call.ended_at);
    return duration
      ? t('calls.logAnsweredDuration', { duration })
      : t('calls.logAnswered');
  }

  return (
    <section className="surface-card rounded-2xl p-3 space-y-2" aria-label={t('calls.historyTitle')}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-accent">{t('calls.historyTitle')}</p>
        <p className="text-[11px] text-muted">{t('calls.historyRule')}</p>
      </div>

      {calls.length === 0 ? (
        <p className="text-xs text-muted break-words">{t('calls.historyEmpty')}</p>
      ) : (
        <ul className="space-y-1.5">
          {calls.slice(0, 6).map((call) => {
            const mine = call.caller_id === myUserId;
            const isVideo = call.kind === 'video';
            const Icon =
              call.status === 'missed' || call.status === 'declined' || call.status === 'failed'
                ? PhoneMissed
                : isVideo
                  ? Video
                  : mine
                    ? PhoneOutgoing
                    : PhoneIncoming;

            return (
              <li
                key={call.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-page border border-line px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="text-fg truncate">
                    {isVideo ? t('calls.videoCall') : t('calls.voiceCall')}
                    {' · '}
                    {statusLabel(call)}
                  </span>
                </div>
                <span className="text-[11px] text-muted shrink-0">
                  {formatExpiry(call.expires_at)}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[11px] text-muted leading-relaxed break-words">
        {t('calls.pwaRingNote')}
      </p>
    </section>
  );
}
