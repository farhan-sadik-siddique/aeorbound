import { lazy, Suspense, useEffect, useState } from 'react';
import {
  BookOpen,
  Compass,
  Disc3,
  Plus,
  Check,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n';
import { recordEvent } from '../../lib/events';
import { DEFAULT_WHEEL_OPTIONS } from '../../data/prompts';
import { Tabs } from '../../ui';
import { CardsView } from './CardsView';
import { AccordView } from './AccordView';

const LazyDateSpinnerModal = lazy(() =>
  import('../../ui/spinner/DateSpinnerModal').then((m) => ({ default: m.DateSpinnerModal }))
);

const LazyDoodleCanvasView = lazy(() =>
  import('./DoodleCanvasView').then((m) => ({ default: m.DoodleCanvasView }))
);

const LazySpicyDeckView = lazy(() =>
  import('./SpicyDeckView').then((m) => ({ default: m.SpicyDeckView }))
);
import { AttunementView } from './AttunementView';
import { HorizonsView } from './HorizonsView';
import {
  buildCompassChoicePayload,
  extractCompassHistory,
  formatIsoDateInCoupleTimezone,
  resolveCompassDisplayLabel,
  splitPromisesByStatus,
  type CompassHistoryEntry,
} from './historyLogic';
import type { ConversationCard } from '../../data/cards';
import type {
  AttunementGuessRow,
  CouponItem,
  LoveJarNote,
  Profile,
  WheelOption,
} from '../../types';

interface PlayTabProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
  pickCard?: (
    pool: ReadonlyArray<ConversationCard>,
    allCardsById?: ReadonlyMap<string, ConversationCard>
  ) => {
    card: ConversationCard;
    policy: 'thompson_v1' | 'random';
    reasons: string[];
  } | null;
  isQuestionDue?: (
    history: ReadonlyArray<AttunementGuessRow>,
    todayIso: string,
    coupleTimezone: string
  ) => boolean;
}

const WHEEL_FILLS = ['var(--surface)', 'var(--raised)', 'var(--accent-alt)', 'var(--raised)'];

type TogetherSubTab =
  | 'cards'
  | 'spicy'
  | 'accord'
  | 'attunement'
  | 'horizons'
  | 'doodle'
  | 'reasons'
  | 'promises'
  | 'compass';

type PromiseTab = 'active' | 'redeemed';

const PROMISE_TABS: ReadonlyArray<{ key: PromiseTab; label: string }> = [
  { key: 'active', label: 'Active' },
  { key: 'redeemed', label: 'Redeemed' },
];

export function PlayTab({
  coupleId,
  coupleTimezone,
  todayIso,
  me,
  partner,
  pickCard,
  isQuestionDue,
}: PlayTabProps) {
  const { t } = useI18n();
  const togetherTabs: ReadonlyArray<{ key: TogetherSubTab; label: string }> = [
    { key: 'cards', label: t('together.tab.cards') },
    { key: 'spicy', label: t('together.tab.spicy') },
    { key: 'accord', label: t('together.tab.accord') },
    { key: 'attunement', label: t('together.tab.attunement') },
    { key: 'horizons', label: t('together.tab.horizons') },
    { key: 'doodle', label: t('together.tab.doodle') },
    { key: 'reasons', label: t('together.reasons') },
    { key: 'promises', label: t('together.promises') },
    { key: 'compass', label: t('together.compass') },
  ];
  const [subTab, setSubTab] = useState<TogetherSubTab>('cards');

  // Reasons
  const [notes, setNotes] = useState<LoveJarNote[]>([]);
  const [newNote, setNewNote] = useState('');
  const [drawing, setDrawing] = useState(false);
  const [pulledNote, setPulledNote] = useState<LoveJarNote | null>(null);

  // Promises
  const [promises, setPromises] = useState<CouponItem[]>([]);
  const [promiseTab, setPromiseTab] = useState<PromiseTab>('active');
  const [promiseTitle, setPromiseTitle] = useState('');
  const [promiseDesc, setPromiseDesc] = useState('');

  // Compass
  const [compassOptions, setCompassOptions] = useState<WheelOption[]>([]);
  const [compassHistory, setCompassHistory] = useState<CompassHistoryEntry[]>([]);
  const [compassInput, setCompassInput] = useState('');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [spinnerOpen, setSpinnerOpen] = useState(false);

  useEffect(() => {
    void loadPlayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId]);

  async function loadPlayData() {
    const [notesRes, promisesRes, optionsRes, historyRes] = await Promise.all([
      supabase
        .from('love_jar_notes')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false }),
      supabase
        .from('coupons')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false }),
      supabase
        .from('wheel_options')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: true }),
      supabase
        .from('events')
        .select('id, event_type, local_date, occurred_at, payload')
        .eq('couple_id', coupleId)
        .eq('event_type', 'choice_made')
        .order('occurred_at', { ascending: false })
        .limit(100),
    ]);

    if (notesRes.data) setNotes(notesRes.data as LoveJarNote[]);
    if (promisesRes.data) setPromises(promisesRes.data as CouponItem[]);
    if (optionsRes.data) setCompassOptions(optionsRes.data as WheelOption[]);
    if (historyRes.data) setCompassHistory(extractCompassHistory(historyRes.data));
  }

  async function handleAddReason(e: React.FormEvent) {
    e.preventDefault();
    if (!newNote.trim()) return;
    const { data, error } = await supabase
      .from('love_jar_notes')
      .insert({
        couple_id: coupleId,
        author_id: me.id,
        note: newNote.trim(),
      })
      .select()
      .single();
    if (!error && data) {
      setNotes((prev) => [data as LoveJarNote, ...prev]);
      setNewNote('');
    }
  }

  function handleDrawReason() {
    if (notes.length === 0) return;
    setDrawing(true);
    window.setTimeout(() => {
      const partnerNotes = notes.filter((n) => n.author_id !== me.id);
      const pool = partnerNotes.length > 0 ? partnerNotes : notes;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      setPulledNote(pick);
      setDrawing(false);
      void supabase.rpc('mark_reason_drawn', { p_note_id: pick.id }).then(({ data, error }) => {
        if (!error && data) {
          setNotes((prev) =>
            prev.map((n) => (n.id === data.id ? { ...n, ...data } : n))
          );
          setPulledNote((prev) => (prev && prev.id === data.id ? { ...prev, ...data } : prev));
        }
      });
    }, 300);
  }

  async function handleAddPromise(e: React.FormEvent) {
    e.preventDefault();
    if (!promiseTitle.trim()) return;
    const { data, error } = await supabase
      .from('coupons')
      .insert({
        couple_id: coupleId,
        created_by: me.id,
        title: promiseTitle.trim(),
        description: promiseDesc.trim() || null,
      })
      .select()
      .single();
    if (!error && data) {
      setPromises((prev) => [data as CouponItem, ...prev]);
      setPromiseTitle('');
      setPromiseDesc('');
    }
  }

  async function handleRedeemPromise(id: string) {
    const { data, error } = await supabase
      .from('coupons')
      .update({ redeemed_at: new Date().toISOString(), redeemed_by: me.id })
      .eq('id', id)
      .select()
      .single();
    if (!error && data) {
      setPromises((prev) => prev.map((c) => (c.id === id ? (data as CouponItem) : c)));
    }
  }

  async function handleAddCompassOption(e: React.FormEvent) {
    e.preventDefault();
    if (!compassInput.trim()) return;
    const { data, error } = await supabase
      .from('wheel_options')
      .insert({
        couple_id: coupleId,
        category: 'date',
        label: compassInput.trim(),
      })
      .select()
      .single();
    if (!error && data) {
      setCompassOptions((prev) => [...prev, data as WheelOption]);
      setCompassInput('');
    }
  }

  async function handleDeleteCompassOption(id: string) {
    await supabase.from('wheel_options').delete().eq('id', id);
    setCompassOptions((prev) => prev.filter((o) => o.id !== id));
  }

  const activeLabels =
    compassOptions.length >= 2
      ? compassOptions.map((o) => o.label)
      : DEFAULT_WHEEL_OPTIONS;

  function handlePick() {
    if (spinning || activeLabels.length < 2) return;
    setSpinning(true);
    setWinner(null);
    const sliceAngle = 360 / activeLabels.length;
    const chosenIndex = Math.floor(Math.random() * activeLabels.length);
    const extraSpins = 5 * 360;
    const targetSliceCenter = chosenIndex * sliceAngle + sliceAngle / 2;
    const finalAngle =
      rotation + extraSpins + ((360 - (rotation % 360) + (360 - targetSliceCenter)) % 360);

    setRotation(finalAngle);
    window.setTimeout(() => {
      const picked = activeLabels[chosenIndex];
      const payload = buildCompassChoicePayload(activeLabels, picked);
      const occurredAt = new Date().toISOString();
      setWinner(picked);
      setSpinning(false);
      setCompassHistory((prev) => [
        {
          id: `local-${occurredAt}`,
          chosen_id: payload.chosen_id,
          offered_ids: payload.offered_ids,
          local_date: todayIso,
          occurred_at: occurredAt,
        },
        ...prev,
      ]);
      void recordEvent('choice_made', payload);
    }, 3400);
  }

  function renderCompassSvg() {
    const count = activeLabels.length;
    const angle = 360 / count;
    const r = 120;
    const cx = 130;
    const cy = 130;

    return (
      <svg viewBox="0 0 260 260" className="w-64 h-64">
        <g
          style={{
            transformOrigin: '130px 130px',
            transform: `rotate(${rotation}deg)`,
            transition: spinning
              ? 'transform 3.3s cubic-bezier(0.16, 0.85, 0.25, 1)'
              : 'none',
          }}
        >
          {activeLabels.map((label, i) => {
            const startRad = ((i * angle - 90) * Math.PI) / 180;
            const endRad = (((i + 1) * angle - 90) * Math.PI) / 180;
            const x1 = cx + r * Math.cos(startRad);
            const y1 = cy + r * Math.sin(startRad);
            const x2 = cx + r * Math.cos(endRad);
            const y2 = cy + r * Math.sin(endRad);
            const largeArc = angle > 180 ? 1 : 0;
            const midAngle = i * angle + angle / 2 - 90;
            const textRad = (midAngle * Math.PI) / 180;
            const tx = cx + r * 0.62 * Math.cos(textRad);
            const ty = cy + r * 0.62 * Math.sin(textRad);
            const shortLabel = label.length > 14 ? `${label.slice(0, 13)}...` : label;

            return (
              <g key={`${label}-${i}`}>
                <path
                  d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
                  fill={WHEEL_FILLS[i % WHEEL_FILLS.length]}
                  stroke="var(--accent)"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                />
                <text
                  x={tx}
                  y={ty}
                  fill="var(--fg)"
                  fontSize="9.5"
                  fontWeight="600"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  transform={`rotate(${midAngle + 90}, ${tx}, ${ty})`}
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r="18" fill="var(--page)" stroke="var(--accent)" strokeWidth="2" />
          <circle cx={cx} cy={cy} r="5" fill="var(--accent)" />
        </g>
      </svg>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 className="font-display text-3xl font-semibold text-fg break-words">{t('together.title')}</h2>
          <p className="text-xs text-muted break-words">
            Notes, promises, and simple ways to decide together.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSpinnerOpen(true)}
          className="min-h-[42px] px-3 py-2 rounded-xl btn-secondary text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Disc3 className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
          <span className="break-words">{t('together.openDateSpinner')}</span>
        </button>
      </div>

      {/* Sub-navigation */}
      <Tabs
        items={togetherTabs}
        value={subTab}
        onChange={setSubTab}
        ariaLabel="Together sections"
      />

      {/* 0. CARDS */}
      {subTab === 'cards' && (
        <CardsView coupleId={coupleId} todayIso={todayIso} pickCard={pickCard} />
      )}

      {/* 0a. SPICY DECK (dual-consent RLS gated) */}
      {subTab === 'spicy' && (
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazySpicyDeckView partner={partner} />
        </Suspense>
      )}

      {/* 0b. ACCORD */}
      {subTab === 'accord' && (
        <AccordView coupleId={coupleId} me={me} />
      )}

      {/* 0c. ATTUNEMENT */}
      {subTab === 'attunement' && (
        <AttunementView
          coupleId={coupleId}
          coupleTimezone={coupleTimezone}
          todayIso={todayIso}
          me={me}
          partner={partner}
          isQuestionDue={isQuestionDue}
        />
      )}

      {/* 0d. HORIZONS */}
      {subTab === 'horizons' && (
        <HorizonsView coupleId={coupleId} todayIso={todayIso} me={me} />
      )}

      {/* 0e. DOODLE */}
      {subTab === 'doodle' && (
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyDoodleCanvasView coupleId={coupleId} me={me} partner={partner} />
        </Suspense>
      )}

      {/* 1. REASONS */}
      {subTab === 'reasons' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-6 text-center">
            <div
              className={`mx-auto w-24 h-24 rounded-full emblem-ring flex flex-col items-center justify-center mb-3 transition-opacity duration-[var(--duration-fast)] ease-slow ${
                drawing ? 'opacity-60' : 'opacity-100'
              }`}
            >
              <BookOpen className="w-7 h-7 text-accent" />
              <span className="text-xs font-semibold text-fg mt-1 tabular-nums">{notes.length}</span>
            </div>
            <p className="font-display text-2xl text-fg">
              Reasons
            </p>
            <p className="text-xs text-muted mt-1 mb-4">
              Draw a note whenever you want a reminder.
            </p>

            <button
              type="button"
              onClick={handleDrawReason}
              disabled={notes.length === 0}
              className="min-h-[44px] btn-primary px-6 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              {drawing ? 'Drawing...' : t('together.drawReason')}
            </button>

            {pulledNote && (
              <div className="mt-5 rounded-xl bg-raised border border-accent p-4 text-left animate-fade-in">
                <p className="text-xs text-accent mb-1">
                  Written by{' '}
                  {pulledNote.author_id === me.id
                    ? 'you'
                    : partner?.display_name || 'your partner'}
                </p>
                <p className="font-display text-2xl text-fg leading-snug">
                  &ldquo;{pulledNote.note}&rdquo;
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleAddReason} className="surface-card rounded-2xl p-4 space-y-2.5">
            <p className="text-xs text-accent">
              Add a note
            </p>
            <textarea
              rows={2}
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Write something you appreciate about your partner"
              className="w-full rounded-xl bg-page border border-line p-3 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={!newNote.trim()}
              className="w-full min-h-[44px] py-2.5 rounded-xl btn-secondary text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              Save reason
            </button>
          </form>
        </div>
      )}

      {/* 2. PROMISES */}
      {subTab === 'promises' && (() => {
        const { active: activePromises, redeemed: redeemedPromises } =
          splitPromisesByStatus(promises);
        const visiblePromises = promiseTab === 'active' ? activePromises : redeemedPromises;

        return (
          <div className="space-y-4">
            <form onSubmit={handleAddPromise} className="surface-card rounded-2xl p-4 space-y-2.5">
              <p className="text-xs text-accent">
                Make a promise for {partner?.display_name || 'your partner'}
              </p>
              <input
                type="text"
                value={promiseTitle}
                onChange={(e) => setPromiseTitle(e.target.value)}
                placeholder="For example, late-night snack run"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <input
                type="text"
                value={promiseDesc}
                onChange={(e) => setPromiseDesc(e.target.value)}
                placeholder="Optional details (for example, any night this month)"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <button
                type="submit"
                disabled={!promiseTitle.trim()}
                className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" /> Add promise
              </button>
            </form>

            <Tabs
              items={PROMISE_TABS.map((t) => ({
                key: t.key,
                label:
                  t.key === 'active'
                    ? `Active (${activePromises.length})`
                    : `Redeemed (${redeemedPromises.length})`,
              }))}
              value={promiseTab}
              onChange={setPromiseTab}
              ariaLabel="Promise status"
            />

            <div className="space-y-2.5">
              {visiblePromises.length === 0 ? (
                <div className="surface-card border-dashed rounded-2xl px-5 py-7 text-center text-xs text-muted space-y-2">
                  <div className="mx-auto w-11 h-11 rounded-full bg-raised border border-line flex items-center justify-center text-accent">
                    <Check className="w-5 h-5" />
                  </div>
                  <p className="break-words">
                    {promiseTab === 'active'
                      ? 'No active promises right now.'
                      : 'No redeemed promises yet.'}
                  </p>
                </div>
              ) : (
                visiblePromises.map((c) => {
                  const isMine = c.created_by === me.id;
                  const redeemed = Boolean(c.redeemed_at);
                  const createdDate = formatIsoDateInCoupleTimezone(
                    c.created_at,
                    coupleTimezone
                  );
                  const redeemedDate = c.redeemed_at
                    ? formatIsoDateInCoupleTimezone(c.redeemed_at, coupleTimezone)
                    : null;
                  const redeemerLabel =
                    c.redeemed_by === me.id
                      ? 'you'
                      : partner?.display_name || 'your partner';

                  return (
                    <div
                      key={c.id}
                      className={`rounded-2xl p-3.5 sm:p-4 border flex flex-wrap items-center justify-between gap-3 ${
                        redeemed
                          ? 'bg-surface border-line opacity-80'
                          : 'surface-card border-accent'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-medium text-accent">
                          {isMine
                            ? 'From you'
                            : `From ${partner?.display_name || 'your partner'}`}
                        </p>
                        <p className="font-display text-lg sm:text-xl text-fg font-semibold break-words">
                          {c.title}
                        </p>
                        {c.description && (
                          <p className="text-xs text-muted break-words">{c.description}</p>
                        )}
                        <p className="text-xs text-muted tabular-nums">
                          {redeemed && redeemedDate
                            ? `Redeemed ${redeemedDate} by ${redeemerLabel}`
                            : `Added ${createdDate}`}
                        </p>
                      </div>

                      {redeemed ? (
                        <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-muted flex items-center gap-1 shrink-0">
                          <Check className="w-3 h-3 text-accent" /> Used
                        </span>
                      ) : !isMine ? (
                        <button
                          type="button"
                          onClick={() => void handleRedeemPromise(c.id)}
                          className="min-h-[44px] btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          Redeem
                        </button>
                      ) : (
                        <span className="text-[11px] px-2.5 py-1 rounded-full bg-raised border border-line text-muted shrink-0">Open</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })()}

      {/* 3. COMPASS */}
      {subTab === 'compass' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-4 sm:p-6 flex flex-col items-center">
            {/* Pointer */}
            <div className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[16px] border-t-accent mb-1" />
            {renderCompassSvg()}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handlePick}
                disabled={spinning}
                className="min-h-[44px] btn-primary px-6 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Compass className="w-4 h-4" />
                {spinning ? 'Picking...' : t('together.pickOne')}
              </button>
              <button
                type="button"
                onClick={() => setSpinnerOpen(true)}
                className="min-h-[44px] btn-secondary px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Disc3 className="w-4 h-4 text-accent" />
                <span>{t('together.openDateSpinner')}</span>
              </button>
            </div>

            {winner && (
              <div className="mt-4 rounded-xl bg-raised border border-accent px-5 py-3 text-center animate-fade-in">
                <p className="text-xs text-accent">
                  Selected option
                </p>
                <p className="font-display text-2xl text-fg font-semibold break-words">{winner}</p>
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-4 space-y-3">
            <p className="text-xs font-medium text-accent">
              Customize options
            </p>
            <form onSubmit={handleAddCompassOption} className="flex gap-2">
              <input
                type="text"
                value={compassInput}
                onChange={(e) => setCompassInput(e.target.value)}
                placeholder="Add a cafe, dish, movie, or date idea"
                className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <button
                type="submit"
                className="min-h-[44px] btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Add
              </button>
            </form>

            {compassOptions.length < 2 && (
              <p className="text-xs text-muted">
                Using starter ideas until you add at least 2 of your own options.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {compassOptions.map((opt) => (
                <span
                  key={opt.id}
                  className="inline-flex items-center gap-1.5 text-xs pl-3 pr-1 min-h-[44px] rounded-full bg-raised border border-line text-fg"
                >
                  {opt.label}
                  <button
                    type="button"
                    onClick={() => void handleDeleteCompassOption(opt.id)}
                    aria-label={`Remove ${opt.label}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-muted hover:text-fg cursor-pointer tactile-press"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-4 space-y-3">
            <p className="text-xs font-medium text-accent">Recent picks</p>
            {compassHistory.length === 0 ? (
              <p className="text-xs text-muted">No Compass picks recorded yet.</p>
            ) : (
              <ul className="space-y-2">
                {compassHistory.slice(0, 15).map((entry) => (
                  <li
                    key={entry.id}
                    className="surface-raised rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-fg font-medium capitalize break-words">
                      {resolveCompassDisplayLabel(entry.chosen_id, activeLabels)}
                    </span>
                    <span className="text-muted tabular-nums shrink-0">
                      {entry.local_date}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {spinnerOpen && (
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyDateSpinnerModal onClose={() => setSpinnerOpen(false)} initialPack="dinner" />
        </Suspense>
      )}
    </div>
  );
}
