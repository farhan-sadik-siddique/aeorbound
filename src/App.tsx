import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { hasSupabaseConfig } from './lib/supabase';
import { DataSourceProvider } from './lib/dataSource';
import { UpdatePrompt } from './lib/pwa/UpdatePrompt';
import type { StorySubTab } from './features/story/StoryTab';
import { RepairRevisitCard } from './features/story/repair/RepairRevisitCard';
import {
  computeLiveCycleForecastRange,
  isAttunementDueAdaptive,
  readStoredTargetRetention,
  selectAdaptiveCard,
  type TargetRetentionOption,
} from './features/insights/liveAdapters';
import type { ConversationCard } from './data/cards';
import { useCoupleTimezone } from './features/couple/useCoupleTimezone';
import { I18nProvider, normalizeLanguage, useI18n } from './i18n';
import {
  applyThemeToDocument,
  normalizeThemePreference,
  readStoredThemePrefs,
  storeThemePrefsLocally,
  watchSystemTheme,
} from './lib/theme';
import type { Profile } from './types';
import { AuthGate } from './app/AuthGate';
import { OverlayErrorBoundary } from './app/OverlayErrorBoundary';
import { ScreenFallback } from './app/ScreenFallback';
import { SignalTakeoverOverlay } from './app/SignalTakeoverOverlay';
import { useRealtimeSignals } from './app/useRealtimeSignals';
import { useWorkspaceSession } from './app/useWorkspaceSession';
import { useCoupleCalls } from './features/calls/useCoupleCalls';
import { WorkspaceShell, type TabKey } from './app/WorkspaceShell';

const LazyLibraryScreen = lazy(() => import('./features/library/LibraryScreen'));
const LazyDiagnosticsScreen = lazy(() =>
  import('./features/search/DiagnosticsScreen').then((m) => ({ default: m.DiagnosticsScreen }))
);
const LazyDemoScreen = lazy(() => import('./features/demo/DemoScreen'));
const LazyEvaluationScreen = lazy(() => import('./features/evaluation/EvaluationScreen'));
const LazyCallOverlay = lazy(() =>
  import('./features/calls/CallOverlay').then((m) => ({ default: m.CallOverlay }))
);

export default function App() {
  const [hash, setHash] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash : ''
  );
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [me, setMe] = useState<Profile | null>(null);

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  useEffect(() => {
    // Under #demo or #evaluation, never touch localStorage or user profile persistence.
    if (hash === '#demo' || hash === '#evaluation') return;
    const stored = readStoredThemePrefs();
    const pref = me?.theme ? normalizeThemePreference(me.theme) : stored.theme;
    const grain = typeof me?.paper_grain === 'boolean' ? me.paper_grain : stored.paperGrain;
    storeThemePrefsLocally(pref, grain);
    applyThemeToDocument(pref, grain);
    if (pref !== 'system') return;
    return watchSystemTheme(() => {
      applyThemeToDocument('system', grain);
    });
  }, [hash, me?.theme, me?.paper_grain]);

  if (hash === '#demo') {
    return (
      <I18nProvider language="en" bengaliDigits={false}>
        <DataSourceProvider mode="demo">
          <Suspense fallback={<ScreenFallback label="Loading demo..." />}>
            <LazyDemoScreen
              onExit={() => {
                window.location.hash = '';
                setHash('');
              }}
              onRunInsights={(fixture, idx) =>
                import('./features/insights/demoRunner').then((m) =>
                  m.runDemoInsights(fixture, idx)
                )
              }
              onOpenEvaluation={() => {
                window.location.hash = '#evaluation';
                setHash('#evaluation');
              }}
            />
          </Suspense>
        </DataSourceProvider>
      </I18nProvider>
    );
  }

  if (hash === '#evaluation') {
    return (
      <I18nProvider language="en" bengaliDigits={false}>
        <DataSourceProvider mode="demo">
          <Suspense fallback={<ScreenFallback label="Loading evaluation report..." />}>
            <LazyEvaluationScreen
              onBack={() => {
                window.location.hash = '';
                setHash('');
              }}
              onOpenDemo={() => {
                window.location.hash = '#demo';
                setHash('#demo');
              }}
            />
          </Suspense>
        </DataSourceProvider>
      </I18nProvider>
    );
  }

  return (
    <I18nProvider
      language={normalizeLanguage(me?.language)}
      bengaliDigits={Boolean(me?.bengali_digits)}
    >
      <DataSourceProvider mode="supabase">
        <AppInner
          loading={loading}
          setLoading={setLoading}
          userId={userId}
          setUserId={setUserId}
          me={me}
          setMe={setMe}
        />
        <UpdatePrompt />
      </DataSourceProvider>
    </I18nProvider>
  );
}

interface AppInnerProps {
  loading: boolean;
  setLoading: (value: boolean) => void;
  userId: string | null;
  setUserId: (value: string | null) => void;
  me: Profile | null;
  setMe: React.Dispatch<React.SetStateAction<Profile | null>>;
}

function AppInner({ loading, setLoading, userId, setUserId, me, setMe }: AppInnerProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [storyInitialTab, setStoryInitialTab] = useState<StorySubTab>('letters');
  const [showInsights, setShowInsights] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryGuideId, setLibraryGuideId] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showGames, setShowGames] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(
    () => typeof window !== 'undefined' && window.location.hash === '#diagnostics'
  );
  const [targetRetention, setTargetRetention] = useState<TargetRetentionOption>(() =>
    readStoredTargetRetention()
  );

  useEffect(() => {
    const syncHash = () => setShowDiagnostics(window.location.hash === '#diagnostics');
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const session = useWorkspaceSession({
    setLoading,
    userId,
    setUserId,
    setMe,
    onSignedOutReset: () => {
      setActiveTab('home');
      setShowLibrary(false);
      setLibraryGuideId(null);
      setShowGames(false);
    },
    confirmUnsyncedSignOut: (count) =>
      window.confirm(t('app.signOutUnsyncedConfirm', { count })),
    insightsRefreshKey: `${activeTab}:${showInsights}`,
  });

  const {
    timezone: coupleTimezone,
    todayIso,
    refreshClock,
    updateTimezone,
  } = useCoupleTimezone(session.coupleId);

  const { takeoverSpark, takeoverCareTips, dismissTakeover } = useRealtimeSignals(
    session.coupleId,
    userId,
    session.addSpark
  );

  const calls = useCoupleCalls({
    coupleId: session.coupleId,
    userId,
  });

  const liveForecastRange = useMemo(
    () =>
      me
        ? computeLiveCycleForecastRange(
            session.ownCycleStarts,
            Boolean(me.irregular_cycle_mode),
            session.myConsent.cycle_forecast
          )
        : null,
    [me, session.ownCycleStarts, session.myConsent.cycle_forecast]
  );

  const cardBothConsent = session.myConsent.card_picker && session.partnerConsent.card_picker;
  const pickCardAdapter = useMemo(
    () =>
      (
        pool: ReadonlyArray<ConversationCard>,
        allCardsById?: ReadonlyMap<string, ConversationCard>
      ) =>
        selectAdaptiveCard(
          pool,
          allCardsById ?? new Map(pool.map((card) => [card.id, card])),
          session.insightEvents,
          todayIso,
          cardBothConsent,
          Date.now()
        ),
    [session.insightEvents, todayIso, cardBothConsent]
  );

  const isQuestionDueAdapter = useMemo(
    () =>
      session.myConsent.attunement_schedule
        ? (
            history: ReadonlyArray<Parameters<typeof isAttunementDueAdaptive>[0][number]>,
            dateIso: string,
            tz: string
          ) => isAttunementDueAdaptive(history, dateIso, tz, targetRetention)
        : undefined,
    [session.myConsent.attunement_schedule, targetRetention]
  );

  if (showDiagnostics) {
    return (
      <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
        <LazyDiagnosticsScreen
          onBack={() => {
            window.location.hash = '';
            setShowDiagnostics(false);
          }}
        />
      </Suspense>
    );
  }

  const gate = (
    <AuthGate
      hasConfig={hasSupabaseConfig}
      loading={loading}
      userId={userId}
      me={me}
      coupleId={session.coupleId}
      partner={session.partner}
      missingEnvTitle={t('app.missingEnvTitle')}
      openingLabel={t('app.opening')}
      onAuthed={() => void session.bootstrapSession()}
      onPaired={() => {
        if (userId) void session.loadWorkspace(userId);
      }}
      onSignOut={() => void session.handleSignOut()}
    />
  );

  if (!hasSupabaseConfig || loading || !userId || !me || !session.coupleId || !session.partner) {
    return gate;
  }

  const coupleId = session.coupleId;
  const partner = session.partner;

  function handleOpenGuide(guideId: string | null = null) {
    setShowSearch(false);
    setShowGames(false);
    setShowInsights(false);
    setLibraryGuideId(guideId);
    setShowLibrary(true);
    setActiveTab('us');
  }

  return (
    <WorkspaceShell
      coupleId={coupleId}
      coupleTimezone={coupleTimezone}
      todayIso={todayIso}
      onDateRefresh={refreshClock}
      onUpdateTimezone={updateTimezone}
      me={me}
      partner={partner}
      onProfileUpdated={setMe}
      settings={session.settings}
      onSettingsUpdated={session.setSettings}
      recentSparks={session.recentSparks}
      onSparkSent={session.addSpark}
      isOnline={session.isOnline}
      pendingOutbox={session.pendingOutbox}
      myConsent={session.myConsent}
      liveForecastRange={liveForecastRange}
      pickCardAdapter={pickCardAdapter}
      isQuestionDueAdapter={isQuestionDueAdapter}
      targetRetention={targetRetention}
      onChangeTargetRetention={setTargetRetention}
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      storyInitialTab={storyInitialTab}
      onChangeStoryInitialTab={setStoryInitialTab}
      showInsights={showInsights}
      onChangeShowInsights={setShowInsights}
      showLibrary={showLibrary}
      onOpenGuide={handleOpenGuide}
      onCloseLibrary={() => {
        setShowLibrary(false);
        setLibraryGuideId(null);
      }}
      showSearch={showSearch}
      onChangeShowSearch={setShowSearch}
      showGames={showGames}
      onChangeShowGames={setShowGames}
      onStartCall={(kind) => void calls.startCall(kind)}
      callLogVersion={calls.callLogVersion}
      onLeaveSpace={() => void session.handleLeaveSpace()}
      onSignOut={() => void session.handleSignOut()}
      librarySlot={
        <Suspense
          fallback={
            <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
              {t('library.loading')}
            </div>
          }
        >
          <LazyLibraryScreen
            userId={me.id}
            initialGuideId={libraryGuideId}
            onBack={() => {
              setShowLibrary(false);
              setLibraryGuideId(null);
            }}
          />
        </Suspense>
      }
      repairRevisitSlot={
        <RepairRevisitCard
          coupleId={coupleId}
          todayIso={todayIso}
          onOpenRepair={() => {
            setStoryInitialTab('repair');
            setActiveTab('story');
          }}
        />
      }
    >
      {takeoverSpark && (
        <SignalTakeoverOverlay
          spark={takeoverSpark}
          partnerName={partner.display_name}
          careTips={takeoverCareTips}
          onDismiss={dismissTakeover}
        />
      )}
      {calls.callState.phase !== 'idle' && (
        <OverlayErrorBoundary
          fallbackLabel={t('app.overlayError')}
          dismissLabel={t('common.close')}
          onReset={calls.dismissSummary}
        >
          <Suspense fallback={null}>
            <LazyCallOverlay
              partnerName={partner.display_name}
              callState={calls.callState}
              localStream={calls.localStream}
              remoteStream={calls.remoteStream}
              muted={calls.muted}
              cameraOff={calls.cameraOff}
              screenSharing={calls.screenSharing}
              screenAudioActive={calls.screenAudioActive}
              screenAudioMuted={calls.screenAudioMuted}
              screenAudioUnavailable={calls.screenAudioUnavailable}
              canShareScreen={calls.canShareScreen}
              hasMultipleCameras={calls.hasMultipleCameras}
              minimized={calls.minimized}
              onAccept={(kindOverride) => void calls.acceptCall(kindOverride)}
              onDecline={() => void calls.declineCall()}
              onHangUp={() => void calls.hangUp()}
              onToggleMute={calls.toggleMute}
              onToggleCamera={calls.toggleCamera}
              onToggleScreenShare={() => void calls.toggleScreenShare()}
              onToggleScreenAudioMute={calls.toggleScreenAudioMute}
              onSwitchCamera={() => void calls.switchCamera()}
              onReconnect={() => void calls.reconnectCall()}
              onToggleMinimized={calls.toggleMinimized}
              onClearError={calls.clearError}
              onDismiss={calls.dismissSummary}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </WorkspaceShell>
  );
}
