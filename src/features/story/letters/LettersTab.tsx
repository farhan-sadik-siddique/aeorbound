import { useEffect, useRef, useState } from 'react';
import { Lock, Mail, Plus, X, Clock, ArrowRight, Unlock } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { countdownTo, getTodayIsoInTimezone, padTwo } from '../../../lib/dates';
import { useNowMs } from '../../../lib/ticker';
import { recordEvent } from '../../../lib/events';
import type { Profile, SealedEnvelope, SealedLetterFull } from '../../../types';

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
  const [envelopes, setEnvelopes] = useState<SealedEnvelope[]>([]);
  const [unlockedLetters, setUnlockedLetters] = useState<SealedLetterFull[]>([]);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [unlockDate, setUnlockDate] = useState(() => getTodayIsoInTimezone(coupleTimezone));
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState<SealedLetterFull | null>(null);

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
    if (fullRes.data) setUnlockedLetters(fullRes.data as SealedLetterFull[]);
  }

  async function handleLockLetter(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim() || !unlockDate) return;
    setSaving(true);
    const { error } = await supabase.from('sealed_letters').insert({
      couple_id: coupleId,
      sender_id: me.id,
      title: title.trim(),
      body: body.trim(),
      unlock_date: unlockDate,
    });
    setSaving(false);
    if (!error) {
      void recordEvent('letter_locked', { unlock_date: unlockDate });
      setTitle('');
      setBody('');
      setComposing(false);
      await loadLetters();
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
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-semibold text-fg">Letters</h2>
          <p className="text-xs text-muted">
            Time-locked in the database until the date you choose.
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
          <Plus className="w-4 h-4" /> Lock letter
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
            {saving ? 'Locking...' : 'Lock until date'}
          </button>
        </form>
      )}

      {/* Waiting to unlock */}
      {incomingLocked.length > 0 && (
        <section className="space-y-2.5">
          <p className="text-xs text-muted">
            Waiting for their date
          </p>
          {incomingLocked.map((env) => {
            const cd = countdownTo(env.unlock_date, nowMs, coupleTimezone);
            return (
              <div
                key={env.id}
                className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3 border-dashed"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-accent-alt border border-line flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-fg" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-xl text-fg truncate">{env.title}</p>
                    <p className="text-xs text-muted">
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
                    ? 'Unlocking'
                    : `${cd.days}d ${padTwo(cd.hours)}h ${padTwo(cd.minutes)}m ${padTwo(cd.seconds)}s`}
                </span>
              </div>
            );
          })}
        </section>
      )}

      {/* Unlocked letters for you */}
      <section className="space-y-2.5">
        <p className="text-xs text-muted">
          Unlocked for you
        </p>
        {incomingUnlocked.length === 0 ? (
          <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
            <Mail className="w-6 h-6 text-accent mx-auto mb-2" />
            No unlocked letters from {partner?.display_name || 'your partner'} yet.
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
                  setReading(full);
                  void recordEvent('letter_opened', {});
                }}
                className="w-full text-left surface-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-accent transition duration-[var(--duration-fast)] ease-slow cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full emblem-ring flex items-center justify-center shrink-0">
                    <Unlock className="w-4 h-4 text-accent" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-xl text-fg truncate">{env.title}</p>
                    <p className="text-xs text-muted">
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
          <p className="text-xs text-muted">
            Letters you wrote
          </p>
          {mySent.map((env) => {
            const full = fullById.get(env.id);
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => full && setReading(full)}
                className="w-full min-h-[44px] text-left rounded-2xl bg-surface border border-line p-3.5 flex items-center justify-between gap-3 hover:border-accent transition duration-[var(--duration-fast)] ease-slow cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg truncate">{env.title}</p>
                  <p className="text-xs text-muted">
                    {env.is_unlocked ? 'Unlocked' : `Locked until ${env.unlock_date}`}
                  </p>
                </div>
                <span className="text-xs text-accent shrink-0">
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
                    ? 'Written by you'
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
