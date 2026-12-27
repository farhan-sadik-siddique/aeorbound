import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Lock,
  Mic,
  Paperclip,
  Phone,
  RefreshCw,
  Reply,
  Send,
  SmilePlus,
  Square,
  Video,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import { CallHistoryCard } from '../calls/CallHistoryCard';
import type { CallKind } from '../calls/callTypes';
import { ChatMediaView } from './ChatMediaView';
import {
  CHAT_MAX_TEXT_LENGTH,
  CHAT_REACTION_EMOJIS,
  formatRemainingParts,
  type DecryptedChatMessage,
} from './chatTypes';
import {
  fileExtensionForAudioMime,
  pickSupportedAudioRecorderMime,
  validateMediaFileSize,
} from './mediaUtils';
import { useDisappearingChat } from './useDisappearingChat';

interface ChatScreenProps {
  coupleId: string;
  me: Profile;
  partner: Profile;
  onBack: () => void;
  onOpenSecurity: () => void;
  onStartCall?: (kind: CallKind) => void;
  callLogVersion?: number;
}

export function ChatScreen({
  coupleId,
  me,
  partner,
  onBack,
  onOpenSecurity,
  onStartCall,
  callLogVersion = 0,
}: ChatScreenProps) {
  const { t } = useI18n();
  const chat = useDisappearingChat({
    coupleId,
    userId: me.id,
    partnerId: partner.id,
  });

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<DecryptedChatMessage | null>(null);
  const [pickerForId, setPickerForId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);
  const sendRecordedRef = useRef(true);

  function cleanupRecorder() {
    if (recordTimerRef.current !== null) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setRecording(false);
    setRecordSec(0);
  }

  useEffect(() => {
    return () => {
      sendRecordedRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      cleanupRecorder();
    };
  }, []);

  function formatExpiry(expiresAtMs: number): string {
    const parts = formatRemainingParts(expiresAtMs, chat.nowMs);
    if (parts.mode === 'soon') return t('chat.expiresSoon');
    if (parts.mode === 'min') return t('chat.expiresInMin', { min: parts.minutes });
    return t('chat.expiresInHrMin', { hr: parts.hours, min: parts.minutes });
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || chat.sending) return;
    const ok = await chat.sendText(draft, replyTo?.id ?? null);
    if (ok) {
      setDraft('');
      setReplyTo(null);
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || chat.sending) return;

    const check = validateMediaFileSize(file.size);
    if (!check.ok) {
      chat.setError(
        check.reason === 'too_large' ? t('chat.fileTooLarge') : 'Selected file is empty.'
      );
      return;
    }

    const ok = await chat.sendMedia(file, draft, replyTo?.id ?? null);
    if (ok) {
      setDraft('');
      setReplyTo(null);
    }
  }

  async function startVoiceRecording() {
    if (recording || !canSend) return;
    if (
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      chat.setError(t('chat.mediaUnsupportedVoice'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioRecorderMime((m) => MediaRecorder.isTypeSupported(m));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      sendRecordedRef.current = true;
      recordStartRef.current = Date.now();
      setRecording(true);
      setRecordSec(0);
      chat.setError(null);

      recordTimerRef.current = setInterval(() => {
        setRecordSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 500);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const shouldSend = sendRecordedRef.current;
        const chosenMime = recorder.mimeType || mimeType || 'audio/webm';
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: chosenMime });
        cleanupRecorder();

        if (!shouldSend || blob.size === 0) return;

        const sizeCheck = validateMediaFileSize(blob.size);
        if (!sizeCheck.ok) {
          chat.setError(t('chat.fileTooLarge'));
          return;
        }

        const ext = fileExtensionForAudioMime(chosenMime);
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: chosenMime });
        void chat.sendMedia(file, '', replyTo?.id ?? null, durationSec).then((ok) => {
          if (ok) setReplyTo(null);
        });
      };

      recorder.start();
    } catch {
      cleanupRecorder();
      chat.setError(t('chat.mediaMicDenied'));
    }
  }

  function stopVoiceRecording(shouldSend: boolean) {
    sendRecordedRef.current = shouldSend;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupRecorder();
    }
  }

  const messagesById = new Map(chat.messages.map((m) => [m.id, m]));
  const canSend = chat.keysUnlocked && chat.hasPartnerKey && !chat.sending;

  return (
    <section className="space-y-4 animate-fade-in" aria-label={t('chat.title')}>
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('common.back')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold text-fg truncate">
              {partner.display_name || t('chat.title')}
            </h1>
            <p className="text-xs text-muted flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{t('chat.ruleNotice')}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onStartCall && (
            <>
              <button
                type="button"
                onClick={() => onStartCall('voice')}
                aria-label={t('calls.startVoiceAria')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall('video')}
                aria-label={t('calls.startVideoAria')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
              >
                <Video className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void chat.refresh()}
            aria-label={t('chat.purgeNow')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </header>

      <CallHistoryCard
        coupleId={coupleId}
        myUserId={me.id}
        refreshVersion={callLogVersion}
      />

      {!chat.keysUnlocked ? (
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-accent">
            <Lock className="w-4 h-4 shrink-0" />
            <p className="text-sm font-semibold text-fg">{t('chat.lockedTitle')}</p>
          </div>
          <p className="text-xs text-muted leading-relaxed break-words">
            {t('chat.lockedBody')}
          </p>
          <button
            type="button"
            onClick={onOpenSecurity}
            className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
          >
            {t('chat.openSecurity')}
          </button>
        </div>
      ) : (
        <>
          {!chat.hasPartnerKey && !chat.loading && (
            <div className="rounded-xl bg-raised border border-line p-3.5 text-xs text-fg break-words">
              {t('chat.partnerNoKey', { partner: partner.display_name || 'Your partner' })}
            </div>
          )}

          {chat.error && (
            <div
              role="alert"
              className="rounded-xl bg-accent-alt border border-line px-3.5 py-2.5 text-xs text-fg break-words"
            >
              {chat.error}
            </div>
          )}

          <div className="surface-card rounded-2xl p-3 space-y-3 min-h-[260px]">
            {chat.loading ? (
              <p className="text-xs text-muted text-center py-8">{t('common.loading')}</p>
            ) : chat.messages.length === 0 ? (
              <p className="text-xs text-muted text-center py-8 break-words">{t('chat.empty')}</p>
            ) : (
              chat.messages.map((msg) => {
                const mine = msg.senderId === me.id;
                const parent = msg.replyTo ? messagesById.get(msg.replyTo) : null;
                const msgReactions = chat.reactionsByMessage.get(msg.id) ?? [];
                const pickerOpen = pickerForId === msg.id;
                const isMediaMessage =
                  msg.kind === 'image' ||
                  msg.kind === 'video' ||
                  msg.kind === 'audio' ||
                  msg.kind === 'file';

                return (
                  <article
                    key={msg.id}
                    className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 border space-y-1.5 ${
                        mine
                          ? 'bg-raised border-accent text-fg'
                          : 'bg-page border-line text-fg'
                      }`}
                    >
                      {msg.replyTo && (
                        <div className="rounded-lg bg-surface border border-line px-2.5 py-1.5 text-[11px] text-muted break-words">
                          {parent?.text || parent?.attachmentMeta?.filename || t('chat.replyMissing')}
                        </div>
                      )}

                      {msg.decryptFailed ? (
                        <p className="text-sm leading-relaxed break-words">
                          {t('chat.decryptError')}
                        </p>
                      ) : (
                        <>
                          {isMediaMessage && msg.attachmentMeta && (
                            <ChatMediaView
                              kind={msg.kind}
                              attachmentMeta={msg.attachmentMeta}
                              attachmentRow={msg.attachmentRow}
                              expiresAtMs={msg.expiresAtMs}
                              nowMs={chat.nowMs}
                            />
                          )}
                          {isMediaMessage && !msg.attachmentMeta && (
                            <div className="rounded-xl bg-surface border border-line px-3 py-2 text-xs text-muted">
                              {t('chat.mediaExpired')}
                            </div>
                          )}
                          {msg.text && (
                            <p className="text-sm leading-relaxed break-words">{msg.text}</p>
                          )}
                        </>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                        <span>{formatExpiry(msg.expiresAtMs)}</span>
                        {mine && (
                          <span className="inline-flex items-center gap-0.5 text-accent">
                            {msg.readAt ? (
                              <>
                                <CheckCheck className="w-3.5 h-3.5" />
                                {t('chat.read')}
                              </>
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                {t('chat.sent')}
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {msgReactions.map((rxn) => (
                        <button
                          key={rxn.emoji}
                          type="button"
                          onClick={() =>
                            void chat.toggleReaction(msg.id, rxn.emoji, rxn.reactedByMe)
                          }
                          className={`min-h-[44px] px-2.5 rounded-full border text-xs flex items-center gap-1 cursor-pointer ${
                            rxn.reactedByMe
                              ? 'bg-raised border-accent text-fg'
                              : 'bg-surface border-line text-muted'
                          }`}
                        >
                          <span>{rxn.emoji}</span>
                          <span>{rxn.count}</span>
                        </button>
                      ))}

                      <button
                        type="button"
                        aria-label={t('chat.reply')}
                        onClick={() => setReplyTo(msg)}
                        className="min-w-[44px] min-h-[44px] rounded-lg text-muted hover:text-accent flex items-center justify-center cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label="React"
                        onClick={() => setPickerForId(pickerOpen ? null : msg.id)}
                        className="min-w-[44px] min-h-[44px] rounded-lg text-muted hover:text-accent flex items-center justify-center cursor-pointer"
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {pickerOpen && (
                      <div className="flex flex-wrap gap-1 mt-1 p-1.5 rounded-xl bg-raised border border-line">
                        {CHAT_REACTION_EMOJIS.map((emoji) => {
                          const existing = msgReactions.find((r) => r.emoji === emoji);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                setPickerForId(null);
                                void chat.toggleReaction(
                                  msg.id,
                                  emoji,
                                  Boolean(existing?.reactedByMe)
                                );
                              }}
                              className="min-w-[44px] min-h-[44px] rounded-lg hover:bg-surface text-base flex items-center justify-center cursor-pointer"
                            >
                              {emoji}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {chat.partnerTyping && (
              <p role="status" className="text-xs text-accent px-1">
                {t('chat.typing', { partner: partner.display_name || 'Partner' })}
              </p>
            )}
          </div>

          <form onSubmit={handleSend} className="surface-card rounded-2xl p-3 space-y-2">
            {replyTo && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-raised border border-line px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-accent">{t('chat.replyingTo')}</p>
                  <p className="text-xs text-muted truncate">
                    {replyTo.text || replyTo.attachmentMeta?.filename || t('chat.replyMissing')}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t('chat.cancelReply')}
                  onClick={() => setReplyTo(null)}
                  className="min-w-[36px] min-h-[36px] text-muted hover:text-fg flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {recording && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg">
                <span className="flex items-center gap-2">
                  <Mic className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>{t('chat.recordingVoice', { sec: recordSec })}</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={t('chat.cancelVoiceAria')}
                    onClick={() => stopVoiceRecording(false)}
                    className="min-w-[36px] min-h-[36px] rounded-lg bg-surface border border-line text-muted hover:text-fg flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('chat.stopVoiceAria')}
                    onClick={() => stopVoiceRecording(true)}
                    className="min-w-[36px] min-h-[36px] rounded-lg btn-primary flex items-center justify-center cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {chat.uploadingMedia && (
              <p role="status" className="text-[11px] text-accent px-1">
                {t('chat.uploadingMedia')}
              </p>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,audio/*,*/*"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />

            <div className="flex items-end gap-2">
              <button
                type="button"
                disabled={!canSend || recording}
                aria-label={t('chat.attachAria')}
                onClick={() => fileInputRef.current?.click()}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-page border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={!canSend || recording}
                aria-label={t('chat.recordVoiceAria')}
                onClick={() => void startVoiceRecording()}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-page border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Mic className="w-4 h-4" />
              </button>

              <textarea
                rows={2}
                maxLength={CHAT_MAX_TEXT_LENGTH}
                value={draft}
                disabled={!canSend}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft(val);
                  chat.setTyping(val.trim().length > 0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend(e);
                  }
                }}
                placeholder={t('chat.placeholder')}
                className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent resize-none break-words"
              />
              <button
                type="submit"
                disabled={!canSend || !draft.trim()}
                aria-label={t('chat.sendAria')}
                className="min-w-[44px] min-h-[44px] btn-primary rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-muted px-1 break-words">{t('chat.mediaNotice')}</p>
          </form>
        </>
      )}
    </section>
  );
}
