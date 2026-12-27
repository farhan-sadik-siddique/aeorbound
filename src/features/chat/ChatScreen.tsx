import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Lock,
  RefreshCw,
  Reply,
  Send,
  SmilePlus,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import {
  CHAT_MAX_TEXT_LENGTH,
  CHAT_REACTION_EMOJIS,
  formatRemainingParts,
  type DecryptedChatMessage,
} from './chatTypes';
import { useDisappearingChat } from './useDisappearingChat';

interface ChatScreenProps {
  coupleId: string;
  me: Profile;
  partner: Profile;
  onBack: () => void;
  onOpenSecurity: () => void;
}

export function ChatScreen({
  coupleId,
  me,
  partner,
  onBack,
  onOpenSecurity,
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
        <button
          type="button"
          onClick={() => void chat.refresh()}
          aria-label={t('chat.purgeNow')}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </header>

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
                          {parent?.text ?? t('chat.replyMissing')}
                        </div>
                      )}

                      <p className="text-sm leading-relaxed break-words">
                        {msg.decryptFailed ? t('chat.decryptError') : msg.text}
                      </p>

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
                    {replyTo.text ?? t('chat.replyMissing')}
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

            <div className="flex items-end gap-2">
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
          </form>
        </>
      )}
    </section>
  );
}
