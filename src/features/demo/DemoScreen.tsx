import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Compass,
  Home,
  Mail,
  Moon,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Tv,
  Users,
} from 'lucide-react';
import { OverlayErrorBoundary } from '../../app/OverlayErrorBoundary';
import type { CallMachineState } from '../calls/callStateMachine';
import { Bm25Index } from '../../lib/bm25';
import { diffCalendarParts, padTwo } from '../../lib/dates';
import type { DemoFixture, DemoInsightsSummary } from '../../lib/demoTypes';
import { useNowMs } from '../../lib/ticker';
import { Button, Card, Tabs } from '../../ui';
import { LineChart } from '../../ui/charts/SvgCharts';

const LazyQuickActionsDrawer = lazy(() =>
  import('../../app/QuickActionsDrawer').then((m) => ({ default: m.QuickActionsDrawer }))
);
const LazyCallOverlay = lazy(() =>
  import('../calls/CallOverlay').then((m) => ({ default: m.CallOverlay }))
);
const LazyWatchTogetherView = lazy(() =>
  import('../watch/WatchTogetherView').then((m) => ({ default: m.WatchTogetherView }))
);

type DemoTab = 'home' | 'timeline' | 'calendar' | 'insights' | 'together' | 'search';

export interface DemoScreenProps {
  onExit: () => void;
  onRunInsights: (
    fixture: DemoFixture,
    partnerIndex: 0 | 1
  ) => DemoInsightsSummary | Promise<DemoInsightsSummary>;
  onOpenEvaluation: () => void;
}

const PULSE_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export default function DemoScreen({
  onExit,
  onRunInsights,
  onOpenEvaluation,
}: DemoScreenProps) {
  const nowMs = useNowMs();
  const [fixture, setFixture] = useState<DemoFixture | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<DemoTab>('home');
  const [partnerIndex, setPartnerIndex] = useState<0 | 1>(0);
  const [pulseMood, setPulseMood] = useState<number>(6);
  const [pulseEnergy, setPulseEnergy] = useState<number>(6);
  const [pulseBattery, setPulseBattery] = useState<number>(5);
  const [pulseSaved, setPulseSaved] = useState<boolean>(false);
  const [cardCursor, setCardCursor] = useState<number>(0);
  const [accordPicks, setAccordPicks] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [insights, setInsights] = useState<DemoInsightsSummary | null>(null);
  const [quickActionsMounted, setQuickActionsMounted] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [demoCallMounted, setDemoCallMounted] = useState(false);
  const [demoCallState, setDemoCallState] = useState<CallMachineState | null>(null);
  const [demoCallMuted, setDemoCallMuted] = useState(false);
  const [demoCallCameraOff, setDemoCallCameraOff] = useState(false);
  const [demoCallScreenSharing, setDemoCallScreenSharing] = useState(false);
  const [demoCallMinimized, setDemoCallMinimized] = useState(true);
  const [demoWatchOpen, setDemoWatchOpen] = useState(false);

  function startDemoCoPlay() {
    setDemoCallMounted(true);
    setDemoCallMuted(false);
    setDemoCallCameraOff(false);
    setDemoCallScreenSharing(false);
    setDemoCallMinimized(true);
    setDemoCallState({
      phase: 'connected',
      callId: 'demo-coplay',
      kind: 'video',
      direction: 'outgoing',
      connectedAtMs: Date.now(),
      endReason: null,
      errorCode: null,
      errorMessage: null,
      relayAvailable: true,
      relayWarning: null,
      remoteMediaState: { muted: false, cameraOff: false, screenSharing: false },
    });
  }

  function closeDemoCoPlay() {
    setDemoCallState(null);
    setDemoCallScreenSharing(false);
    setDemoCallMuted(false);
    setDemoCallCameraOff(false);
    setDemoCallMinimized(true);
  }

  useEffect(() => {
    let active = true;
    import('../../content/demo/fixture.json')
      .then((mod) => {
        if (!active) return;
        setFixture(mod.default as DemoFixture);
      })
      .catch(() => {
        if (!active) return;
        setLoadError('Could not load demo fixture.');
      });
    return () => {
      active = false;
    };
  }, []);

  const searchIndex = useMemo(() => {
    const idx = new Bm25Index({ titleWeight: 2 });
    if (!fixture) return idx;
    for (const doc of fixture.archive_docs) {
      idx.addDocument({
        key: `${doc.sourceTable}:${doc.id}`,
        sourceTable: doc.sourceTable,
        sourceId: doc.id,
        title: doc.title,
        body: doc.body,
        dateIso: doc.dateIso,
        authorId: null,
        updatedAt: doc.dateIso,
      });
    }
    return idx;
  }, [fixture]);

  useEffect(() => {
    if (!fixture || tab !== 'insights') return;
    let active = true;
    void Promise.resolve(onRunInsights(fixture, partnerIndex)).then((summary) => {
      if (active) setInsights(summary);
    });
    return () => {
      active = false;
    };
  }, [fixture, tab, partnerIndex, onRunInsights]);

  if (loadError) {
    return (
      <div className="min-h-screen bg-page text-fg p-6 flex items-center justify-center">
        <Card role="alert" className="max-w-md w-full space-y-3 text-center">
          <p className="text-sm text-fg">{loadError}</p>
          <Button onClick={onExit}>Back to sign in</Button>
        </Card>
      </div>
    );
  }

  if (!fixture) {
    return (
      <div className="min-h-screen bg-page text-fg p-6 flex items-center justify-center">
        <Card className="max-w-md w-full text-center text-xs text-muted">
          Loading synthetic demo data...
        </Card>
      </div>
    );
  }

  const me = fixture.partners[partnerIndex];
  const partner = fixture.partners[partnerIndex === 0 ? 1 : 0];
  const elapsed = diffCalendarParts(fixture.anniversary_date, nowMs, fixture.timezone);
  const recentPulses = me.pulses.slice(-14);
  const chartPoints = recentPulses.map((p) => ({
    label: p.date.slice(5),
    value: p.mood,
  }));
  const searchHits = searchQuery.trim()
    ? searchIndex.search(searchQuery.trim(), 10)
    : [];
  const activeCard = fixture.cards_deck[cardCursor % fixture.cards_deck.length];

  function handleReset() {
    setPartnerIndex(0);
    setPulseMood(6);
    setPulseEnergy(6);
    setPulseBattery(5);
    setPulseSaved(false);
    setCardCursor(0);
    setAccordPicks({});
    setSearchQuery('');
    setTab('home');
  }

  const tabItems: ReadonlyArray<{ key: DemoTab; label: string }> = [
    { key: 'home', label: 'Home' },
    { key: 'timeline', label: 'Timeline' },
    { key: 'calendar', label: 'Calendar' },
    { key: 'insights', label: 'Insights' },
    { key: 'together', label: 'Cards' },
    { key: 'search', label: 'Search' },
  ];

  return (
    <div className="min-h-screen bg-page text-fg flex flex-col items-center">
      <div className="w-full bg-accent-alt text-fg border-b border-line px-4 py-2.5">
        <div className="max-w-lg mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">Demo with invented data</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPartnerIndex((prev) => (prev === 0 ? 1 : 0))}
              className="min-h-[36px] px-2.5 rounded-lg bg-raised border border-line text-fg flex items-center gap-1 cursor-pointer hover:border-accent"
            >
              <Users className="w-3.5 h-3.5" /> Switch to {partner.name}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[36px] px-2.5 rounded-lg bg-raised border border-line text-fg flex items-center gap-1 cursor-pointer hover:border-accent"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>
      </div>

      <main className="w-full max-w-lg px-4 py-5 space-y-5 flex-1">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-semibold text-fg">Aeorbound</h1>
            <p className="text-xs text-muted">
              Viewing as {me.name} (paired with {partner.name}). Zero network calls to Supabase.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDemoWatchOpen(true)}
              aria-label="Open Watch Together preview"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line flex items-center justify-center text-accent hover:border-accent cursor-pointer"
            >
              <Tv className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={startDemoCoPlay}
              aria-label="Open Co-Play call preview"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line flex items-center justify-center text-accent hover:border-accent cursor-pointer"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickActionsMounted(true);
                setQuickActionsOpen(true);
              }}
              aria-label="Open quick actions"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line flex items-center justify-center text-accent hover:border-accent cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit demo"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-fg hover:border-accent cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </header>

        <Tabs
          items={tabItems}
          value={tab}
          onChange={setTab}
          ariaLabel="Demo sections"
        />

        {tab === 'home' && (
          <div className="space-y-4">
            <Card className="space-y-2 text-center p-5">
              <p className="text-xs text-muted flex items-center justify-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-accent" /> Days of Us
              </p>
              <p
                role="timer"
                aria-live="off"
                className="font-display text-3xl text-fg tabular-nums"
              >
                {elapsed.years}y {elapsed.months}m {elapsed.days}d
              </p>
              <p className="text-xs text-muted tabular-nums">
                {padTwo(elapsed.hours)}:{padTwo(elapsed.minutes)}:{padTwo(elapsed.seconds)}
              </p>
            </Card>

            <Card className="space-y-3 p-4">
              <p className="text-xs text-accent font-medium">Pulse check-in (in-memory only)</p>
              {(
                [
                  ['Mood', pulseMood, setPulseMood],
                  ['Energy', pulseEnergy, setPulseEnergy],
                  ['Battery', pulseBattery, setPulseBattery],
                ] as const
              ).map(([label, val, setter]) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted">{label}</span>
                    <span className="font-display text-lg text-fg tabular-nums">{val}/10</span>
                  </div>
                  <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label={label}>
                    {PULSE_OPTIONS.map((num) => (
                      <button
                        key={num}
                        type="button"
                        role="radio"
                        aria-checked={val === num}
                        onClick={() => {
                          setter(num);
                          setPulseSaved(false);
                        }}
                        className={`min-h-[44px] rounded-lg text-xs font-semibold cursor-pointer tabular-nums ${
                          val === num
                            ? 'bg-accent text-on-accent'
                            : 'bg-raised border border-line text-fg hover:border-accent'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <Button onClick={() => setPulseSaved(true)} className="w-full">
                Save demo pulse
              </Button>
              {pulseSaved && (
                <p role="status" className="text-xs text-accent">
                  Saved in memory: Mood {pulseMood}/10, Energy {pulseEnergy}/10, Battery{' '}
                  {pulseBattery}/10.
                </p>
              )}
            </Card>
          </div>
        )}

        {tab === 'timeline' && (
          <div className="space-y-3">
            {fixture.timeline.map((entry) => (
              <Card key={entry.id} className="space-y-1 p-4">
                <p className="text-[11px] text-muted flex items-center gap-1 tabular-nums">
                  <Mail className="w-3.5 h-3.5 text-accent" /> {entry.date}
                </p>
                <h2 className="font-display text-xl text-fg">{entry.title}</h2>
                <p className="text-xs text-muted">{entry.body}</p>
              </Card>
            ))}
          </div>
        )}

        {tab === 'calendar' && (
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-accent flex items-center gap-1.5 font-medium">
                <Moon className="w-3.5 h-3.5" /> Recent mood trend ({me.name})
              </p>
              <span className="text-[11px] text-muted tabular-nums">
                {recentPulses.length} days
              </span>
            </div>
            <LineChart
              title="Demo mood over recent logged days"
              yMin={1}
              yMax={10}
              series={[
                {
                  label: me.name,
                  strokeVar: '--accent',
                  points: chartPoints.map((pt) => ({ xLabel: pt.label, y: pt.value })),
                },
              ]}
            />
          </Card>
        )}

        {tab === 'insights' && !insights && (
          <Card className="p-4 text-xs text-muted">
            Running all six statistical models on synthetic data...
          </Card>
        )}

        {tab === 'insights' && insights && (
          <div className="space-y-3">
            <Card className="space-y-1 p-4">
              <p className="text-xs text-accent flex items-center gap-1.5 font-medium">
                <Activity className="w-3.5 h-3.5" /> All six models running live in browser
              </p>
              <p className="text-xs text-muted tabular-nums">
                Computed on synthetic seed {fixture.source_seed} in {insights.elapsedMs} ms.
              </p>
              <button
                type="button"
                onClick={onOpenEvaluation}
                className="min-h-[44px] text-xs text-accent underline cursor-pointer"
              >
                Open full model evaluation page
              </button>
            </Card>

            <Card className="space-y-1 p-4">
              <h2 className="font-display text-lg text-fg">Cycle forecast</h2>
              <p className="text-xs text-fg tabular-nums">
                {insights.cycleForecast.enoughData
                  ? `Next period expected between ${insights.cycleForecast.lowIso} and ${insights.cycleForecast.highIso} (80% range)`
                  : 'Not enough cycles yet'}
              </p>
              <p className="text-xs text-muted">
                Based on {insights.cycleForecast.cyclesCount} cycles. {insights.cycleForecast.disclaimer}
              </p>
            </Card>

            <Card className="space-y-1 p-4">
              <h2 className="font-display text-lg text-fg">Card picker</h2>
              <p className="text-xs text-fg">
                Policy: {insights.cardPicker.activePolicy} ({insights.cardPicker.observations} observations)
              </p>
              <p className="text-xs text-muted">
                {insights.cardPicker.topReasons.length > 0
                  ? insights.cardPicker.topReasons.join('. ')
                  : 'No strong feature shift detected yet.'}
              </p>
            </Card>

            <Card className="space-y-1 p-4">
              <h2 className="font-display text-lg text-fg">Preference ranking</h2>
              <p className="text-xs text-fg">
                {insights.preferenceRanking.leader
                  ? `${insights.preferenceRanking.leader} (${insights.preferenceRanking.status})`
                  : 'Not enough choices yet'}
              </p>
              <p className="text-xs text-muted tabular-nums">
                Based on {insights.preferenceRanking.totalChoices} choices.
              </p>
            </Card>

            <Card className="space-y-1 p-4">
              <h2 className="font-display text-lg text-fg">Attunement schedule</h2>
              <p className="text-xs text-fg tabular-nums">
                Mean half-life {insights.attunementSchedule.posteriorMeanDays} days, next review in{' '}
                {insights.attunementSchedule.nextIntervalDays} days.
              </p>
              <p className="text-xs text-muted tabular-nums">
                Based on {insights.attunementSchedule.observations} guesses.
              </p>
            </Card>

            <Card className="space-y-2 p-4">
              <h2 className="font-display text-lg text-fg">Pattern findings</h2>
              <ul className="space-y-1.5 text-xs">
                {insights.patternFindings.map((f) => (
                  <li key={f.id} className="border-t border-line pt-1.5 first:border-t-0 first:pt-0">
                    <span className="font-semibold text-fg">{f.label}:</span>{' '}
                    <span className="text-accent">{f.status}</span>
                    <span className="block text-muted">{f.effectText}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="space-y-1 p-4">
              <h2 className="font-display text-lg text-fg">Change detection (Experimental)</h2>
              <p className="text-xs text-fg">{insights.changeDetection.summary}</p>
              <p className="text-xs text-muted tabular-nums">
                {insights.changeDetection.observations} days inspected, {insights.changeDetection.flaggedCount} shifts noted.
              </p>
            </Card>
          </div>
        )}

        {tab === 'together' && (
          <div className="space-y-4">
            <Card className="space-y-3 p-4">
              <p className="text-xs text-accent flex items-center gap-1.5 font-medium">
                <Compass className="w-3.5 h-3.5" /> Conversation card
              </p>
              <h2 className="font-display text-2xl text-fg">{activeCard.title}</h2>
              <p className="text-sm text-muted">{activeCard.prompt}</p>
              <Button onClick={() => setCardCursor((c) => c + 1)}>Draw next card</Button>
            </Card>

            {fixture.accord_prompts.map((ap) => {
              const myPick = accordPicks[ap.id];
              const matched = myPick && myPick === ap.partner_pick;
              return (
                <Card key={ap.id} className="space-y-2.5 p-4">
                  <h3 className="font-display text-lg text-fg">{ap.prompt}</h3>
                  <div className="grid gap-2">
                    {ap.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAccordPicks((prev) => ({ ...prev, [ap.id]: opt }))}
                        className={`min-h-[44px] rounded-xl px-3 py-2 text-left text-xs cursor-pointer border ${
                          myPick === opt
                            ? 'bg-accent text-on-accent border-accent font-semibold'
                            : 'bg-raised text-fg border-line hover:border-accent'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {myPick && (
                    <p role="status" className="text-xs text-muted">
                      {matched
                        ? `Matched. ${partner.name} also picked ${ap.partner_pick}.`
                        : `You picked ${myPick}. ${partner.name} picked ${ap.partner_pick}.`}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        {tab === 'search' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search demo archive (for example lighthouse)"
                aria-label="Search demo archive"
                className="w-full min-h-[44px] rounded-xl bg-surface border border-line pl-10 pr-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
            </div>
            {searchQuery.trim() === '' ? (
              <Card className="p-4 text-xs text-muted">
                Keyword BM25 runs strictly in memory over the 6 synthetic archive notes.
              </Card>
            ) : searchHits.length === 0 ? (
              <Card className="p-4 text-xs text-muted">No matching demo notes.</Card>
            ) : (
              searchHits.map((hit) => (
                <Card key={hit.doc.key} className="space-y-1 p-4">
                  <p className="text-[11px] text-muted tabular-nums">
                    {hit.doc.sourceTable} {hit.doc.dateIso}
                  </p>
                  <h2 className="font-display text-lg text-fg">{hit.doc.title}</h2>
                  <p className="text-xs text-muted">{hit.doc.body}</p>
                </Card>
              ))
            )}
          </div>
        )}
      </main>

      {demoWatchOpen && (
        <div className="fixed inset-0 z-30 bg-page overflow-y-auto px-4 pt-4">
          <div className="max-w-lg mx-auto">
            <OverlayErrorBoundary
              fallbackLabel="That panel ran into an error and was closed safely."
              dismissLabel="Close"
              onReset={() => setDemoWatchOpen(false)}
            >
              <Suspense fallback={null}>
                <LazyWatchTogetherView
                  coupleId="demo-couple"
                  myUserId={me.id}
                  partnerName={partner.name}
                  previewMode={true}
                  onBack={() => setDemoWatchOpen(false)}
                  onStartCall={startDemoCoPlay}
                />
              </Suspense>
            </OverlayErrorBoundary>
          </div>
        </div>
      )}

      {quickActionsMounted && (
        <OverlayErrorBoundary
          fallbackLabel="That panel ran into an error and was closed safely."
          dismissLabel="Close"
          onReset={() => setQuickActionsOpen(false)}
        >
          <Suspense fallback={null}>
            <LazyQuickActionsDrawer
              open={quickActionsOpen}
              onOpenChange={setQuickActionsOpen}
              onSelectAction={(action) => {
                if (action === 'add_memory') setTab('timeline');
                else if (action === 'start_call') startDemoCoPlay();
                else if (action === 'watch_together') setDemoWatchOpen(true);
                else if (action === 'start_game') setTab('together');
                else setTab('home');
              }}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}

      {demoCallMounted && demoCallState && (
        <OverlayErrorBoundary
          fallbackLabel="That panel ran into an error and was closed safely."
          dismissLabel="Close"
          onReset={closeDemoCoPlay}
        >
          <Suspense fallback={null}>
            <LazyCallOverlay
              partnerName={partner.name}
              callState={demoCallState}
              localStream={null}
              remoteStream={null}
              muted={demoCallMuted}
              cameraOff={demoCallCameraOff}
              screenSharing={demoCallScreenSharing}
              canShareScreen={true}
              hasMultipleCameras={false}
              minimized={demoCallMinimized}
              previewMode={true}
              onAccept={() => {}}
              onDecline={closeDemoCoPlay}
              onHangUp={closeDemoCoPlay}
              onToggleMute={() => setDemoCallMuted((prev) => !prev)}
              onToggleCamera={() => setDemoCallCameraOff((prev) => !prev)}
              onToggleScreenShare={() => setDemoCallScreenSharing((prev) => !prev)}
              onSwitchCamera={() => {}}
              onToggleMinimized={() => setDemoCallMinimized((prev) => !prev)}
              onDismiss={closeDemoCoPlay}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </div>
  );
}
