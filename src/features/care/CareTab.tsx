import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { computeCycleStatus } from '../../lib/cycle';
import { getTodayIsoInTimezone } from '../../lib/dates';
import { recordEvent, slugifyEventId } from '../../lib/events';
import { useI18n } from '../../i18n';
import { Tabs } from '../../ui';
import type {
  CheckIn,
  CycleEvent,
  MilestoneItem,
  PartnerManualSection,
  PhaseKey,
  Profile,
  SymptomLog,
} from '../../types';
import { CareCalendarView } from './CareCalendarView';
import { CareChartsView } from './CareChartsView';
import { CareNotesView } from './CareNotesView';
import { CycleHistoryCard } from './CycleHistoryCard';
import { CycleStatusBanner } from './CycleStatusBanner';
import { PhasePlaybookSection } from './PhasePlaybookSection';
import { SymptomLoggerCard } from './SymptomLoggerCard';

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

  // Today's symptom logger
  const [todayTags, setTodayTags] = useState<string[]>([]);
  const [symptomSaved, setSymptomSaved] = useState(false);

  // Selected phase card
  const [selectedPhase, setSelectedPhase] = useState<PhaseKey>('menstrual');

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

  const isIrregular = Boolean(me.irregular_cycle_mode || partner?.irregular_cycle_mode);
  const status = computeCycleStatus(cycleEvents, isIrregular, todayIso);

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

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      <div className="space-y-0.5">
        <h2 className="font-display text-3xl font-semibold text-fg break-words">{t('care.title')}</h2>
        <p className="text-xs text-muted break-words">
          Tracking rhythms, symptoms, and practical care notes.
        </p>
        {onOpenGuide && (
          <button
            type="button"
            onClick={() => onOpenGuide('menstrual-cycle')}
            className="mt-1 min-h-[44px] text-xs text-accent hover:underline cursor-pointer tactile-press"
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
          <CycleStatusBanner
            coupleTimezone={coupleTimezone}
            me={me}
            isIrregular={isIrregular}
            status={status}
            onProfileUpdated={onProfileUpdated}
            onCycleEventAdded={(ev) => setCycleEvents((prev) => [ev, ...prev])}
          />

          <PhasePlaybookSection
            me={me}
            partner={partner}
            activePhase={status?.activePhase ?? null}
            isIrregular={isIrregular}
            selectedPhase={selectedPhase}
            onSelectPhase={setSelectedPhase}
            onProfileUpdated={onProfileUpdated}
          />

          <SymptomLoggerCard
            todayTags={todayTags}
            symptomSaved={symptomSaved}
            symptoms={symptoms}
            onToggleTag={toggleSymptomTag}
            onSave={() => void handleSaveSymptoms()}
          />

          <CycleHistoryCard
            cycleEvents={cycleEvents}
            myUserId={me.id}
            onDelete={(id) => void handleDeletePeriod(id)}
          />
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

      {section === 'notes' && (
        <CareNotesView
          me={me}
          partner={partner}
          manuals={manuals}
          onManualsChange={setManuals}
        />
      )}
    </div>
  );
}
