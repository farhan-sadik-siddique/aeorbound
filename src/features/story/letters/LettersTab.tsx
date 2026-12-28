import { useEffect, useRef, useState } from 'react';
import { Lock, Mail, Plus, X, Clock, ArrowRight, Unlock } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { countdownTo, getTodayIsoInTimezone, padTwo } from '../../../lib/dates';
import { useNowMs } from '../../../lib/ticker';
import { useI18n } from '../../../i18n';
import { recordEvent } from '../../../lib/events';
import {
  activeKeySession,
  decryptLetter,
  encryptLetterDualCopy,
  fetchPartnerPublicKey,
  type LetterKeyEnvelope,
} from '../../../lib/crypto';
import type { Profile, SealedEnvelope, SealedLetterFull } from '../../../types';
import type { Json } from '../../../types/database';

interface LetterRowWithCrypto extends Omit<SealedLetterFull, 'title' | 'body'> {
  title: string | null;
  body: string | null;
  encrypted?: boolean;
  ciphertext?: string | null;
  nonce?: string | null;
  enc_version?: number | null;
  recipient_envelope?: Json | null;
  sender_envelope?: Json | null;
}

interface LettersTabProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
}

export function LettersTab({
  coupleId,
  coupleTimezone,
  todayIso,
  me,
  partner,
}: LettersTabProps) {
  const { t, formatDate } = useI18n();
  const [envelopes, setEnvelopes] = useState<SealedEnvelope[]>([]);
  const [unlockedLetters, setUnlockedLetters] = useState<LetterRowWithCrypto[]>([]);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [unlockDate, setUnlockDate] = useState(() => getTodayIsoInTimezone(coupleTimezone));
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState<SealedLetterFull | null>(null);
  const [letterNotice, setLetterNotice] = useState<string | null>(null);

  useEffect(() => {
    void loadLetters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, coupleTimezone, todayIso]);

  async function loadLetters() {
    const [envRes, fullRes] = await Promise.all([
      supabase.rpc('get_sealed_letter_envelopes'),
      supabase
        .from('sealed_letters')
        .select('*')
        .eq('couple_id', coupleId)
        .order('unlock_date', { ascending: false }),
    ]);

    if (envRes.data) setEnvelopes(envRes.data as SealedEnvelope[]);
    if (fullRes.data) setUnlockedLetters(fullRes.data as LetterRowWithCrypto[]);
  }

  async function handleLockLetter(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim() || !unlockDate) return;
    setSaving(true);
    setLetterNotice(null);

    const keys = activeKeySession.getKeys();
    let partnerPublicKey: JsonWebKey | null = null;
    if (keys && partner) {
      try {
        const partnerInfo = await fetchPartnerPublicKey();
        partnerPublicKey = partnerInfo?.public_key ?? null;
      } catch {
        partnerPublicKey = null;
      }
    }

    let insertError: string | null = null;
    if (keys && partner && partnerPublicKey) {
      const letterId = crypto.randomUUID();
      const enc = await encryptLetterDualCopy(
        { title: title.trim(), body: body.trim() },
        {
          letterId,
          senderId: me.id,
          recipientId: partner.id,
          unlockDate,
          senderPublicJwk: keys.identityPublicJwk,
          recipientPublicJwk: partnerPublicKey,
        }
      );
      const { error } = await supabase.from('sealed_letters').insert({
        id: letterId,
        couple_id: coupleId,
        sender_id: me.id,
        title: null,
        body: null,
        unlock_date: unlockDate,
        ciphertext: enc.ciphertext,
        nonce: enc.nonce,
        enc_version: enc.enc_version,
        encrypted: true,
        recipient_envelope: enc.recipient_envelope as unknown as Json,
        sender_envelope: enc.sender_envelope as unknown as Json,
      });
      insertError = error?.message ?? null;
    } else {
      const { error } = await supabase.from('sealed_letters').insert({
        couple_id: coupleId,
        sender_id: me.id,
        title: title.trim(),
        body: body.trim(),
        unlock_date: unlockDate,
      });
      insertError = error?.message ?? null;
    }

    setSaving(false);
    if (!insertError) {
      void recordEvent('letter_locked', { unlock_date: unlockDate });
      setTitle('');
      setBody('');
      setComposing(false);
      await loadLetters();
    } else {
      setLetterNotice(insertError);
    }
  }

  async function handleOpenLetter(full: LetterRowWithCrypto, recordOpen: boolean) {
    setLetterNotice(null);
    if (!full.encrypted) {
      setReading({
        id: full.id,
        couple_id: full.couple_id,
        sender_id: full.sender_id,
        title: full.title ?? 'Letter',
        body: full.body ?? '',
        unlock_date: full.unlock_date,
        created_at: full.created_at,
      });
      if (recordOpen) void recordEvent('letter_opened', {});
      return;
    }

    const keys = activeKeySession.getKeys();
    if (!keys) {
      setLetterNotice('This letter is encrypted. Unlock your keys in Us to read it.');
      return;
    }
    if (!full.ciphertext || !full.nonce || !full.enc_version || !full.recipient_envelope || !full.sender_envelope) {
      setLetterNotice('Encrypted letter payload is incomplete.');
      return;
    }
    const role: 'sender' | 'recipient' = full.sender_id === me.id ? 'sender' : 'recipient';
    const recipientId = role === 'sender' ? partner?.id ?? '' : me.id;
    try {
      const pt = await decryptLetter(
        {
          ciphertext: full.ciphertext,
          nonce: full.nonce,
          enc_version: full.enc_version,
          recipient_envelope: full.recipient_envelope as unknown as LetterKeyEnvelope,
          sender_envelope: full.sender_envelope as unknown as LetterKeyEnvelope,
        },
        keys.identityPrivateKey,
        role,
        {
          letterId: full.id,
          senderId: full.sender_id,
          recipientId,
          unlockDate: full.unlock_date,
        }
      );
      setReading({
        id: full.id,
        couple_id: full.couple_id,
        sender_id: full.sender_id,
        title: pt.title,
        body: pt.body,
        unlock_date: full.unlock_date,
        created_at: full.created_at,
      });
      if (recordOpen) void recordEvent('letter_opened', {});
    } catch {
      setLetterNotice('Could not decrypt this letter with the unlocked key.');
    }
  }

  const nowMs = useNowMs();
  const unlockedRefreshRef = useRef<string>('');

  const fullById = new Map(unlockedLetters.map((l) => [l.id, l]));
  const incomingLocked = envelopes.filter((e) => e.sender_id !== me.id && !e.is_unlocked);
  const incomingUnlocked = envelopes.filter((e) => e.sender_id !== me.id && e.is_unlocked);
  const mySent = envelopes.filter((e) => e.sender_id === me.id);

  const reachedLockedIds = incomingLocked
    .filter((env) => countdownTo(env.unlock_date, nowMs, coupleTimezone).reached)
    .map((env) => env.id)
    .sort()
    .join(',');

  useEffect(() => {
    if (!reachedLockedIds || unlockedRefreshRef.current === reachedLockedIds) {
      return;
    }
    unlockedRefreshRef.current = reachedLockedIds;
    void loadLetters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reachedLockedIds]);

  return (
    <div className="space-y-5 pb-8">
      {letterNotice && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {letterNotice}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-semibold text-fg">{t('letters.title')}</h2>
          <p className="text-xs text-muted">
            {t('letters.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!composing) setUnlockDate(getTodayIsoInTimezone(coupleTimezone));
            setComposing((v) => !v);
          }}
          className="min-h-[44px] btn-primary rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> {t('letters.lockButton')}
        </button>
      </div>

      {composing && (
        <form
          onSubmit={handleLockLetter}
          className="surface-card rounded-2xl p-5 space-y-3.5 animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <p className="font-display text-xl text-fg">
              Write for {partner?.display_name || 'your partner'}
            </p>
            <button
              type="button"
              onClick={() => setComposing(false)}
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted hover:text-fg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (for example, Open on your birthday)"
            className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent"
          />
          <div>
            <label className="block text-xs text-muted mb-1">
              Unlock date
            </label>
            <input
              type="date"
              required
              value={unlockDate}
              onChange={(e) => setUnlockDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg focus:border-accent"
            />
          </div>
          <textarea
            rows={5}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your letter here"
            className="w-full rounded-xl bg-page border border-line p-3.5 text-base text-fg placeholder:text-muted focus:border-accent"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[44px] btn-primary rounded-xl py-3 text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? t('letters.locking') : t('letters.lockUntil')}
          </button>
        </form>
      )}

      {/* Waiting to unlock */}
      {incomingLocked.length > 0 && (
        <section className="space-y-2.5">
          <p className="text-xs font-medium text-muted">
            {t('letters.waitingForDate')}
          </p>
          {incomingLocked.map((env) => {
            const cd = countdownTo(env.unlock_date, nowMs, coupleTimezone);
            return (
              <div
                key={env.id}
                className="surface-card rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 border-dashed"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-full bg-accent-alt border border-line flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-fg" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-lg sm:text-xl text-fg truncate">{env.title}</p>
                    <p className="text-xs text-muted break-words">
                      From {partner?.display_name || 'your partner'} &middot; unlocks {env.unlock_date}
                    </p>
                  </div>
                </div>
                <span
                  role="timer"
                  aria-live="off"
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-raised border border-line text-accent shrink-0 flex items-center gap-1 tabular-nums"
                >
                  <Clock className="w-3 h-3 shrink-0" />
                  {cd.reached
                    ? t('letters.unlocking')
                    : `${cd.days}d ${padTwo(cd.hours)}h ${padTwo(cd.minutes)}m ${padTwo(cd.seconds)}s`}
                </span>
              </div>
            );
          })}
        </section>
      )}

      {/* Unlocked letters for you */}
      <section className="space-y-2.5">
        <p className="text-xs font-medium text-muted">
          {t('letters.unlockedForYou')}
        </p>
        {incomingUnlocked.length === 0 ? (
          <div className="surface-card border-dashed rounded-2xl px-5 py-7 text-center text-xs text-muted space-y-2">
            <div className="mx-auto w-11 h-11 rounded-full bg-raised border border-line flex items-center justify-center text-accent">
              <Mail className="w-5 h-5" />
            </div>
            <p className="break-words">
              No unlocked letters from {partner?.display_name || 'your partner'} yet.
            </p>
          </div>
        ) : (
          incomingUnlocked.map((env) => {
            const full = fullById.get(env.id);
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => {
                  if (!full) return;
                  void handleOpenLetter(full, true);
                }}
                className="w-full text-left surface-card rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:border-accent tactile-press cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full emblem-ring flex items-center justify-center shrink-0">
                    <Unlock className="w-4 h-4 text-accent" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-lg sm:text-xl text-fg truncate">{env.title}</p>
                    <p className="text-xs text-muted break-words">
                      Unlocked {env.unlock_date} &middot; Tap to read
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-accent shrink-0" />
              </button>
            );
          })
        )}
      </section>

      {/* Letters you wrote */}
      {mySent.length > 0 && (
        <section className="space-y-2.5">
          <p className="text-xs font-medium text-muted">
            {t('letters.lettersYouWrote')}
          </p>
          {mySent.map((env) => {
            const full = fullById.get(env.id);
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => full && void handleOpenLetter(full, false)}
                className="w-full min-h-[44px] text-left rounded-2xl bg-surface border border-line p-3.5 flex items-center justify-between gap-3 hover:border-accent tactile-press cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg truncate">{env.title}</p>
                  <p className="text-xs text-muted break-words">
                    {env.is_unlocked ? 'Unlocked' : t('letters.lockedUntil', { date: formatDate(env.unlock_date) })}
                  </p>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-raised border border-line text-accent shrink-0">
                  {env.is_unlocked ? 'Opened' : 'Locked'}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* Letter Reading Modal */}
      {reading && (
        <div className="fixed inset-0 z-50 bg-page/90 flex items-center justify-center p-4">
          <div className="w-full max-w-lg surface-card rounded-2xl p-6 sm:p-8 max-h-[85vh] overflow-y-auto animate-fade-in">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="min-w-0">
                <p className="text-xs text-accent">
                  {reading.sender_id === me.id
                    ? t('letters.writtenByYou')
                    : `From ${partner?.display_name || 'your partner'}`}
                </p>
                <h3 className="font-display text-3xl text-fg font-semibold mt-0.5">
                  {reading.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReading(null)}
                aria-label="Close"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-fg cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="border-t border-line pt-5 text-sm leading-relaxed text-fg whitespace-pre-wrap">
              {reading.body}
            </div>
            <p className="mt-6 text-xs text-muted text-right">
              Unlock date: {reading.unlock_date}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
