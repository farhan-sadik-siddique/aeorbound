import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  Battery,
  Check,
  Edit3,
  Lock,
  Radio,
  Send,
  Smile,
  Unlock,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  checkSameDayInTimezone,
  getTodayIsoInTimezone,
} from '../../lib/dates';
import { useNowMs } from '../../lib/ticker';
import { computeHoursSinceCoupleMidnight, recordEvent } from '../../lib/events';
import { useI18n } from '../../i18n';
import { DEFAULT_SPACE_TITLE, displayCoupleTitle } from '../../lib/coupleTitle';
import {
  SIGNAL_PRESETS,
  getDailyQuestionForDate,
  type SignalPreset,
} from '../../data/prompts';
import {
  PULSE_SCALE_DEFAULT,
  clampPulseScore,
  formatPartnerPulse,
  type PulseScore,
} from '../../lib/pulseScale';
import { AeorboundEmblem } from '../../ui/AeorboundEmblem';
import { ScaleTenControl } from '../../ui/ScaleTenControl';
import { SignalIcon } from '../../ui/SignalIcon';
import {
  computeAnniversaryBreakdown,
  formatLocalDateTimeInput,
  isValidIanaTimeZone,
  parseLocalDateTimeInTimeZone,
} from './anniversaryMath';
import { LivingCounter } from './LivingCounter';
import { OnThisDayCard } from './OnThisDayCard';
import { GoodnightCard } from './GoodnightCard';
import type {
  CheckIn,
  CoupleSettings,
  DailyAnswer,
  Profile,
  SparkEvent,
} from '../../types';

const LazySealedDailyQuestionCard = lazy(() =>
  import('./SealedDailyQuestionCard').then((m) => ({ default: m.SealedDailyQuestionCard }))
);

interface HomeTabProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  onDateRefresh: () => void;
  me: Profile;
  partner: Profile | null;
  settings: CoupleSettings | null;
  onSettingsUpdated: (s: CoupleSettings) => void;
  recentSparks: SparkEvent[];
  onSparkSent: (spark: SparkEvent) => void;
  cycleSummarySlot?: ReactNode;
  focusTarget?: 'check_in' | 'goodnight' | null;
  onFocusConsumed?: () => void;
  repairRevisitSlot?: ReactNode;
}

export function HomeTab({
  coupleId,
  coupleTimezone,
  todayIso,
  onDateRefresh,
  me,
  partner,
  settings,
  onSettingsUpdated,
  recentSparks,
  onSparkSent,
  cycleSummarySlot,
  focusTarget = null,
  onFocusConsumed,
  repairRevisitSlot,
}: HomeTabProps) {
  const { t } = useI18n();
  const todayPrompt = getDailyQuestionForDate(todayIso);

  // Space header editor state
  const [editingDates, setEditingDates] = useState(false);
  const [spaceTitle, setSpaceTitle] = useState(displayCoupleTitle(settings?.couple_title));
  const [anniversaryDate, setAnniversaryDate] = useState(settings?.anniversary_date || '');
  const [startedAtInput, setStartedAtInput] = useState(() =>
    formatLocalDateTimeInput(
      settings?.relationship_started_at ?? null,
      settings?.time_zone ?? coupleTimezone
    )
  );
  const [annivTimeZone, setAnnivTimeZone] = useState(settings?.time_zone ?? coupleTimezone);
  const [datesError, setDatesError] = useState<string | null>(null);
  const [savingDates, setSavingDates] = useState(false);

  // Signal sender state
  const [selectedSignal, setSelectedSignal] = useState<SignalPreset | null>(null);
  const [signalNote, setSignalNote] = useState('');
  const [sendingSignal, setSendingSignal] = useState(false);
  const [signalFeedback, setSignalFeedback] = useState('');

  // Tonight's Question (blind reveal)
  const [myAnswer, setMyAnswer] = useState('');
  const [answers, setAnswers] = useState<DailyAnswer[]>([]);
  const [partnerAnswered, setPartnerAnswered] = useState(false);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [answerNotice, setAnswerNotice] = useState<string | null>(null);
  const preserveDraftForDateRef = useRef<string | null>(null);

  // Daily pulse check-in (1 to 10 scale)
  const [mood, setMood] = useState<PulseScore>(PULSE_SCALE_DEFAULT);
  const [energy, setEnergy] = useState<PulseScore>(PULSE_SCALE_DEFAULT);
  const [battery, setBattery] = useState<PulseScore>(PULSE_SCALE_DEFAULT);
  const [partnerCheckin, setPartnerCheckin] = useState<CheckIn | null>(null);
  const [checkinSaved, setCheckinSaved] = useState(false);

  useEffect(() => {
    setSpaceTitle(displayCoupleTitle(settings?.couple_title));
    setAnniversaryDate(settings?.anniversary_date || '');
    const tz = settings?.time_zone ?? coupleTimezone;
    setAnnivTimeZone(tz);
    setStartedAtInput(formatLocalDateTimeInput(settings?.relationship_started_at ?? null, tz));
  }, [settings, coupleTimezone]);

  const shownPromptRef = useRef<string | null>(null);
  useEffect(() => {
    if (shownPromptRef.current === todayIso) return;
    shownPromptRef.current = todayIso;
    void recordEvent('daily_question_shown', { prompt_id: `daily_${todayIso}` });
  }, [todayIso]);

  useEffect(() => {
    void loadDailyState(todayIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, todayIso, partner?.id]);

  useEffect(() => {
    if (!focusTarget) return;
    const targetId = focusTarget === 'check_in' ? 'home-pulse-section' : 'home-goodnight-section';
    const el = document.getElementById(targetId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    onFocusConsumed?.();
  }, [focusTarget, onFocusConsumed]);

  async function loadDailyState(dateIso: string) {
    const [ansRes, partnerFlagRes, checkinsRes] = await Promise.all([
      supabase
        .from('daily_answers')
        .select('*')
        .eq('couple_id', coupleId)
        .eq('prompt_date', dateIso),
      supabase.rpc('partner_answered_today', { p_date: dateIso }),
      supabase
        .from('checkins')
        .select('*')
        .eq('checkin_date', dateIso),
    ]);

    if (ansRes.data) {
      const list = ansRes.data as DailyAnswer[];
      setAnswers(list);
      const mine = list.find((a) => a.author_id === me.id);
      const shouldPreserveDraft = preserveDraftForDateRef.current === dateIso;
      if (shouldPreserveDraft) {
        preserveDraftForDateRef.current = null;
      }
      if (mine) {
        setMyAnswer(mine.answer);
      } else if (!shouldPreserveDraft) {
        setMyAnswer('');
      }
    }
    if (typeof partnerFlagRes.data === 'boolean') {
      setPartnerAnswered(partnerFlagRes.data);
    }
    if (checkinsRes.data) {
      const rows = checkinsRes.data as CheckIn[];
      const mine = rows.find((c) => c.owner_id === me.id);
      const theirs = rows.find((c) => c.owner_id !== me.id) ?? null;
      if (mine) {
        setMood(clampPulseScore(mine.mood));
        setEnergy(clampPulseScore(mine.energy));
        setBattery(clampPulseScore(mine.social_battery));
      }
      setPartnerCheckin(theirs);
    }
  }

  async function handleSaveDates(e: React.FormEvent) {
    e.preventDefault();
    setDatesError(null);
    const trimmedTz = annivTimeZone.trim();
    if (trimmedTz && !isValidIanaTimeZone(trimmedTz)) {
      setDatesError(t('home.counter.invalidTimeZone'));
      return;
    }

    const effectiveTz = trimmedTz || coupleTimezone;
    let relationshipStartedAt: string | null = null;
    if (startedAtInput.trim()) {
      const parsed = parseLocalDateTimeInTimeZone(startedAtInput, effectiveTz);
      if (!parsed) {
        setDatesError(t('home.counter.invalidStartTime'));
        return;
      }
      relationshipStartedAt = parsed;
    }

    setSavingDates(true);
    const payload = {
      couple_id: coupleId,
      couple_title: spaceTitle.trim() || DEFAULT_SPACE_TITLE,
      anniversary_date: anniversaryDate || null,
      relationship_started_at: relationshipStartedAt,
      time_zone: trimmedTz || null,
    };
    const { data, error } = await supabase
      .from('couple_settings')
      .upsert(payload, { onConflict: 'couple_id' })
      .select()
      .single();
    setSavingDates(false);
    if (!error && data) {
      onSettingsUpdated(data as CoupleSettings);
      setEditingDates(false);
    } else if (error) {
      setDatesError(error.message);
    }
  }

  async function handleFireSignal(preset: SignalPreset, noteText?: string) {
    setSendingSignal(true);
    setSignalFeedback('');
    const { data, error } = await supabase
      .from('sparks')
      .insert({
        couple_id: coupleId,
        sender_id: me.id,
        spark_key: preset.key,
        title: preset.title,
        message: noteText?.trim() || null,
      })
      .select()
      .single();
    setSendingSignal(false);
    if (!error && data) {
      onSparkSent(data as SparkEvent);
      void recordEvent('signal_sent', { preset_id: preset.key });
      setSelectedSignal(null);
      setSignalNote('');
      setSignalFeedback(`Sent "${preset.title}" to ${partner?.display_name || 'your partner'}.`);
      window.setTimeout(() => setSignalFeedback(''), 3000);
    }
  }

  async function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!myAnswer.trim()) return;
    const dayCheck = checkSameDayInTimezone(todayIso, coupleTimezone);
    if (!dayCheck.isSameDay) {
      preserveDraftForDateRef.current = dayCheck.currentDateIso;
      setAnswerNotice(
        "A new day's question is ready. Review your answer before saving."
      );
      onDateRefresh();
      return;
    }
    setAnswerNotice(null);
    const saveDateIso = dayCheck.currentDateIso;
    const savePrompt = getDailyQuestionForDate(saveDateIso);
    setSavingAnswer(true);
    const { error } = await supabase.from('daily_answers').upsert(
      {
        couple_id: coupleId,
        prompt_date: saveDateIso,
        prompt_text: savePrompt,
        author_id: me.id,
        answer: myAnswer.trim(),
      },
      { onConflict: 'couple_id,prompt_date,author_id' }
    );
    setSavingAnswer(false);
    if (!error) {
      void recordEvent('daily_question_answered', {
        prompt_id: `daily_${saveDateIso}`,
        hours_to_answer: computeHoursSinceCoupleMidnight(saveDateIso, coupleTimezone),
      });
      onDateRefresh();
      await loadDailyState(saveDateIso);
    }
  }

  async function handleSaveCheckin() {
    const saveDateIso = getTodayIsoInTimezone(coupleTimezone);
    const { error } = await supabase.from('checkins').upsert(
      {
        owner_id: me.id,
        checkin_date: saveDateIso,
        mood,
        energy,
        social_battery: battery,
      },
      { onConflict: 'owner_id,checkin_date' }
    );
    if (!error) {
      void recordEvent('pulse_logged', { mood, energy, social_battery: battery });
      onDateRefresh();
      setCheckinSaved(true);
      window.setTimeout(() => setCheckinSaved(false), 2000);
    }
  }

  const nowMs = useNowMs();
  const breakdown = computeAnniversaryBreakdown(
    {
      anniversaryDate: settings?.anniversary_date ?? null,
      relationshipStartedAt: settings?.relationship_started_at ?? null,
      timeZone: settings?.time_zone ?? null,
    },
    nowMs,
    coupleTimezone
  );
  const mySubmitted = answers.find((a) => a.author_id === me.id);
  const partnerSubmitted = answers.find((a) => a.author_id !== me.id);

  function openDatesEditor() {
    setDatesError(null);
    if (!editingDates && !settings?.time_zone) {
      const detectedTz = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || coupleTimezone;
        } catch {
          return coupleTimezone;
        }
      })();
      setAnnivTimeZone(detectedTz);
    }
    setEditingDates((v) => !v);
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      {/* 1. DAYS OF US */}
      <section className="surface-card rounded-2xl p-4 sm:p-6 text-center relative overflow-hidden">
        <button
          type="button"
          onClick={openDatesEditor}
          className="absolute top-3 right-3 min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line hover:border-accent flex items-center justify-center text-accent cursor-pointer tactile-press"
          title={t('home.counter.editDatesAria')}
          aria-label={t('home.counter.editDatesAria')}
        >
          <Edit3 className="w-4 h-4" />
        </button>

        <p className="text-[11px] uppercase tracking-[0.2em] text-muted mb-3 px-10 break-words">
          {displayCoupleTitle(settings?.couple_title)}
        </p>

        <div className="flex flex-col items-center justify-center mb-3.5">
          <div className="w-12 h-12 rounded-full emblem-ring flex items-center justify-center mb-3">
            <AeorboundEmblem className="w-7 h-7" />
          </div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-accent mb-2.5">
            {t('home.daysOfUs')}
          </p>
          {breakdown ? (
            <LivingCounter breakdown={breakdown} />
          ) : (
            <button
              type="button"
              onClick={openDatesEditor}
              className="min-h-[44px] px-4 rounded-xl btn-secondary text-xs text-accent cursor-pointer"
            >
              {t('home.counter.setAnniversary')}
            </button>
          )}
        </div>

        <p className="font-display text-xl text-fg break-words">
          {me.display_name} <span className="text-accent mx-1">&amp;</span>{' '}
          {partner ? partner.display_name : 'Waiting for your partner'}
        </p>
        {breakdown && (
          <p className="text-xs text-muted mt-1 tabular-nums break-words">
            {breakdown.isFuture
              ? `Starts ${settings?.anniversary_date ?? ''}`
              : `${breakdown.totalDays} days (${breakdown.timeZone})`}
          </p>
        )}

        {editingDates && (
          <form
            onSubmit={handleSaveDates}
            className="mt-5 pt-5 border-t border-line text-left space-y-3"
          >
            <div>
              <label className="block text-xs text-muted mb-1">
                {t('home.counter.spaceName')}
              </label>
              <input
                type="text"
                value={spaceTitle}
                onChange={(e) => setSpaceTitle(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">
                {t('home.counter.anniversaryDate')}
              </label>
              <input
                type="date"
                value={anniversaryDate}
                onChange={(e) => setAnniversaryDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs text-muted">
                  {t('home.counter.exactStartLabel')}
                </label>
                {startedAtInput && (
                  <button
                    type="button"
                    onClick={() => setStartedAtInput('')}
                    className="text-xs text-accent cursor-pointer"
                  >
                    {t('home.counter.clearExactStart')}
                  </button>
                )}
              </div>
              <input
                type="datetime-local"
                value={startedAtInput}
                onChange={(e) => setStartedAtInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
              <p className="text-[11px] text-muted mt-1 break-words">
                {t('home.counter.exactStartHint')}
              </p>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">
                {t('home.counter.timeZoneLabel')}
              </label>
              <input
                type="text"
                value={annivTimeZone}
                onChange={(e) => setAnnivTimeZone(e.target.value)}
                placeholder="Asia/Dhaka"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            {datesError && (
              <p role="alert" className="text-xs text-accent break-words">
                {datesError}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditingDates(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs btn-secondary cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={savingDates}
                className="min-h-[44px] btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {savingDates ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 2. SIGNALS */}
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h2 className="font-display text-2xl font-semibold text-fg flex items-center gap-2">
              <Radio className="w-5 h-5 text-accent shrink-0" /> {t('home.signals')}
            </h2>
            <p className="text-xs text-muted mt-0.5 break-words">
              Tap one. If {partner?.display_name || 'your partner'} has Aeorbound open, it appears right away.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {SIGNAL_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => setSelectedSignal(preset)}
              className={`min-h-[44px] text-left rounded-xl p-3 sm:p-3.5 border ${preset.accent} hover:border-accent tactile-press cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <SignalIcon name={preset.icon} className="w-5 h-5 text-accent shrink-0" />
                {preset.showCareManual && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-surface border border-line text-accent">
                    Care notes
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-fg break-words">{preset.title}</p>
              <p className="text-xs text-muted line-clamp-2 mt-0.5 break-words">
                {preset.subtitle}
              </p>
            </button>
          ))}
        </div>

        {selectedSignal && (
          <div className="mt-4 rounded-xl bg-raised border border-accent p-4 animate-fade-in">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-fg flex items-center gap-2">
                <SignalIcon name={selectedSignal.icon} className="w-4 h-4 text-accent" />
                Send &ldquo;{selectedSignal.title}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setSelectedSignal(null)}
                aria-label="Close"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-muted hover:text-fg cursor-pointer tactile-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={signalNote}
              onChange={(e) => setSignalNote(e.target.value)}
              placeholder="Optional note (for example, call me in 10 minutes)"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent mb-3"
            />
            <button
              type="button"
              disabled={sendingSignal}
              onClick={() => void handleFireSignal(selectedSignal, signalNote)}
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingSignal ? 'Sending...' : 'Send signal'}
            </button>
          </div>
        )}

        {signalFeedback && (
          <p className="mt-3 text-xs text-accent text-center">{signalFeedback}</p>
        )}

        {recentSparks.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-line space-y-2">
            <p className="text-xs text-muted">
              Recent signals
            </p>
            {recentSparks.slice(0, 3).map((sp) => {
              const isMine = sp.sender_id === me.id;
              return (
                <div
                  key={sp.id}
                  className="flex items-start justify-between gap-2 text-xs surface-raised rounded-xl px-3 py-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-accent">
                      {isMine ? 'You' : partner?.display_name || 'Partner'}:
                    </span>{' '}
                    <span className="text-fg break-words">{sp.title}</span>
                    {sp.message && (
                      <p className="text-muted italic mt-0.5 break-words">&ldquo;{sp.message}&rdquo;</p>
                    )}
                  </div>
                  <span className="text-[11px] text-muted shrink-0 tabular-nums">
                    {new Date(sp.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: coupleTimezone,
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. TONIGHT'S QUESTION */}
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <p className="text-xs font-medium text-accent">
            Tonight&apos;s Question
          </p>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-raised border border-line flex items-center gap-1 text-muted">
            {mySubmitted && partnerSubmitted ? (
              <>
                <Unlock className="w-3 h-3 text-accent" /> Revealed
              </>
            ) : (
              <>
                <Lock className="w-3 h-3 text-accent" /> Blind reveal
              </>
            )}
          </span>
        </div>

        <p className="font-display text-xl sm:text-2xl leading-snug text-fg mb-4 break-words">
          &ldquo;{todayPrompt}&rdquo;
        </p>

        {!mySubmitted ? (
          <form onSubmit={handleSubmitAnswer} className="space-y-3">
            {answerNotice && (
              <p
                role="status"
                className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg"
              >
                {answerNotice}
              </p>
            )}
            {partnerAnswered && (
              <div className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 shrink-0 text-accent" />
                {partner?.display_name || 'Your partner'} already saved an answer. Save yours to reveal both.
              </div>
            )}
            <textarea
              rows={3}
              value={myAnswer}
              onChange={(e) => setMyAnswer(e.target.value)}
              placeholder="Write your answer. It stays hidden until you both save."
              className="w-full rounded-xl bg-page border border-line p-3.5 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={savingAnswer || !myAnswer.trim()}
              className="w-full min-h-[44px] btn-primary rounded-xl py-3 text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingAnswer ? t('home.savingAnswer') : t('home.saveAnswer')}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl bg-raised border border-line p-3.5">
              <p className="text-xs text-accent mb-1">
                {me.display_name} (you)
              </p>
              <p className="text-sm text-fg whitespace-pre-wrap">{mySubmitted.answer}</p>
            </div>

            {partnerSubmitted ? (
              <div className="rounded-xl bg-raised border border-accent p-3.5 animate-fade-in">
                <p className="text-xs text-accent mb-1">
                  {partner?.display_name || 'Your partner'}
                </p>
                <p className="text-sm text-fg whitespace-pre-wrap">
                  {partnerSubmitted.answer}
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-page border border-dashed border-line p-4 text-center">
                <Lock className="w-4 h-4 text-accent mx-auto mb-1.5" />
                <p className="text-xs text-muted">
                  {t('home.waitingForPartner', { partner: partner?.display_name || 'your partner' })}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      <Suspense fallback={<p className="text-xs text-muted px-1">{t('home.sealedDailyLoading')}</p>}>
        <LazySealedDailyQuestionCard
          coupleId={coupleId}
          todayIso={todayIso}
          me={me}
          partner={partner}
        />
      </Suspense>

      {/* 4. PULSE */}
      <section id="home-pulse-section" className="surface-card rounded-2xl p-4 sm:p-5">
        <h2 className="font-display text-2xl font-semibold text-fg mb-4">
          {t('home.pulse')}
        </h2>

        {partner && partnerCheckin && (
          <div className="mb-5 rounded-xl bg-raised border border-line p-3.5">
            <p className="text-xs text-accent font-medium">
              {partner.display_name} right now
            </p>
            <p className="text-xs text-fg mt-0.5 tabular-nums">
              {formatPartnerPulse(
                partnerCheckin.mood,
                partnerCheckin.energy,
                partnerCheckin.social_battery
              )}
            </p>
          </div>
        )}

        <div className="space-y-5">
          <ScaleTenControl
            label="Mood"
            icon={<Smile className="w-3.5 h-3.5 text-accent" />}
            value={mood}
            onChange={setMood}
          />

          <ScaleTenControl
            label="Energy"
            icon={<Activity className="w-3.5 h-3.5 text-accent" />}
            value={energy}
            onChange={setEnergy}
          />

          <ScaleTenControl
            label="Battery"
            icon={<Battery className="w-3.5 h-3.5 text-accent" />}
            value={battery}
            onChange={setBattery}
          />
        </div>

        <button
          type="button"
          onClick={handleSaveCheckin}
          className="mt-5 w-full min-h-[44px] py-2.5 rounded-xl btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {checkinSaved ? (
            <>
              <Check className="w-3.5 h-3.5 text-accent" /> Pulse saved
            </>
          ) : (
            'Save pulse'
          )}
        </button>
      </section>

      {cycleSummarySlot}

      <OnThisDayCard todayIso={todayIso} />
      <div id="home-goodnight-section">
        <GoodnightCard
          coupleId={coupleId}
          coupleTimezone={coupleTimezone}
          todayIso={todayIso}
          me={me}
          partner={partner}
        />
      </div>
      {repairRevisitSlot}
    </div>
  );
}
