import { useEffect, useRef, useState } from 'react';
import {
  Crown,
  Sparkles,
  Send,
  Lock,
  Unlock,
  Edit3,
  Check,
  X,
  Battery,
  Smile,
  Heart,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  calcDaysTogether,
  checkSameDayInTimezone,
  getTodayIsoInTimezone,
} from '../../lib/dates';
import {
  SPARK_PRESETS,
  getDailyQuestionForDate,
  type SparkPreset,
} from '../../data/prompts';
import type {
  CheckIn,
  CoupleSettings,
  DailyAnswer,
  Profile,
  SparkEvent,
} from '../../types';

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
}: HomeTabProps) {
  const todayPrompt = getDailyQuestionForDate(todayIso);

  // Seal editor state
  const [editingSeal, setEditingSeal] = useState(false);
  const [sealTitle, setSealTitle] = useState(settings?.couple_title || 'Our Little Vault');
  const [sealDate, setSealDate] = useState(settings?.anniversary_date || '');
  const [savingSeal, setSavingSeal] = useState(false);

  // Spark sender state
  const [selectedSpark, setSelectedSpark] = useState<SparkPreset | null>(null);
  const [sparkNote, setSparkNote] = useState('');
  const [sendingSpark, setSendingSpark] = useState(false);
  const [sparkFeedback, setSparkFeedback] = useState('');

  // Tonight's Question (Blind Reveal)
  const [myAnswer, setMyAnswer] = useState('');
  const [answers, setAnswers] = useState<DailyAnswer[]>([]);
  const [partnerAnswered, setPartnerAnswered] = useState(false);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [answerNotice, setAnswerNotice] = useState<string | null>(null);
  const preserveDraftForDateRef = useRef<string | null>(null);

  // Daily Check-in (Mood & Battery)
  const [mood, setMood] = useState(4);
  const [energy, setEnergy] = useState(4);
  const [battery, setBattery] = useState(4);
  const [partnerCheckin, setPartnerCheckin] = useState<CheckIn | null>(null);
  const [checkinSaved, setCheckinSaved] = useState(false);

  useEffect(() => {
    setSealTitle(settings?.couple_title || 'Our Little Vault');
    setSealDate(settings?.anniversary_date || '');
  }, [settings]);

  useEffect(() => {
    void loadDailyState(todayIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, todayIso, partner?.id]);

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
        setMood(mine.mood);
        setEnergy(mine.energy);
        setBattery(mine.social_battery);
      }
      setPartnerCheckin(theirs);
    }
  }

  async function handleSaveSeal(e: React.FormEvent) {
    e.preventDefault();
    setSavingSeal(true);
    const payload = {
      couple_id: coupleId,
      couple_title: sealTitle.trim() || 'Our Little Vault',
      anniversary_date: sealDate || null,
    };
    const { data, error } = await supabase
      .from('couple_settings')
      .upsert(payload, { onConflict: 'couple_id' })
      .select()
      .single();
    setSavingSeal(false);
    if (!error && data) {
      onSettingsUpdated(data as CoupleSettings);
      setEditingSeal(false);
    }
  }

  async function handleFireSpark(preset: SparkPreset, noteText?: string) {
    setSendingSpark(true);
    setSparkFeedback('');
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
    setSendingSpark(false);
    if (!error && data) {
      onSparkSent(data as SparkEvent);
      setSelectedSpark(null);
      setSparkNote('');
      setSparkFeedback(`Sent "${preset.title}" to ${partner?.display_name || 'your partner'} ✨`);
      window.setTimeout(() => setSparkFeedback(''), 3000);
    }
  }

  async function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!myAnswer.trim()) return;
    const dayCheck = checkSameDayInTimezone(todayIso, coupleTimezone);
    if (!dayCheck.isSameDay) {
      preserveDraftForDateRef.current = dayCheck.currentDateIso;
      setAnswerNotice(
        "A new day's question is ready. Review your answer before sealing."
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
      onDateRefresh();
      setCheckinSaved(true);
      window.setTimeout(() => setCheckinSaved(false), 2000);
    }
  }

  const counter = calcDaysTogether(settings?.anniversary_date ?? null, todayIso);
  const mySubmitted = answers.find((a) => a.author_id === me.id);
  const partnerSubmitted = answers.find((a) => a.author_id !== me.id);
  const moodEmojis = ['🌧️', '🌫️', '🌙', '✨', '👑'];

  return (
    <div className="space-y-6 pb-8">
      {/* 1. GLOWING ROYAL SEAL — DAYS OF US */}
      <section className="royal-card rounded-3xl p-6 text-center relative overflow-hidden">
        <button
          type="button"
          onClick={() => setEditingSeal((v) => !v)}
          className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#e6c27a] cursor-pointer"
          title="Edit our seal"
        >
          <Edit3 className="w-4 h-4" />
        </button>

        <p className="text-[11px] uppercase tracking-[0.28em] text-[#e6c27a]/80 mb-3">
          {settings?.couple_title || 'Our Little Vault'}
        </p>

        <div className="relative mx-auto w-44 h-44 flex items-center justify-center mb-3">
          <div className="absolute inset-0 rounded-full border border-[#e6c27a]/30 animate-pulse-ring" />
          <div className="w-36 h-36 rounded-full royal-seal flex flex-col items-center justify-center px-3">
            <Crown className="w-5 h-5 text-[#f3d79b] mb-1" />
            {counter ? (
              <>
                <span className="font-royal text-5xl font-bold gold-text leading-none">
                  {counter.days}
                </span>
                <span className="text-[11px] uppercase tracking-[0.22em] text-[#f3d79b]/85 mt-1">
                  Days of Us
                </span>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setEditingSeal(true)}
                className="text-xs text-[#f6e2b3] underline underline-offset-4 cursor-pointer"
              >
                Set Day One
              </button>
            )}
          </div>
        </div>

        <p className="font-royal text-xl text-[#f6efe2]">
          {me.display_name} <span className="text-[#e6c27a] mx-1">&amp;</span>{' '}
          {partner ? partner.display_name : 'Waiting for your other half'}
        </p>
        {counter && (counter.years > 0 || counter.months > 0) && (
          <p className="text-xs text-[#cfc5dc]/70 mt-1">
            {counter.years > 0 ? `${counter.years}y ` : ''}
            {counter.months}m together · since {settings?.anniversary_date}
          </p>
        )}

        {editingSeal && (
          <form
            onSubmit={handleSaveSeal}
            className="mt-5 pt-5 border-t border-[#e6c27a]/15 text-left space-y-3"
          >
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-[#e6c27a]/80 mb-1">
                Vault Name
              </label>
              <input
                type="text"
                value={sealTitle}
                onChange={(e) => setSealTitle(e.target.value)}
                className="w-full rounded-xl bg-black/40 border border-[#e6c27a]/25 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-[#e6c27a]/80 mb-1">
                Our Day One (Anniversary Date)
              </label>
              <input
                type="date"
                value={sealDate}
                onChange={(e) => setSealDate(e.target.value)}
                className="w-full rounded-xl bg-black/40 border border-[#e6c27a]/25 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditingSeal(false)}
                className="px-3.5 py-2 rounded-xl text-xs text-[#cfc5dc] bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSeal}
                className="gold-btn px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {savingSeal ? 'Saving...' : 'Seal It'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 2. SPARKS — INSTANT CLOSENESS & CARE TAKEOVER */}
      <section className="royal-card rounded-3xl p-5">
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h2 className="font-royal text-2xl font-semibold gold-text flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#e6c27a]" /> Sparks
            </h2>
            <p className="text-xs text-[#cfc5dc]/70">
              Tap one — if {partner?.display_name || 'they'} have the vault open, it blooms across their screen.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {SPARK_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => setSelectedSpark(preset)}
              className={`text-left rounded-2xl p-3.5 bg-gradient-to-br ${preset.accent} border border-[#e6c27a]/20 hover:border-[#e6c27a]/55 transition cursor-pointer`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-lg">{preset.emoji}</span>
                {preset.showCareManual && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/40 text-[#f3d79b]">
                    Care Guide
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-[#fdf8ee]">{preset.title}</p>
              <p className="text-[11px] text-[#ded5ea]/75 line-clamp-2 mt-0.5">
                {preset.subtitle}
              </p>
            </button>
          ))}
        </div>

        {selectedSpark && (
          <div className="mt-4 rounded-2xl bg-black/45 border border-[#e6c27a]/35 p-4 animate-fade-in">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-[#f6e2b3]">
                {selectedSpark.emoji} Send &ldquo;{selectedSpark.title}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setSelectedSpark(null)}
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={sparkNote}
              onChange={(e) => setSparkNote(e.target.value)}
              placeholder="Optional little whisper (e.g., bring chocolate or call me in 10)"
              className="w-full rounded-xl bg-[#150e28] border border-[#e6c27a]/20 px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 mb-3"
            />
            <button
              type="button"
              disabled={sendingSpark}
              onClick={() => void handleFireSpark(selectedSpark, sparkNote)}
              className="w-full gold-btn rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingSpark ? 'Sending Spark...' : 'Send Spark Now'}
            </button>
          </div>
        )}

        {sparkFeedback && (
          <p className="mt-3 text-xs text-amber-200 text-center">{sparkFeedback}</p>
        )}

        {recentSparks.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-[#e6c27a]/15 space-y-2">
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#e6c27a]/70">
              Latest Sparks
            </p>
            {recentSparks.slice(0, 3).map((sp) => {
              const isMine = sp.sender_id === me.id;
              return (
                <div
                  key={sp.id}
                  className="flex items-start justify-between gap-2 text-xs bg-black/25 rounded-xl px-3 py-2"
                >
                  <div>
                    <span className="font-semibold text-[#f3d79b]">
                      {isMine ? 'You' : partner?.display_name || 'Partner'}:
                    </span>{' '}
                    <span className="text-white">{sp.title}</span>
                    {sp.message && (
                      <p className="text-[#cfc5dc]/80 italic mt-0.5">&ldquo;{sp.message}&rdquo;</p>
                    )}
                  </div>
                  <span className="text-[10px] text-[#cfc5dc]/50 shrink-0">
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

      {/* 3. TONIGHT'S QUESTION — BLIND REVEAL */}
      <section className="royal-card rounded-3xl p-5">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#e6c27a]">
            Tonight&apos;s Question
          </p>
          <span className="text-[11px] flex items-center gap-1 text-[#cfc5dc]/75">
            {mySubmitted && partnerSubmitted ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-[#e6c27a]" /> Revealed
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-[#e6c27a]" /> Blind Reveal
              </>
            )}
          </span>
        </div>

        <p className="font-royal text-2xl leading-snug text-[#fdf8ee] mb-4">
          &ldquo;{todayPrompt}&rdquo;
        </p>

        {!mySubmitted ? (
          <form onSubmit={handleSubmitAnswer} className="space-y-3">
            {answerNotice && (
              <p
                role="status"
                className="rounded-xl bg-[#e6c27a]/15 border border-[#e6c27a]/35 px-3 py-2 text-xs text-[#f6e2b3]"
              >
                {answerNotice}
              </p>
            )}
            {partnerAnswered && (
              <div className="rounded-xl bg-[#e6c27a]/12 border border-[#e6c27a]/30 px-3 py-2 text-xs text-[#f6e2b3] flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {partner?.display_name || 'Your partner'} already sealed their answer! Submit yours to unlock it.
              </div>
            )}
            <textarea
              rows={3}
              value={myAnswer}
              onChange={(e) => setMyAnswer(e.target.value)}
              placeholder="Write from the heart — hidden until you both answer..."
              className="w-full rounded-2xl bg-black/40 border border-[#e6c27a]/20 p-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#e6c27a]"
            />
            <button
              type="submit"
              disabled={savingAnswer || !myAnswer.trim()}
              className="w-full gold-btn rounded-xl py-3 text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingAnswer ? 'Sealing...' : 'Seal My Answer'}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-black/35 border border-[#e6c27a]/25 p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-[#e6c27a] mb-1">
                {me.display_name} (You)
              </p>
              <p className="text-sm text-[#fdf8ee] whitespace-pre-wrap">{mySubmitted.answer}</p>
            </div>

            {partnerSubmitted ? (
              <div className="rounded-2xl bg-gradient-to-br from-[#2b194f]/80 to-[#1a1030]/90 border border-[#e6c27a]/45 p-3.5 animate-fade-in">
                <p className="text-[11px] uppercase tracking-wider text-[#f3d79b] mb-1 flex items-center gap-1">
                  <Heart className="w-3 h-3 fill-[#e6c27a] text-[#e6c27a]" />
                  {partner?.display_name || 'Your Partner'}
                </p>
                <p className="text-sm text-[#fdf8ee] whitespace-pre-wrap">
                  {partnerSubmitted.answer}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-black/25 border border-dashed border-[#e6c27a]/25 p-4 text-center">
                <Lock className="w-4 h-4 text-[#e6c27a]/70 mx-auto mb-1.5" />
                <p className="text-xs text-[#cfc5dc]/80">
                  Sealed. Waiting for {partner?.display_name || 'your partner'} to answer so both reveal together.
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. LIVE PULSE — MOOD & SOCIAL BATTERY */}
      <section className="royal-card rounded-3xl p-5">
        <h2 className="font-royal text-2xl font-semibold gold-text mb-3">
          Today&apos;s Pulse
        </h2>

        {partner && partnerCheckin && (
          <div className="mb-4 rounded-2xl bg-[#221540]/70 border border-[#e6c27a]/25 p-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#e6c27a] font-medium">
                {partner.display_name} right now
              </p>
              <p className="text-xs text-[#cfc5dc]/85 mt-0.5">
                Mood {moodEmojis[partnerCheckin.mood - 1]} · Energy {partnerCheckin.energy}/5 · Battery {partnerCheckin.social_battery}/5
              </p>
            </div>
            <span className="text-2xl">{moodEmojis[partnerCheckin.mood - 1]}</span>
          </div>
        )}

        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#cfc5dc] flex items-center gap-1.5 w-28">
              <Smile className="w-3.5 h-3.5 text-[#e6c27a]" /> Mood {moodEmojis[mood - 1]}
            </span>
            <input
              type="range"
              min={1}
              max={5}
              value={mood}
              onChange={(e) => setMood(Number(e.target.value))}
              className="flex-1 accent-[#e6c27a]"
            />
            <span className="w-6 text-right text-[#f3d79b]">{mood}</span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[#cfc5dc] flex items-center gap-1.5 w-28">
              <Sparkles className="w-3.5 h-3.5 text-[#e6c27a]" /> Energy
            </span>
            <input
              type="range"
              min={1}
              max={5}
              value={energy}
              onChange={(e) => setEnergy(Number(e.target.value))}
              className="flex-1 accent-[#e6c27a]"
            />
            <span className="w-6 text-right text-[#f3d79b]">{energy}</span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[#cfc5dc] flex items-center gap-1.5 w-28">
              <Battery className="w-3.5 h-3.5 text-[#e6c27a]" /> Battery
            </span>
            <input
              type="range"
              min={1}
              max={5}
              value={battery}
              onChange={(e) => setBattery(Number(e.target.value))}
              className="flex-1 accent-[#e6c27a]"
            />
            <span className="w-6 text-right text-[#f3d79b]">{battery}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveCheckin}
          className="mt-4 w-full py-2.5 rounded-xl bg-[#e6c27a]/15 hover:bg-[#e6c27a]/25 border border-[#e6c27a]/35 text-xs font-semibold text-[#f6e2b3] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {checkinSaved ? (
            <>
              <Check className="w-3.5 h-3.5" /> Pulse Updated
            </>
          ) : (
            'Share My Pulse'
          )}
        </button>
      </section>
    </div>
  );
}
