import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  History,
  Lock,
  Mic,
  Palette,
  Paperclip,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
  Reply,
  Send,
  ShieldCheck,
  SmilePlus,
  Square,
  Video,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import { CallHistoryCard } from '../calls/CallHistoryCard';
import { fetchActiveCalls } from '../calls/callRepo';
import {
  CALL_LOG_PURGE_INTERVAL_MS,
  filterUnexpiredCalls,
  formatCallDuration,
  type ActiveCallRecord,
  type CallKind,
} from '../calls/callTypes';
import { ChatMediaView } from './ChatMediaView';
import { SwipeableMessageBubble } from './SwipeableMessageBubble';
import { useStickToBottom } from './useStickToBottom';
import {
  CHAT_THEMES,
  getChatThemeClass,
  readStoredChatTheme,
  storeChatTheme,
  type ChatThemeId,
} from './chatThemes';
import './chatThemes.css';
import {
  CHAT_MAX_TEXT_LENGTH,
  CHAT_REACTION_EMOJIS,
  formatRemainingParts,
  type DecryptedChatMessage,
} from './chatTypes';
import {
  fileExtensionForAudioMime,
  formatDuration,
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

const GROUP_WINDOW_MS = 3 * 60 * 1000;

type TimelineItem =
  | { type: 'message'; id: string; sortMs: number; message: DecryptedChatMessage }
  | { type: 'call'; id: string; sortMs: number; call: ActiveCallRecord };

function formatShortTime(iso: string, locale: string): string {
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

function getPartnerInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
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
  const { t, language } = useI18n();
  const locale = language === 'bn' ? 'bn-BD' : 'en-US';

  const chat = useDisappearingChat({
    coupleId,
    userId: me.id,
    partnerId: partner.id,
  });

  const [chatTheme, setChatTheme] = useState<ChatThemeId>(() => readStoredChatTheme());
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<DecryptedChatMessage | null>(null);
  const [activeMsgId, setActiveMsgId] = useState<string | null>(null);
  const [pickerForId, setPickerForId] = useState<string | null>(null);
  const [showThemeSheet, setShowThemeSheet] = useState(false);
  const [showCallsDrawer, setShowCallsDrawer] = useState(false);
  const [showInfoSheet, setShowInfoSheet] = useState(false);

  const [calls, setCalls] = useState<ActiveCallRecord[]>([]);
  const [callsNowMs, setCallsNowMs] = useState(() => Date.now());
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);
  const sendRecordedRef = useRef(true);

  const loadCalls = useCallback(async () => {
    try {
      const rows = await fetchActiveCalls(coupleId);
      setCalls(filterUnexpiredCalls(rows, Date.now()));
      setCallsNowMs(Date.now());
    } catch {
      // Non-fatal: chat remains usable if call history fails to refresh.
    }
  }, [coupleId]);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls, callLogVersion]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const cutoff = Date.now();
      setCallsNowMs(cutoff);
      setCalls((prev) => {
        const next = filterUnexpiredCalls(prev, cutoff);
        return next.length === prev.length ? prev : next;
      });
    }, CALL_LOG_PURGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  function handleSelectTheme(next: ChatThemeId) {
    setChatTheme(next);
    storeChatTheme(next);
  }

  function handleFullRefresh() {
    void chat.refresh();
    void loadCalls();
  }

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

  // Auto-grow textarea cleanly up to 120px.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(120, Math.max(24, el.scrollHeight))}px`;
  }, [draft]);

  // Escape key closes open popovers, drawers, or action strips.
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setShowThemeSheet(false);
        setShowCallsDrawer(false);
        setShowInfoSheet(false);
        setPickerForId(null);
        setActiveMsgId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];
    for (const msg of chat.messages) {
      const parsed = Date.parse(msg.createdAt);
      items.push({
        type: 'message',
        id: `msg-${msg.id}`,
        sortMs: Number.isFinite(parsed) ? parsed : 0,
        message: msg,
      });
    }
    for (const call of calls) {
      const parsed = Date.parse(call.started_at);
      items.push({
        type: 'call',
        id: `call-${call.id}`,
        sortMs: Number.isFinite(parsed) ? parsed : 0,
        call,
      });
    }
    items.sort((a, b) => a.sortMs - b.sortMs);
    return items;
  }, [calls, chat.messages]);

  const {
    scrollRef,
    isAtBottom,
    unreadCount,
    handleScroll: handleCanvasScroll,
    scrollToBottom,
  } = useStickToBottom(timeline.length, chat.loading);
  const showScrollFab = !isAtBottom;

  useEffect(() => {
    if (chat.partnerTyping && isAtBottom) {
      requestAnimationFrame(() => scrollToBottom('smooth'));
    }
  }, [chat.partnerTyping, isAtBottom, scrollToBottom]);

  function formatExpiry(expiresAtMs: number): string {
    const parts = formatRemainingParts(expiresAtMs, chat.nowMs);
    if (parts.mode === 'soon') return t('chat.expiresSoon');
    if (parts.mode === 'min') return t('chat.expiresInMin', { min: parts.minutes });
    return t('chat.expiresInHrMin', { hr: parts.hours, min: parts.minutes });
  }

  function formatCallPillLabel(call: ActiveCallRecord): { label: string; missed: boolean } {
    const isVideo = call.kind === 'video';
    const base = isVideo ? t('calls.videoCall') : t('calls.voiceCall');
    if (call.status === 'missed') {
      return {
        label: isVideo ? t('calls.inlineMissedVideo') : t('calls.inlineMissedVoice'),
        missed: true,
      };
    }
    if (call.status === 'declined') {
      return { label: `${base} · ${t('calls.logDeclined')}`, missed: true };
    }
    if (call.status === 'failed') {
      return { label: `${base} · ${t('calls.logFailed')}`, missed: true };
    }
    if (call.status === 'ringing') {
      const mine = call.caller_id === me.id;
      return {
        label: `${base} · ${mine ? t('calls.ringingOut') : t('calls.incomingVoice')}`,
        missed: false,
      };
    }
    const duration = formatCallDuration(call.answered_at, call.ended_at);
    return {
      label: duration ? `${base} · ${duration}` : base,
      missed: false,
    };
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || chat.sending) return;
    const ok = await chat.sendText(draft, replyTo?.id ?? null);
    if (ok) {
      setDraft('');
      setReplyTo(null);
      requestAnimationFrame(() => scrollToBottom('smooth'));
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || chat.sending) return;

    const check = validateMediaFileSize(file.size);
    if (!check.ok) {
      chat.setError(
        check.reason === 'too_large' ? t('chat.fileTooLarge') : t('chat.fileEmpty')
      );
      return;
    }

    const ok = await chat.sendMedia(file, draft, replyTo?.id ?? null);
    if (ok) {
      setDraft('');
      setReplyTo(null);
      requestAnimationFrame(() => scrollToBottom('smooth'));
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
          if (ok) {
            setReplyTo(null);
            requestAnimationFrame(() => scrollToBottom('smooth'));
          }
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

  const messagesById = useMemo(
    () => new Map(chat.messages.map((m) => [m.id, m])),
    [chat.messages]
  );

  const hasMissedCalls = useMemo(
    () => calls.some((c) => c.status === 'missed' && c.caller_id !== me.id),
    [calls, me.id]
  );

  const canSend = chat.keysUnlocked && chat.hasPartnerKey && !chat.sending;
  const themeClass = getChatThemeClass(chatTheme);
  const partnerName = partner.display_name || t('chat.title');

  return (
    <section
      className={`chat-shell ${themeClass} animate-fade-in`}
      aria-label={t('chat.title')}
    >
      {/* Compact sticky messenger header */}
      <header className="chat-header shrink-0 z-20 px-2 sm:px-3 py-2">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label={t('common.back')}
              className="chat-header-btn min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="relative shrink-0">
              <div
                className="chat-avatar w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold select-none"
                aria-hidden="true"
              >
                {getPartnerInitial(partnerName)}
              </div>
              {chat.partnerOnline && (
                <span
                  className="chat-presence-dot absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full"
                  aria-hidden="true"
                />
              )}
            </div>

            <div className="min-w-0 leading-tight">
              <h1 className="text-[15px] font-semibold chat-fg-text truncate">
                {partnerName}
              </h1>
              <p role="status" className="text-[11px] flex items-center gap-1.5 truncate">
                {chat.partnerTyping ? (
                  <>
                    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                      <span className="chat-typing-dot" />
                      <span className="chat-typing-dot" />
                      <span className="chat-typing-dot" />
                    </span>
                    <span className="chat-accent-text truncate">
                      {t('chat.typing', { partner: partnerName })}
                    </span>
                  </>
                ) : chat.partnerOnline ? (
                  <span className="chat-accent-text truncate">{t('chat.statusOnline')}</span>
                ) : (
                  <span className="chat-muted-text inline-flex items-center gap-1 truncate">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span className="truncate">{t('chat.statusPrivate')}</span>
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {onStartCall && (
              <>
                <button
                  type="button"
                  onClick={() => onStartCall('voice')}
                  aria-label={t('calls.startVoiceAria')}
                  className="chat-header-btn min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer"
                >
                  <Phone className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall('video')}
                  aria-label={t('calls.startVideoAria')}
                  className="chat-header-btn min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer"
                >
                  <Video className="w-[19px] h-[19px]" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setShowCallsDrawer(false);
                setShowInfoSheet(false);
                setShowThemeSheet((prev) => !prev);
              }}
              aria-label={t('chat.themePickerAria')}
              className={`chat-header-btn min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer ${
                showThemeSheet ? 'chat-header-btn-active' : ''
              }`}
            >
              <Palette className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowThemeSheet(false);
                setShowInfoSheet(false);
                setShowCallsDrawer((prev) => !prev);
                void loadCalls();
              }}
              aria-label={t('calls.historyToggleAria')}
              className={`chat-header-btn relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer ${
                showCallsDrawer ? 'chat-header-btn-active' : ''
              }`}
            >
              <History className="w-[18px] h-[18px]" />
              {hasMissedCalls && (
                <span
                  className="chat-record-dot absolute top-2 right-2"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Edge-to-edge full-bleed wallpaper conversation canvas */}
      <div
        ref={scrollRef}
        onScroll={handleCanvasScroll}
        onClick={() => {
          if (activeMsgId || pickerForId) {
            setActiveMsgId(null);
            setPickerForId(null);
          }
        }}
        className={`chat-canvas-bg ${themeClass} px-3 sm:px-5 py-3`}
      >
        <div className="max-w-3xl mx-auto flex flex-col min-h-full pb-4">
          {/* Slim centered lock + 3h disappearing pill (tappable for details) */}
          <div className="flex justify-center mb-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowThemeSheet(false);
                setShowCallsDrawer(false);
                setShowInfoSheet(true);
              }}
              className="chat-system-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors"
            >
              <Lock className="w-3 h-3 chat-accent-text shrink-0" />
              <span>{t('chat.lockPillLabel')}</span>
              <ChevronRight className="w-3 h-3 shrink-0" />
            </button>
          </div>

          {!chat.keysUnlocked ? (
            <div className="flex-1 flex items-center justify-center py-8">
              <div className="chat-sheet-surface max-w-sm w-full rounded-3xl p-6 text-center space-y-3">
                <div className="chat-avatar w-12 h-12 rounded-full flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5 chat-accent-text" />
                </div>
                <h2 className="text-base font-semibold chat-fg-text">
                  {t('chat.lockedTitle')}
                </h2>
                <p className="text-xs chat-muted-text leading-relaxed break-words">
                  {t('chat.lockedBody')}
                </p>
                <button
                  type="button"
                  onClick={onOpenSecurity}
                  className="chat-send-btn w-full min-h-[44px] rounded-full px-5 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {t('chat.openSecurity')}
                </button>
              </div>
            </div>
          ) : (
            <>
              {!chat.hasPartnerKey && !chat.loading && (
                <div className="chat-system-pill mx-auto max-w-md rounded-2xl px-3.5 py-2 text-xs text-center mb-3 break-words">
                  {t('chat.partnerNoKey', { partner: partnerName })}
                </div>
              )}

              {chat.error && (
                <div
                  role="alert"
                  className="chat-danger-surface mx-auto max-w-md w-full rounded-2xl px-3.5 py-2 text-xs flex items-center justify-between gap-2 mb-3"
                >
                  <span className="break-words">{chat.error}</span>
                  <button
                    type="button"
                    aria-label={t('common.close')}
                    onClick={() => chat.setError(null)}
                    className="p-1 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {chat.loading ? (
                <div className="flex-1 flex items-center justify-center py-12">
                  <p className="chat-system-pill px-4 py-1.5 rounded-full text-xs">
                    {t('common.loading')}
                  </p>
                </div>
              ) : timeline.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-12">
                  <div className="chat-system-pill max-w-xs rounded-2xl px-4 py-3 text-center text-xs leading-relaxed break-words">
                    {t('chat.empty')}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col flex-1 justify-end">
                  {timeline.map((item, idx) => {
                    if (item.type === 'call') {
                      const { call } = item;
                      const mine = call.caller_id === me.id;
                      const isVideo = call.kind === 'video';
                      const { label, missed } = formatCallPillLabel(call);
                      const CallIcon = missed
                        ? PhoneMissed
                        : isVideo
                          ? Video
                          : mine
                            ? PhoneOutgoing
                            : PhoneIncoming;
                      const timeStr = formatShortTime(call.started_at, locale);

                      return (
                        <div key={item.id} className="flex justify-center my-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowCallsDrawer(true);
                              void loadCalls();
                            }}
                            className={`chat-call-pill ${
                              missed ? 'chat-call-pill-missed' : ''
                            } inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs cursor-pointer`}
                          >
                            <CallIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                missed ? 'chat-call-icon-missed' : 'chat-call-icon-normal'
                              }`}
                            />
                            <span className="font-medium">{label}</span>
                            {timeStr && (
                              <span className="text-[10px] chat-muted-text tabular-nums">
                                {timeStr}
                              </span>
                            )}
                          </button>
                        </div>
                      );
                    }

                    const msg = item.message;
                    const mine = msg.senderId === me.id;
                    const prev = idx > 0 ? timeline[idx - 1] : null;
                    const next = idx < timeline.length - 1 ? timeline[idx + 1] : null;

                    const sameAsPrev =
                      prev?.type === 'message' &&
                      prev.message.senderId === msg.senderId &&
                      item.sortMs - prev.sortMs < GROUP_WINDOW_MS;
                    const sameAsNext =
                      next?.type === 'message' &&
                      next.message.senderId === msg.senderId &&
                      next.sortMs - item.sortMs < GROUP_WINDOW_MS;

                    const isLastInGroup = !sameAsNext;
                    const parent = msg.replyTo ? messagesById.get(msg.replyTo) : null;
                    const msgReactions = chat.reactionsByMessage.get(msg.id) ?? [];
                    const actionsOpen = activeMsgId === msg.id || pickerForId === msg.id;
                    const pickerOpen = pickerForId === msg.id;
                    const isMediaMessage =
                      msg.kind === 'image' ||
                      msg.kind === 'video' ||
                      msg.kind === 'audio' ||
                      msg.kind === 'file';
                    const isMediaOnly = isMediaMessage && !msg.text && !msg.replyTo;
                    const sentTime = formatShortTime(msg.createdAt, locale);

                    const cornerClasses = mine
                      ? isLastInGroup
                        ? 'rounded-2xl rounded-br-sm'
                        : sameAsPrev
                          ? 'rounded-2xl rounded-r-md'
                          : 'rounded-2xl rounded-br-md'
                      : isLastInGroup
                        ? 'rounded-2xl rounded-bl-sm'
                        : sameAsPrev
                          ? 'rounded-2xl rounded-l-md'
                          : 'rounded-2xl rounded-bl-md';

                    return (
                      <article
                        key={item.id}
                        className={`chat-row flex flex-col ${
                          mine ? 'items-end' : 'items-start'
                        } ${sameAsPrev ? 'mt-1' : 'mt-3'}`}
                      >
                        <div
                          className={`flex items-end gap-1.5 max-w-full ${
                            mine ? 'flex-row-reverse' : 'flex-row'
                          }`}
                        >
                          <SwipeableMessageBubble
                            mine={mine}
                            onReply={() => {
                              setReplyTo(msg);
                              setActiveMsgId(null);
                              setPickerForId(null);
                              textareaRef.current?.focus();
                            }}
                            onLongPress={() => {
                              setActiveMsgId(msg.id);
                              setPickerForId(msg.id);
                            }}
                          >
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMsgId((prevId) => (prevId === msg.id ? null : msg.id));
                                if (pickerForId && pickerForId !== msg.id) {
                                  setPickerForId(null);
                                }
                              }}
                              className={`max-w-[82vw] sm:max-w-[70%] ${cornerClasses} ${
                                mine ? 'chat-bubble-sent' : 'chat-bubble-recv'
                              } ${
                                isLastInGroup
                                  ? mine
                                    ? 'chat-bubble-sent-tail'
                                    : 'chat-bubble-recv-tail'
                                  : ''
                              } ${isMediaOnly ? 'p-1.5' : 'px-3 py-2'} cursor-pointer select-text`}
                            >
                              {msg.replyTo && (
                                <div className="chat-reply-quote rounded-lg px-2.5 py-1 mb-1.5 text-[11px] break-words">
                                  {parent?.text ||
                                    parent?.attachmentMeta?.filename ||
                                    t('chat.replyMissing')}
                                </div>
                              )}

                              {msg.decryptFailed ? (
                                <p className="text-sm leading-relaxed break-words">
                                  {t('chat.decryptError')}
                                </p>
                              ) : (
                                <>
                                  {isMediaMessage && msg.attachmentMeta && (
                                    <div className={msg.text ? 'mb-1.5' : ''}>
                                      <ChatMediaView
                                        kind={msg.kind}
                                        attachmentMeta={msg.attachmentMeta}
                                        attachmentRow={msg.attachmentRow}
                                        expiresAtMs={msg.expiresAtMs}
                                        nowMs={chat.nowMs}
                                      />
                                    </div>
                                  )}
                                  {isMediaMessage && !msg.attachmentMeta && (
                                    <div className="chat-voice-player rounded-xl px-3 py-2 text-xs chat-muted-text mb-1">
                                      {t('chat.mediaExpired')}
                                    </div>
                                  )}
                                  {msg.text && (
                                    <p className="text-[15px] leading-snug whitespace-pre-wrap break-words">
                                      {msg.text}
                                    </p>
                                  )}
                                </>
                              )}

                              <div
                                className={`flex items-center justify-end gap-1 mt-1 text-[10px] leading-none tabular-nums ${
                                  isMediaOnly ? 'px-1.5 pb-0.5' : ''
                                } ${mine ? 'chat-bubble-meta-sent' : 'chat-bubble-meta-recv'}`}
                              >
                                <span>{formatExpiry(msg.expiresAtMs)}</span>
                                {sentTime && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{sentTime}</span>
                                  </>
                                )}
                                {mine && (
                                  <span
                                    className={`inline-flex items-center ml-0.5 ${
                                      msg.readAt ? 'chat-tick-read' : ''
                                    }`}
                                    title={msg.readAt ? t('chat.read') : t('chat.sent')}
                                  >
                                    {msg.readAt ? (
                                      <>
                                        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span className="sr-only">{t('chat.read')}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span className="sr-only">{t('chat.sent')}</span>
                                      </>
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          </SwipeableMessageBubble>

                          {/* Subtle hover / tap / keyboard-accessible action strip */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`chat-row-actions ${
                              actionsOpen ? 'chat-row-actions-open' : ''
                            } flex items-center gap-0.5 shrink-0 mb-0.5`}
                          >
                            <button
                              type="button"
                              aria-label={t('chat.reply')}
                              onClick={() => {
                                setReplyTo(msg);
                                setActiveMsgId(null);
                                setPickerForId(null);
                                textareaRef.current?.focus();
                              }}
                              className="chat-header-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('chat.reactAria')}
                              onClick={() =>
                                setPickerForId(pickerOpen ? null : msg.id)
                              }
                              className="chat-header-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                            >
                              <SmilePlus className="w-3.5 h-3.5" />
                            </button>
                            {msg.text && !msg.decryptFailed && (
                              <button
                                type="button"
                                aria-label={t('chat.copyAria')}
                                onClick={() => {
                                  if (navigator.clipboard?.writeText && msg.text) {
                                    void navigator.clipboard.writeText(msg.text).catch(() => {});
                                  }
                                  setActiveMsgId(null);
                                  setPickerForId(null);
                                }}
                                className="chat-header-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Quick-reaction emoji popover */}
                        {pickerOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="chat-action-strip inline-flex items-center gap-0.5 mt-1.5 px-1.5 py-1 rounded-full animate-fade-in"
                          >
                            {CHAT_REACTION_EMOJIS.map((emoji) => {
                              const existing = msgReactions.find((r) => r.emoji === emoji);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => {
                                    setPickerForId(null);
                                    setActiveMsgId(null);
                                    void chat.toggleReaction(
                                      msg.id,
                                      emoji,
                                      Boolean(existing?.reactedByMe)
                                    );
                                  }}
                                  className="w-9 h-9 rounded-full hover:opacity-90 text-lg flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                                >
                                  {emoji}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Existing reactions tucked snugly along the bottom bubble edge */}
                        {msgReactions.length > 0 && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`relative z-10 flex flex-wrap gap-1 -mt-2 ${
                              mine ? 'mr-2 justify-end' : 'ml-2 justify-start'
                            }`}
                          >
                            {msgReactions.map((rxn) => (
                              <button
                                key={rxn.emoji}
                                type="button"
                                onClick={() =>
                                  void chat.toggleReaction(
                                    msg.id,
                                    rxn.emoji,
                                    rxn.reactedByMe
                                  )
                                }
                                className={`chat-rxn-chip ${
                                  rxn.reactedByMe ? 'chat-rxn-chip-active' : ''
                                } min-h-[24px] px-2 rounded-full text-[11px] inline-flex items-center gap-1 cursor-pointer`}
                              >
                                <span>{rxn.emoji}</span>
                                {rxn.count > 1 && (
                                  <span className="tabular-nums">{rxn.count}</span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}

                  {chat.partnerTyping && (
                    <div className="flex justify-start mt-3">
                      <div className="chat-bubble-recv chat-bubble-recv-tail rounded-2xl rounded-bl-sm px-3.5 py-2.5 inline-flex items-center gap-1">
                        <span className="chat-typing-dot" />
                        <span className="chat-typing-dot" />
                        <span className="chat-typing-dot" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Jump-to-latest pill with unread count when scrolled away */}
      {showScrollFab && chat.keysUnlocked && (
        <div className="fixed inset-x-0 bottom-20 z-20 flex justify-center pointer-events-none px-4">
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            aria-label={t('chat.scrollBottomAria')}
            className="chat-jump-pill pointer-events-auto min-h-[38px] px-3.5 py-1.5 rounded-full inline-flex items-center gap-2 text-xs font-medium cursor-pointer tactile-press"
          >
            <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('chat.jumpToLatest')}</span>
            {unreadCount > 0 && (
              <span className="chat-jump-badge min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums inline-flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Sticky bottom pill composer bar */}
      {chat.keysUnlocked && (
        <form onSubmit={handleSend} className="chat-composer-bar shrink-0 z-20 px-2.5 sm:px-4 pt-2">
          <div className="max-w-3xl mx-auto space-y-1.5">
            {replyTo && (
              <div className="chat-composer-pill flex items-center justify-between gap-2 rounded-2xl px-3 py-1.5">
                <div className="chat-reply-quote pl-2.5 py-0.5 min-w-0 flex-1 rounded-r-md">
                  <p className="text-[11px] font-medium chat-accent-text">
                    {t('chat.replyingTo')}
                  </p>
                  <p className="text-xs chat-muted-text truncate">
                    {replyTo.text ||
                      replyTo.attachmentMeta?.filename ||
                      t('chat.replyMissing')}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t('chat.cancelReply')}
                  onClick={() => setReplyTo(null)}
                  className="chat-header-btn w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {chat.uploadingMedia && (
              <p role="status" className="text-[11px] chat-accent-text px-2">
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

            {recording ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={t('chat.cancelVoiceAria')}
                  onClick={() => stopVoiceRecording(false)}
                  className="chat-composer-btn min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="chat-composer-pill flex-1 min-h-[44px] rounded-full px-4 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm chat-fg-text">
                    <span className="chat-record-dot shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {t('chat.recordingVoice', { sec: recordSec })}
                    </span>
                  </span>
                  <span className="text-xs chat-muted-text tabular-nums shrink-0">
                    {formatDuration(recordSec)}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={t('chat.stopVoiceAria')}
                  onClick={() => stopVoiceRecording(true)}
                  className="chat-send-btn min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              </div>
            ) : (
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  disabled={!canSend}
                  aria-label={t('chat.attachAria')}
                  onClick={() => fileInputRef.current?.click()}
                  className="chat-composer-btn min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Paperclip className="w-[18px] h-[18px]" />
                </button>

                <div className="chat-composer-pill flex-1 rounded-[24px] px-4 py-2.5 flex items-end">
                  <textarea
                    ref={textareaRef}
                    rows={1}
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
                    className="w-full bg-transparent text-base leading-snug chat-fg-text placeholder:opacity-60 focus:outline-none resize-none max-h-[120px] break-words"
                  />
                </div>

                {draft.trim().length > 0 ? (
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label={t('chat.sendAria')}
                    className="chat-send-btn min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-[18px] h-[18px] -translate-x-[1px]" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canSend}
                    aria-label={t('chat.recordVoiceAria')}
                    onClick={() => void startVoiceRecording()}
                    className="chat-composer-btn min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="w-[18px] h-[18px]" />
                  </button>
                )}
              </div>
            )}
          </div>
        </form>
      )}

      {/* Theme & Wallpaper Picker Sheet */}
      {showThemeSheet && (
        <div
          className="chat-sheet-backdrop fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowThemeSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('chat.themePickerTitle')}
            onClick={(e) => e.stopPropagation()}
            className="chat-sheet-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 chat-accent-text" />
                <h2 className="text-base font-semibold chat-fg-text">
                  {t('chat.themePickerTitle')}
                </h2>
              </div>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setShowThemeSheet(false)}
                className="chat-header-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {CHAT_THEMES.map((item) => {
                const selected = chatTheme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTheme(item.id)}
                    aria-pressed={selected}
                    className={`${item.className} rounded-2xl border overflow-hidden text-left cursor-pointer transition-transform active:scale-95 ${
                      selected ? 'chat-swatch-selected' : 'chat-divider-line'
                    }`}
                  >
                    <div className="chat-wallpaper-surface h-20 p-2.5 flex flex-col justify-between">
                      <div className="chat-swatch-mini-recv h-3.5 w-3/4 rounded-full rounded-bl-sm" />
                      <div className="flex justify-end">
                        <div className="chat-swatch-mini-sent h-3.5 w-2/3 rounded-full rounded-br-sm" />
                      </div>
                    </div>
                    <div className="px-2.5 py-2 flex items-center justify-between gap-1 text-xs font-medium chat-fg-text">
                      <span className="truncate">{t(item.labelKey)}</span>
                      {selected && <Check className="w-3.5 h-3.5 chat-accent-text shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Calls History Drawer */}
      {showCallsDrawer && (
        <div
          className="chat-sheet-backdrop fixed inset-0 z-40 flex items-end sm:items-stretch sm:justify-end"
          onClick={() => setShowCallsDrawer(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t('calls.historyTitle')}
            onClick={(e) => e.stopPropagation()}
            className="chat-sheet-surface w-full sm:max-w-sm max-h-[82dvh] sm:max-h-full rounded-t-3xl sm:rounded-none sm:rounded-l-3xl p-5 flex flex-col gap-4 overflow-y-auto animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 chat-accent-text" />
                <h2 className="text-base font-semibold chat-fg-text">
                  {t('calls.historyTitle')}
                </h2>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void loadCalls()}
                  aria-label={t('chat.purgeNow')}
                  className="chat-header-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={t('common.close')}
                  onClick={() => setShowCallsDrawer(false)}
                  className="chat-header-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <CallHistoryCard
              calls={calls}
              myUserId={me.id}
              nowMs={callsNowMs}
              onStartCall={
                onStartCall
                  ? (kind) => {
                      setShowCallsDrawer(false);
                      onStartCall(kind);
                    }
                  : undefined
              }
            />
          </aside>
        </div>
      )}

      {/* E2EE & Disappearing Timer Info Sheet */}
      {showInfoSheet && (
        <div
          className="chat-sheet-backdrop fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowInfoSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('chat.privacySheetTitle')}
            onClick={(e) => e.stopPropagation()}
            className="chat-sheet-surface w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-5 space-y-4 animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 chat-accent-text" />
                <h2 className="text-base font-semibold chat-fg-text">
                  {t('chat.privacySheetTitle')}
                </h2>
              </div>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setShowInfoSheet(false)}
                className="chat-header-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs chat-muted-text leading-relaxed">
              <p className="break-words">{t('chat.ruleNotice')}</p>
              <p className="break-words">{t('chat.mediaNotice')}</p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  handleFullRefresh();
                  setShowInfoSheet(false);
                }}
                className="chat-composer-btn flex-1 min-h-[44px] rounded-full px-4 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('chat.purgeNow')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowInfoSheet(false);
                  onOpenSecurity();
                }}
                className="chat-send-btn flex-1 min-h-[44px] rounded-full px-4 text-xs font-semibold cursor-pointer"
              >
                {t('chat.openSecurity')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
