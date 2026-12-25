import { useEffect, useState } from 'react';
import {
  Droplets,
  Plus,
  Check,
  Edit3,
  Info,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { phasePlaybooksToJson } from '../../lib/profileJson';
import { computeCycleStatus } from '../../lib/cycle';
import { getTodayIsoInTimezone } from '../../lib/dates';
import { recordEvent, slugifyEventId } from '../../lib/events';
import { useI18n } from '../../i18n';
import { Tabs } from '../../ui';
import {
  DEFAULT_PHASE_PLAYBOOKS,
  SYMPTOM_TAGS,
} from '../../data/prompts';
import type {
  CheckIn,
  CycleEvent,
  MilestoneItem,
  PartnerManualSection,
  PhaseKey,
  PhasePlaybooks,
  Profile,
  SymptomLog,
} from '../../types';
import { CareCalendarView } from './CareCalendarView';
import { CareChartsView } from './CareChartsView';

interface CareTabProps {
  coupleTimezone: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
  forecastRange?: { startIso: string; endIso: string; observedCycles: number } | null;
  onProfileUpdated: (p: Profile) => void;
  onOpenGuide?: (guideId: string) => void;
}

type CareSection = 'phases' | 'calendar' | 'charts' | 'notes';

const PHASE_ORDER: PhaseKey[] = ['menstrual', 'follicular', 'ovulatory', 'luteal'];

export function CareTab({
  coupleTimezone,
  todayIso,
  me,
  partner,
  forecastRange = null,
  onProfileUpdated,
  onOpenGuide,
}: CareTabProps) {
  const { t } = useI18n();
  const careTabs: ReadonlyArray<{ key: CareSection; label: string }> = [
    { key: 'phases', label: t('care.tab.phases') },
    { key: 'calendar', label: t('care.tab.calendar') },
    { key: 'charts', label: t('care.tab.charts') },
    { key: 'notes', label: t('care.tab.notes') },
  ];
  const [section, setSection] = useState<CareSection>('phases');
  const [cycleEvents, setCycleEvents] = useState<CycleEvent[]>([]);
  const [symptoms, setSymptoms] = useState<SymptomLog[]>([]);
  const [checkins, setCheckins] = useState<CheckIn[]>([]);
  const [milestones, setMilestones] = useState<MilestoneItem[]>([]);
  const [manuals, setManuals] = useState<PartnerManualSection[]>([]);

  // Period log form
  const [showLogForm, setShowLogForm] = useState(false);
  const [periodStart, setPeriodStart] = useState(() => getTodayIsoInTimezone(coupleTimezone));
  const [periodFlow, setPeriodFlow] = useState<'light' | 'medium' | 'heavy' | 'spotting'>('medium');
  const [periodNotes, setPeriodNotes] = useState('');

  // Today's symptom logger
  const [todayTags, setTodayTags] = useState<string[]>([]);
  const [symptomSaved, setSymptomSaved] = useState(false);

  // Selected phase card + custom playbook editor
  const [selectedPhase, setSelectedPhase] = useState<PhaseKey>('menstrual');
  const [editingPlaybook, setEditingPlaybook] = useState(false);
  const [pbVibe, setPbVibe] = useState('');
  const [pbCravings, setPbCravings] = useState('');
  const [pbHelps, setPbHelps] = useState('');
  const [pbAvoid, setPbAvoid] = useState('');

  // Care notes editing
  const [manualDrafts, setManualDrafts] = useState<Record<string, string>>({});
  const [viewingOwner, setViewingOwner] = useState<'me' | 'partner'>('me');

  useEffect(() => {
    void loadCareData(todayIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, partner?.id, todayIso]);

  async function loadCareData(dateIso: string) {
    const [cycRes, symRes, manRes, ciRes, msRes] = await Promise.all([
      supabase.from('cycle_events').select('*').order('start_date', { ascending: false }),
      supabase.from('symptom_logs').select('*').order('log_date', { ascending: false }).limit(120),
      supabase.from('partner_manuals').select('*').order('section_key', { ascending: true }),
      supabase.from('checkins').select('*').order('checkin_date', { ascending: false }).limit(120),
      supabase.from('milestones').select('*').order('milestone_date', { ascending: true }),
    ]);

    if (cycRes.data) {
      const list = cycRes.data as CycleEvent[];
      setCycleEvents(list);
      const st = computeCycleStatus(
        list,
        Boolean(me.irregular_cycle_mode || partner?.irregular_cycle_mode),
        dateIso
      );
      if (st) setSelectedPhase(st.activePhase);
    }
    if (symRes.data) {
      const list = symRes.data as SymptomLog[];
      setSymptoms(list);
      const todayMine = list.find((s) => s.owner_id === me.id && s.log_date === dateIso);
      setTodayTags(todayMine ? todayMine.symptoms : []);
    }
    if (manRes.data) {
      setManuals(manRes.data as PartnerManualSection[]);
    }
    if (ciRes.data) {
      setCheckins(ciRes.data as CheckIn[]);
    }
    if (msRes.data) {
      setMilestones(msRes.data as MilestoneItem[]);
    }
  }

  // Merge playbooks (whichever partner has customized them, preferring non-empty)
  const mergedPlaybooks: PhasePlaybooks = {
    ...(partner?.phase_playbooks || {}),
    ...(me.phase_playbooks || {}),
  };

  const activeCycleOwnerEvents = cycleEvents;
  const isIrregular = Boolean(me.irregular_cycle_mode || partner?.irregular_cycle_mode);
  const status = computeCycleStatus(activeCycleOwnerEvents, isIrregular, todayIso);

  function openPlaybookEditor(phase: PhaseKey) {
    const base = DEFAULT_PHASE_PLAYBOOKS[phase];
    const custom = mergedPlaybooks[phase];
    setPbVibe(custom?.vibe ?? base.vibe);
    setPbCravings(custom?.cravings ?? base.cravings);
    setPbHelps(custom?.helps ?? base.helps);
    setPbAvoid(custom?.avoid ?? base.avoid);
    setEditingPlaybook(true);
  }

  async function handleSavePlaybook(e: React.FormEvent) {
    e.preventDefault();
    const updated: PhasePlaybooks = {
      ...(me.phase_playbooks || {}),
      [selectedPhase]: {
        vibe: pbVibe.trim(),
        cravings: pbCravings.trim(),
        helps: pbHelps.trim(),
        avoid: pbAvoid.trim(),
      },
    };
    const { data, error } = await supabase
      .from('profiles')
      .update({ phase_playbooks: phasePlaybooksToJson(updated) })
      .eq('id', me.id)
      .select()
      .single();
    if (!error && data) {
      onProfileUpdated(data as Profile);
      setEditingPlaybook(false);
    }
  }

  async function handleToggleIrregular() {
    const next = !me.irregular_cycle_mode;
    const { data, error } = await supabase
      .from('profiles')
      .update({ irregular_cycle_mode: next, cycle_module_enabled: true })
      .eq('id', me.id)
      .select()
      .single();
    if (!error && data) onProfileUpdated(data as Profile);
  }

  async function handleAddPeriod(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase
      .from('cycle_events')
      .insert({
        owner_id: me.id,
        start_date: periodStart,
        flow: periodFlow,
        notes: periodNotes.trim() || null,
      })
      .select()
      .single();
    if (!error && data) {
      void recordEvent('cycle_event_logged', { kind: periodFlow, event_date: periodStart });
      setCycleEvents((prev) => [data as CycleEvent, ...prev]);
      setPeriodNotes('');
      setShowLogForm(false);
    }
  }

  async function handleDeletePeriod(id: string) {
    await supabase.from('cycle_events').delete().eq('id', id);
    setCycleEvents((prev) => prev.filter((c) => c.id !== id));
  }

  function toggleSymptomTag(tag: string) {
    setTodayTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  async function handleSaveSymptoms() {
    const saveDateIso = getTodayIsoInTimezone(coupleTimezone);
    const { error } = await supabase.from('symptom_logs').upsert(
      {
        owner_id: me.id,
        log_date: saveDateIso,
        symptoms: todayTags,
      },
      { onConflict: 'owner_id,log_date' }
    );
    if (!error) {
      void recordEvent('symptom_logged', {
        tag_ids: todayTags.slice(0, 10).map((t) => slugifyEventId(t)),
      });
      setSymptomSaved(true);
      await loadCareData(saveDateIso);
      window.setTimeout(() => setSymptomSaved(false), 1800);
    }
  }

  async function handleAddManualItem(sec: PartnerManualSection) {
    const text = (manualDrafts[sec.id] || '').trim();
    if (!text) return;
    const nextItems = [...sec.items, text];
    const { data, error } = await supabase
      .from('partner_manuals')
      .update({ items: nextItems, is_shared: true, updated_at: new Date().toISOString() })
      .eq('id', sec.id)
      .select()
      .single();
    if (!error && data) {
      setManuals((prev) => prev.map((m) => (m.id === sec.id ? (data as PartnerManualSection) : m)));
      setManualDrafts((prev) => ({ ...prev, [sec.id]: '' }));
    }
  }

  async function handleRemoveManualItem(sec: PartnerManualSection, idx: number) {
    const nextItems = sec.items.filter((_, i) => i !== idx);
    const { data, error } = await supabase
      .from('partner_manuals')
      .update({ items: nextItems, updated_at: new Date().toISOString() })
      .eq('id', sec.id)
      .select()
      .single();
    if (!error && data) {
      setManuals((prev) => prev.map((m) => (m.id === sec.id ? (data as PartnerManualSection) : m)));
    }
  }

  const currentPhaseInfo = DEFAULT_PHASE_PLAYBOOKS[selectedPhase];
  const currentCustom = mergedPlaybooks[selectedPhase];
  const displayedManuals = manuals.filter((m) =>
    viewingOwner === 'me' ? m.owner_id === me.id : m.owner_id !== me.id
  );

  return (
    <div className="space-y-5 pb-8">
      <div>
        <h2 className="font-display text-3xl font-semibold text-fg">{t('care.title')}</h2>
        <p className="text-xs text-muted">
          Tracking rhythms, symptoms, and practical care notes.
        </p>
        {onOpenGuide && (
          <button
            type="button"
            onClick={() => onOpenGuide('menstrual-cycle')}
            className="mt-1 min-h-[44px] text-xs text-accent hover:underline cursor-pointer"
          >
            {t('care.readCycleGuides')}
          </button>
        )}
      </div>

      <Tabs
        items={careTabs}
        value={section}
        onChange={setSection}
        ariaLabel="Care sections"
      />

      {section === 'phases' && (
        <div className="space-y-4">
          {/* Status Banner */}
          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <p className="text-xs text-accent">
                  Current rhythm
                </p>
                {status ? (
                  <>
                    <h3 className="font-display text-3xl text-fg font-semibold mt-0.5">
                      {isIrregular
                        ? `Day ${status.cycleDay}`
                        : DEFAULT_PHASE_PLAYBOOKS[status.activePhase].label}
                    </h3>
                    <p className="text-xs text-muted mt-0.5 tabular-nums">
                      {isIrregular
                        ? 'Irregular-cycle mode on: relying on logged signals instead of fixed dates.'
                        : `Cycle day ${status.cycleDay} · Rolling average ${status.avgLength} days${
                            status.nextEstimateDays !== null && status.nextEstimateDays > 0
                              ? ` · Next estimate in about ${status.nextEstimateDays} days`
                              : ''
                          }`}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted mt-1">
                    Log a period start date to start adaptive 4-phase tracking.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!showLogForm) setPeriodStart(getTodayIsoInTimezone(coupleTimezone));
                  setShowLogForm((v) => !v);
                }}
                className="min-h-[44px] btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Log period
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-muted min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={me.irregular_cycle_mode}
                onChange={handleToggleIrregular}
                className="accent-accent w-4 h-4"
              />
              Irregular-cycle mode (useful for varying cycles)
            </label>

            {showLogForm && (
              <form
                onSubmit={handleAddPeriod}
                className="mt-4 pt-4 border-t border-line space-y-3 animate-fade-in"
              >
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-muted mb-1">
                      Start date
                    </label>
                    <input
                      type="date"
                      required
                      value={periodStart}
                      onChange={(e) => setPeriodStart(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted mb-1">
                      Flow
                    </label>
                    <select
                      value={periodFlow}
                      onChange={(e) =>
                        setPeriodFlow(e.target.value as 'light' | 'medium' | 'heavy' | 'spotting')
                      }
                      className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                    >
                      <option value="spotting">Spotting</option>
                      <option value="light">Light</option>
                      <option value="medium">Medium</option>
                      <option value="heavy">Heavy</option>
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  value={periodNotes}
                  onChange={(e) => setPeriodNotes(e.target.value)}
                  placeholder="Optional note"
                  className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] btn-primary py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Save entry
                </button>
              </form>
            )}
          </div>

          {/* 4-Phase Selector & Playbook Card */}
          <div className="grid grid-cols-2 gap-2">
            {PHASE_ORDER.map((pk) => {
              const info = DEFAULT_PHASE_PLAYBOOKS[pk];
              const isCurrent = status?.activePhase === pk && !isIrregular;
              const isSelected = selectedPhase === pk;
              return (
                <button
                  key={pk}
                  type="button"
                  onClick={() => {
                    setSelectedPhase(pk);
                    setEditingPlaybook(false);
                  }}
                  className={`min-h-[44px] text-left rounded-xl p-3 border transition duration-[var(--duration-fast)] ease-slow cursor-pointer ${
                    isSelected
                      ? 'bg-raised border-accent'
                      : 'bg-surface border-line hover:border-accent'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-fg">
                      {info.label.replace(' phase', '')}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-accent text-on-accent font-semibold">
                        Now
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted mt-0.5">{info.daysHint}</p>
                </button>
              );
            })}
          </div>

          {/* Selected Phase Playbook Details */}
          <div
            className={`surface-card rounded-2xl p-5 border ${currentPhaseInfo.color}`}
          >
            <div className="flex items-center justify-between mb-3 gap-2">
              <div>
                <h4 className="font-display text-2xl text-fg font-semibold">
                  {currentPhaseInfo.label} notes
                </h4>
                <p className="text-xs text-muted">
                  Starting guide: tap edit to match the person&apos;s actual rhythm
                </p>
              </div>
              <button
                type="button"
                onClick={() => openPlaybookEditor(selectedPhase)}
                aria-label="Edit phase notes"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-accent hover:border-accent cursor-pointer shrink-0"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>

            {editingPlaybook ? (
              <form onSubmit={handleSavePlaybook} className="space-y-2.5 text-xs">
                <div>
                  <label className="text-accent block mb-1">How it usually feels</label>
                  <input
                    value={pbVibe}
                    onChange={(e) => setPbVibe(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                  />
                </div>
                <div>
                  <label className="text-accent block mb-1">Comfort foods and cravings</label>
                  <input
                    value={pbCravings}
                    onChange={(e) => setPbCravings(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                  />
                </div>
                <div>
                  <label className="text-accent block mb-1">What helps most</label>
                  <input
                    value={pbHelps}
                    onChange={(e) => setPbHelps(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                  />
                </div>
                <div>
                  <label className="text-accent block mb-1">What to avoid</label>
                  <input
                    value={pbAvoid}
                    onChange={(e) => setPbAvoid(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                  />
                </div>
                <div className="flex gap-2 justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingPlaybook(false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl btn-secondary cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] btn-primary px-4 py-2 rounded-xl font-semibold cursor-pointer"
                  >
                    Save notes
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl bg-raised border border-line p-3">
                  <p className="text-accent font-semibold mb-0.5">Rhythm</p>
                  <p className="text-fg">
                    {currentCustom?.vibe || currentPhaseInfo.vibe}
                  </p>
                </div>
                <div className="rounded-xl bg-raised border border-line p-3">
                  <p className="text-accent font-semibold mb-0.5">Cravings and comfort</p>
                  <p className="text-fg">
                    {currentCustom?.cravings || currentPhaseInfo.cravings}
                  </p>
                </div>
                <div className="rounded-xl bg-raised border border-line p-3">
                  <p className="text-accent font-semibold mb-0.5">What helps</p>
                  <p className="text-fg">
                    {currentCustom?.helps || currentPhaseInfo.helps}
                  </p>
                </div>
                <div className="rounded-xl bg-raised border border-accent-alt p-3">
                  <p className="text-fg font-semibold mb-0.5">What to avoid</p>
                  <p className="text-muted">
                    {currentCustom?.avoid || currentPhaseInfo.avoid}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Today's Symptoms */}
          <div className="surface-card rounded-2xl p-5">
            <p className="text-xs text-accent mb-2.5 flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5" /> Today&apos;s symptoms
            </p>
            <div className="flex flex-wrap gap-2 mb-3">
              {SYMPTOM_TAGS.map((tag) => {
                const active = todayTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleSymptomTag(tag)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs border transition cursor-pointer ${
                      active
                        ? 'btn-primary font-semibold'
                        : 'bg-raised border-line text-fg hover:border-accent'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleSaveSymptoms}
              className="w-full min-h-[44px] py-2.5 rounded-xl btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {symptomSaved ? (
                <>
                  <Check className="w-3.5 h-3.5 text-accent" /> Saved
                </>
              ) : (
                'Save symptoms'
              )}
            </button>

            {symptoms.length > 0 && (
              <div className="mt-4 pt-3 border-t border-line space-y-1.5">
                <p className="text-xs text-muted">
                  Recent logs
                </p>
                {symptoms.slice(0, 4).map((s) => (
                  <div key={s.id} className="text-xs flex justify-between gap-2 text-muted">
                    <span className="text-accent tabular-nums">{s.log_date}</span>
                    <span className="truncate text-fg">{s.symptoms.join(', ') || 'No tags'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Logged Cycle History */}
          {cycleEvents.length > 0 && (
            <div className="surface-card rounded-2xl p-4 space-y-2">
              <p className="text-xs text-accent">
                Logged cycle dates
              </p>
              {cycleEvents.slice(0, 6).map((ce) => (
                <div
                  key={ce.id}
                  className="flex items-center justify-between text-xs bg-raised border border-line rounded-xl px-3 py-2"
                >
                  <div>
                    <span className="text-fg font-medium tabular-nums">{ce.start_date}</span>
                    {ce.flow && (
                      <span className="ml-2 text-xs text-accent">
                        {ce.flow}
                      </span>
                    )}
                    {ce.notes && (
                      <p className="text-xs text-muted">{ce.notes}</p>
                    )}
                  </div>
                  {ce.owner_id === me.id && (
                    <button
                      type="button"
                      onClick={() => void handleDeletePeriod(ce.id)}
                      aria-label={`Delete cycle entry ${ce.start_date}`}
                      className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'calendar' && (
        <CareCalendarView
          todayIso={todayIso}
          irregular={isIrregular}
          cycleEvents={cycleEvents}
          checkins={checkins}
          symptoms={symptoms}
          milestones={milestones}
          forecastRange={forecastRange}
        />
      )}

      {section === 'charts' && (
        <CareChartsView
          todayIso={todayIso}
          checkins={checkins}
          cycleEvents={cycleEvents}
          symptoms={symptoms}
        />
      )}

      {/* CARE NOTES */}
      {section === 'notes' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setViewingOwner('me')}
              className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                viewingOwner === 'me'
                  ? 'bg-raised border-accent text-accent'
                  : 'bg-surface border-line text-muted hover:text-fg'
              }`}
            >
              My notes ({me.display_name})
            </button>
            <button
              type="button"
              onClick={() => setViewingOwner('partner')}
              className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                viewingOwner === 'partner'
                  ? 'bg-raised border-accent text-accent'
                  : 'bg-surface border-line text-muted hover:text-fg'
              }`}
            >
              {partner ? `${partner.display_name}'s notes` : "Partner's notes"}
            </button>
          </div>

          <p className="text-xs text-muted flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" />
            Items under &ldquo;What helps when I am overwhelmed&rdquo; appear when an Overwhelmed signal is sent.
          </p>

          {displayedManuals.length === 0 ? (
            <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
              No care notes found yet.
            </div>
          ) : (
            displayedManuals.map((sec) => {
              const isMine = sec.owner_id === me.id;
              return (
                <div key={sec.id} className="surface-card rounded-2xl p-4 space-y-2.5">
                  <h4 className="font-display text-xl text-fg font-semibold">
                    {sec.title}
                  </h4>
                  {sec.items.length === 0 ? (
                    <p className="text-xs text-muted italic">Nothing written yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {sec.items.map((item, idx) => (
                        <li
                          key={`${sec.id}-${idx}`}
                          className="flex items-start justify-between gap-2 text-xs bg-raised border border-line rounded-xl px-3 py-2 text-fg"
                        >
                          <span className="py-1">&bull; {item}</span>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveManualItem(sec, idx)}
                              aria-label={`Remove ${item}`}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-muted hover:text-fg shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {isMine && (
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={manualDrafts[sec.id] || ''}
                        onChange={(e) =>
                          setManualDrafts((prev) => ({ ...prev, [sec.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddManualItem(sec);
                          }
                        }}
                        placeholder="Add something helpful to remember"
                        className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddManualItem(sec)}
                        className="min-h-[44px] btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
