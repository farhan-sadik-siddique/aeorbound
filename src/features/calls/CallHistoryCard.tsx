import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { useI18n } from '../../i18n';
import { formatRemainingParts } from '../chat/chatTypes';
import {
  formatCallDuration,
  type ActiveCallRecord,
  type CallKind,
} from './callTypes';

interface CallHistoryCardProps {
  calls: ReadonlyArray<ActiveCallRecord>;
  myUserId: string;
  nowMs: number;
  onStartCall?: (kind: CallKind) => void;
}

function formatCallTime(iso: string, locale: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}

export function CallHistoryCard({
  calls,
  myUserId,
  nowMs,
  onStartCall,
}: CallHistoryCardProps) {
  const { t, language } = useI18n();
  const locale = language === 'bn' ? 'bn-BD' : 'en-US';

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
    <section className="space-y-3" aria-label={t('calls.historyTitle')}>
      <div className="flex items-center justify-between gap-2 text-[11px] chat-muted-text">
        <span>{t('calls.historyRule')}</span>
      </div>

      {calls.length === 0 ? (
        <div className="rounded-2xl border chat-divider-line px-4 py-8 text-center space-y-2">
          <Phone className="w-6 h-6 mx-auto chat-muted-text" />
          <p className="text-xs chat-muted-text break-words">{t('calls.historyEmpty')}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {calls.slice(0, 20).map((call) => {
            const mine = call.caller_id === myUserId;
            const isVideo = call.kind === 'video';
            const isProblem =
              call.status === 'missed' || call.status === 'declined' || call.status === 'failed';
            const Icon = isProblem
              ? PhoneMissed
              : isVideo
                ? Video
                : mine
                  ? PhoneOutgoing
                  : PhoneIncoming;
            const startTime = formatCallTime(call.started_at, locale);

            return (
              <li
                key={call.id}
                className="flex items-center justify-between gap-2.5 rounded-2xl border chat-divider-line px-3 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 chat-voice-player ${
                      isProblem ? 'chat-call-icon-missed' : 'chat-call-icon-normal'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium chat-fg-text truncate">
                      {isVideo ? t('calls.videoCall') : t('calls.voiceCall')}
                    </p>
                    <p className="text-[11px] chat-muted-text truncate">
                      <span className={isProblem ? 'chat-call-icon-missed' : undefined}>
                        {statusLabel(call)}
                      </span>
                      {startTime ? ` · ${startTime}` : ''}
                      {' · '}
                      {formatExpiry(call.expires_at)}
                    </p>
                  </div>
                </div>

                {onStartCall && (
                  <button
                    type="button"
                    onClick={() => onStartCall(call.kind)}
                    aria-label={isVideo ? t('calls.startVideoAria') : t('calls.startVoiceAria')}
                    className="chat-header-btn w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[11px] chat-muted-text leading-relaxed break-words pt-1">
        {t('calls.pwaRingNote')}
      </p>
    </section>
  );
}
