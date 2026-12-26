import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Home,
  Mail,
  Compass,
  Moon,
  Users,
  Search,
  X,
  AlertCircle,
} from 'lucide-react';
import { hasSupabaseConfig, supabase } from './lib/supabase';
import { DataSourceProvider } from './lib/dataSource';
import { clearDeviceData } from './lib/auth/clearDeviceData';
import { OFFLINE_SAVED_STATUS, getPendingOutboxCount } from './lib/offline';
import { UpdatePrompt } from './lib/pwa/UpdatePrompt';
import {
  createDefaultConsentMap,
  fetchMyModelConsent,
  type ConsentMap,
} from './lib/events';
import { AuthScreen, PairingScreen } from './features/auth/AuthPair';
import { HomeTab } from './features/home/HomeTab';
import type { StorySubTab } from './features/story/StoryTab';
import { RepairRevisitCard } from './features/story/repair/RepairRevisitCard';
import { UsTab } from './features/us/UsTab';
import {
  computeLiveCycleForecastRange,
  isAttunementDueAdaptive,
  readStoredTargetRetention,
  selectAdaptiveCard,
  type TargetRetentionOption,
} from './features/insights/liveAdapters';
import { ModelConsentCard } from './features/events';
import { CONVERSATION_CARDS } from './data/cards';
import { SIGNAL_PRESETS } from './data/prompts';
import { AeorboundEmblem } from './ui/AeorboundEmblem';
import { SignalIcon } from './ui/SignalIcon';
import { useCoupleTimezone } from './features/couple/useCoupleTimezone';
import { I18nProvider, normalizeLanguage, useI18n } from './i18n';
import {
  applyThemeToDocument,
  normalizeThemePreference,
  readStoredThemePrefs,
  storeThemePrefsLocally,
  watchSystemTheme,
} from './lib/theme';
import type {
  CoupleSettings,
  EventRow,
  PartnerManualSection,
  Profile,
  SparkEvent,
} from './types';

type TabKey = 'home' | 'story' | 'together' | 'care' | 'us';

const ALL_CARDS_BY_ID = new Map(CONVERSATION_CARDS.map((card) => [card.id, card]));
const LazyLibraryScreen = lazy(() => import('./features/library/LibraryScreen'));
const LazyStoryTab = lazy(() =>
  import('./features/story/StoryTab').then((m) => ({ default: m.StoryTab }))
);
const LazyPlayTab = lazy(() =>
  import('./features/together/PlayTab').then((m) => ({ default: m.PlayTab }))
);
const LazyCareTab = lazy(() =>
  import('./features/care/CareTab').then((m) => ({ default: m.CareTab }))
);
const LazyInsightsScreen = lazy(() =>
  import('./features/insights/InsightsScreen').then((m) => ({ default: m.InsightsScreen }))
);
const LazySearchScreen = lazy(() =>
  import('./features/search/SearchScreen').then((m) => ({ default: m.SearchScreen }))
);
const LazyAskArchiveView = lazy(() =>
  import('./features/search/AskArchiveView').then((m) => ({ default: m.AskArchiveView }))
);
const LazyDiagnosticsScreen = lazy(() =>
  import('./features/search/DiagnosticsScreen').then((m) => ({ default: m.DiagnosticsScreen }))
);
const LazyDemoScreen = lazy(() => import('./features/demo/DemoScreen'));
const LazyEvaluationScreen = lazy(() => import('./features/evaluation/EvaluationScreen'));

function ScreenFallback({ label }: { label: string }) {
  return (
    <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">{label}</div>
  );
}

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
  const [partner, setPartner] = useState<Profile | null>(null);
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [settings, setSettings] = useState<CoupleSettings | null>(null);
  const [recentSparks, setRecentSparks] = useState<SparkEvent[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [storyInitialTab, setStoryInitialTab] = useState<StorySubTab>('letters');
  const [showInsights, setShowInsights] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryGuideId, setLibraryGuideId] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(
    () => typeof window !== 'undefined' && window.location.hash === '#diagnostics'
  );
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true)
  );
  const [pendingOutbox, setPendingOutbox] = useState(0);
  const [myConsent, setMyConsent] = useState<ConsentMap>(createDefaultConsentMap);

  useEffect(() => {
    const syncHash = () => setShowDiagnostics(window.location.hash === '#diagnostics');
    const syncOnline = () => {
      setIsOnline(navigator.onLine);
      void getPendingOutboxCount().then(setPendingOutbox);
    };
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    void getPendingOutboxCount().then(setPendingOutbox);
    return () => {
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);
  const [partnerConsent, setPartnerConsent] = useState<ConsentMap>(createDefaultConsentMap);
  const [insightEvents, setInsightEvents] = useState<
    Array<Pick<EventRow, 'event_type' | 'local_date' | 'payload'>>
  >([]);
  const [ownCycleStarts, setOwnCycleStarts] = useState<string[]>([]);
  const [targetRetention, setTargetRetention] = useState<TargetRetentionOption>(() =>
    readStoredTargetRetention()
  );
  const {
    timezone: coupleTimezone,
    todayIso,
    refreshClock,
    updateTimezone,
  } = useCoupleTimezone(coupleId);

  // Full-screen incoming Signal takeover
  const [takeoverSpark, setTakeoverSpark] = useState<SparkEvent | null>(null);
  const [takeoverCareTips, setTakeoverCareTips] = useState<string[]>([]);

  useEffect(() => {
    if (!hasSupabaseConfig) {
      setLoading(false);
      return;
    }

    void bootstrapSession();

    const { data: sub } = supabase.auth.onAuthStateChange((evt, session) => {
      if (evt === 'SIGNED_OUT') {
        void clearDeviceData();
      }
      if (session?.user) {
        setUserId(session.user.id);
        void loadWorkspace(session.user.id);
      } else {
        setUserId(null);
        setMe(null);
        setPartner(null);
        setCoupleId(null);
        setShowLibrary(false);
        setLibraryGuideId(null);
        setLoading(false);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function bootstrapSession() {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      setUserId(data.session.user.id);
      await loadWorkspace(data.session.user.id);
    } else {
      setLoading(false);
    }
  }

  async function loadWorkspace(uid: string) {
    setLoading(true);
    try {
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .single();

      if (profileData) setMe(profileData as Profile);

      const { data: membership } = await supabase
        .from('couple_members')
        .select('couple_id')
        .eq('user_id', uid)
        .maybeSingle();

      const cid = membership?.couple_id ?? null;
      setCoupleId(cid);

      if (cid) {
        const [membersRes, settingsRes, sparksRes] = await Promise.all([
          supabase.from('couple_members').select('user_id').eq('couple_id', cid),
          supabase.from('couple_settings').select('*').eq('couple_id', cid).maybeSingle(),
          supabase
            .from('sparks')
            .select('*')
            .eq('couple_id', cid)
            .order('created_at', { ascending: false })
            .limit(10),
        ]);

        const otherMember = (membersRes.data || []).find((m) => m.user_id !== uid);
        if (otherMember) {
          const { data: partnerProfile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', otherMember.user_id)
            .maybeSingle();
          setPartner((partnerProfile as Profile) ?? null);
        } else {
          setPartner(null);
        }

        setSettings((settingsRes.data as CoupleSettings) ?? null);
        setRecentSparks((sparksRes.data as SparkEvent[]) ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  // Realtime subscription for live full-screen Signal takeover
  useEffect(() => {
    if (!coupleId || !userId) return;

    const channel = supabase
      .channel(`signals-${coupleId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'sparks',
          filter: `couple_id=eq.${coupleId}`,
        },
        async (payload) => {
          const incoming = payload.new as SparkEvent;
          setRecentSparks((prev) =>
            prev.some((s) => s.id === incoming.id) ? prev : [incoming, ...prev]
          );

          if (incoming.sender_id !== userId) {
            setTakeoverSpark(incoming);
            const preset = SIGNAL_PRESETS.find((p) => p.key === incoming.spark_key);
            if (preset?.showCareManual) {
              const { data } = await supabase
                .from('partner_manuals')
                .select('*')
                .eq('owner_id', incoming.sender_id)
                .in('section_key', ['what_helps', 'when_low']);
              const tips = ((data || []) as PartnerManualSection[]).flatMap((s) => s.items);
              setTakeoverCareTips(tips);
            } else {
              setTakeoverCareTips([]);
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId]);

  useEffect(() => {
    if (!coupleId || !userId) return;
    let active = true;

    async function loadLiveInsightsContext() {
      const [myConsentRes, evRes, cycRes, cardPartnerRes] = await Promise.all([
        fetchMyModelConsent(userId!),
        supabase
          .from('events')
          .select('event_type, local_date, payload')
          .eq('couple_id', coupleId!)
          .in('event_type', ['pulse_logged', 'recommendation_shown', 'recommendation_chosen'])
          .order('occurred_at', { ascending: true })
          .limit(3000),
        supabase
          .from('cycle_events')
          .select('start_date')
          .eq('owner_id', userId!)
          .order('start_date', { ascending: true }),
        partner
          ? supabase.rpc('has_model_consent', { p_user: partner.id, p_key: 'card_picker' })
          : Promise.resolve({ data: false, error: null }),
      ]);

      if (!active) return;
      if (!myConsentRes.error) setMyConsent(myConsentRes.consent);
      if (evRes.data) {
        setInsightEvents(
          evRes.data as Array<Pick<EventRow, 'event_type' | 'local_date' | 'payload'>>
        );
      }
      if (cycRes.data) {
        setOwnCycleStarts(cycRes.data.map((r) => r.start_date));
      }
      if (partner) {
        setPartnerConsent((prev) => ({
          ...prev,
          card_picker: !cardPartnerRes.error && Boolean(cardPartnerRes.data),
        }));
      }
    }

    void loadLiveInsightsContext();
    return () => {
      active = false;
    };
  }, [coupleId, userId, partner, activeTab, showInsights]);

  const liveForecastRange = useMemo(
    () =>
      me
        ? computeLiveCycleForecastRange(
            ownCycleStarts,
            Boolean(me.irregular_cycle_mode),
            myConsent.cycle_forecast
          )
        : null,
    [me, ownCycleStarts, myConsent.cycle_forecast]
  );

  const cardBothConsent = myConsent.card_picker && partnerConsent.card_picker;
  const pickCardAdapter = useMemo(
    () =>
      (pool: ReadonlyArray<(typeof CONVERSATION_CARDS)[number]>) =>
        selectAdaptiveCard(
          pool,
          ALL_CARDS_BY_ID,
          insightEvents,
          todayIso,
          cardBothConsent,
          Date.now()
        ),
    [insightEvents, todayIso, cardBothConsent]
  );

  const isQuestionDueAdapter = useMemo(
    () =>
      myConsent.attunement_schedule
        ? (
            history: ReadonlyArray<Parameters<typeof isAttunementDueAdaptive>[0][number]>,
            dateIso: string,
            tz: string
          ) => isAttunementDueAdaptive(history, dateIso, tz, targetRetention)
        : undefined,
    [myConsent.attunement_schedule, targetRetention]
  );

  async function handleSignOut() {
    const pending = await getPendingOutboxCount();
    if (pending > 0) {
      const confirmed = window.confirm(
        t('app.signOutUnsyncedConfirm', { count: pending })
      );
      if (!confirmed) return;
    }
    await clearDeviceData();
    await supabase.auth.signOut();
  }

  async function handleLeaveSpace() {
    await supabase.rpc('leave_couple_space');
    if (userId) await loadWorkspace(userId);
  }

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

  if (!hasSupabaseConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-page text-fg">
        <div className="max-w-md surface-card rounded-2xl p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-accent mx-auto" />
          <h1 className="font-display text-2xl text-fg">{t('app.missingEnvTitle')}</h1>
          <p className="text-sm text-muted leading-relaxed">
            Create <code className="text-accent">.env.local</code> in your project folder with{' '}
            <code className="text-accent">VITE_SUPABASE_URL</code> and{' '}
            <code className="text-accent">VITE_SUPABASE_ANON_KEY</code>, then restart{' '}
            <code className="text-accent">npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-page text-fg">
        <div className="w-16 h-16 rounded-full emblem-ring flex items-center justify-center animate-fade-in">
          <AeorboundEmblem className="w-9 h-9" />
        </div>
        <p className="font-display text-xl text-muted tracking-wide">
          {t('app.opening')}
        </p>
      </div>
    );
  }

  if (!userId || !me) {
    return <AuthScreen onAuthed={() => void bootstrapSession()} />;
  }

  if (!coupleId || !partner) {
    return (
      <PairingScreen
        profile={me}
        onPaired={() => void loadWorkspace(userId)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: typeof Home }> = [
    { key: 'home', label: t('nav.home'), icon: Home },
    { key: 'story', label: t('nav.story'), icon: Mail },
    { key: 'together', label: t('nav.together'), icon: Compass },
    { key: 'care', label: t('nav.care'), icon: Moon },
    { key: 'us', label: t('nav.us'), icon: Users },
  ];

  const takeoverPreset = takeoverSpark
    ? SIGNAL_PRESETS.find((p) => p.key === takeoverSpark.spark_key)
    : null;

  function handleOpenGuide(guideId: string | null = null) {
    setShowSearch(false);
    setShowInsights(false);
    setLibraryGuideId(guideId);
    setShowLibrary(true);
    setActiveTab('us');
  }

  function handleOpenSearchEntry(sourceTable: string) {
    setShowSearch(false);
    setShowInsights(false);
    setShowLibrary(false);
    if (sourceTable === 'sealed_letters') {
      setStoryInitialTab('letters');
      setActiveTab('story');
    } else if (sourceTable === 'timeline_entries') {
      setStoryInitialTab('timeline');
      setActiveTab('story');
    } else if (sourceTable === 'weekly_reflections') {
      setStoryInitialTab('reflections');
      setActiveTab('story');
    } else if (sourceTable === 'monthly_reviews') {
      setStoryInitialTab('reviews');
      setActiveTab('story');
    } else if (sourceTable === 'agreements') {
      setStoryInitialTab('agreements');
      setActiveTab('story');
    } else if (sourceTable === 'goodnight_notes') {
      setActiveTab('home');
    } else if (sourceTable === 'love_jar_notes' || sourceTable === 'coupons') {
      setActiveTab('together');
    } else {
      setActiveTab('us');
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center bg-page text-fg">
      {/* Main Content Container */}
      <main className="w-full max-w-lg px-4 pt-4 pb-28 flex-1">
        {!showSearch && (
          <div className="flex items-center justify-between gap-2 mb-2">
            {!isOnline || pendingOutbox > 0 ? (
              <p role="status" className="text-xs text-muted px-2 py-1">
                {pendingOutbox > 0
                  ? `${OFFLINE_SAVED_STATUS} (${pendingOutbox})`
                  : t('app.offlineBanner')}
              </p>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              aria-label={t('app.searchAria')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        )}

        {showSearch ? (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazySearchScreen
              coupleId={coupleId}
              todayIso={todayIso}
              myUserId={me.id}
              partnerName={partner.display_name}
              semanticConsentEnabled={myConsent.semantic_search}
              onBack={() => setShowSearch(false)}
              onOpenEntry={(table) => handleOpenSearchEntry(table)}
              askArchiveSlot={(docs, hybridAvailable) => (
                <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                  <LazyAskArchiveView
                    docs={docs}
                    hybridAvailable={hybridAvailable}
                    askArchiveConsentEnabled={myConsent.ask_archive}
                    onOpenEntry={(table) => handleOpenSearchEntry(table)}
                  />
                </Suspense>
              )}
            />
          </Suspense>
        ) : (
          <>
        {activeTab === 'home' && (
          <HomeTab
            coupleId={coupleId}
            coupleTimezone={coupleTimezone}
            todayIso={todayIso}
            onDateRefresh={refreshClock}
            me={me}
            partner={partner}
            settings={settings}
            onSettingsUpdated={setSettings}
            recentSparks={recentSparks}
            onSparkSent={(sp) =>
              setRecentSparks((prev) =>
                prev.some((s) => s.id === sp.id) ? prev : [sp, ...prev]
              )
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
          />
        )}

        {activeTab === 'story' && (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyStoryTab
              key={storyInitialTab}
              coupleId={coupleId}
              coupleTimezone={coupleTimezone}
              todayIso={todayIso}
              me={me}
              partner={partner}
              initialSubTab={storyInitialTab}
              onOpenGuide={(id) => handleOpenGuide(id)}
            />
          </Suspense>
        )}

        {activeTab === 'together' && (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyPlayTab
              coupleId={coupleId}
              coupleTimezone={coupleTimezone}
              todayIso={todayIso}
              me={me}
              partner={partner}
              pickCard={pickCardAdapter}
              isQuestionDue={isQuestionDueAdapter}
            />
          </Suspense>
        )}

        {activeTab === 'care' && (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyCareTab
              coupleTimezone={coupleTimezone}
              todayIso={todayIso}
              me={me}
              partner={partner}
              forecastRange={liveForecastRange}
              onProfileUpdated={setMe}
              onOpenGuide={(id) => handleOpenGuide(id)}
            />
          </Suspense>
        )}

        {activeTab === 'us' && showInsights && (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyInsightsScreen
              me={me}
              partner={partner}
              coupleTimezone={coupleTimezone}
              onBack={() => setShowInsights(false)}
              targetRetention={targetRetention}
              onChangeTargetRetention={setTargetRetention}
              consentSlot={<ModelConsentCard userId={me.id} />}
            />
          </Suspense>
        )}

        {activeTab === 'us' && !showInsights && showLibrary && (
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
        )}

        {activeTab === 'us' && !showInsights && !showLibrary && (
          <UsTab
            coupleId={coupleId}
            coupleTimezone={coupleTimezone}
            todayIso={todayIso}
            onUpdateTimezone={updateTimezone}
            me={me}
            partner={partner}
            onProfileUpdated={setMe}
            onOpenInsights={() => setShowInsights(true)}
            onOpenLibrary={() => handleOpenGuide(null)}
            onLeaveSpace={() => void handleLeaveSpace()}
            onSignOut={() => void handleSignOut()}
          />
        )}
          </>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 px-3 pb-3 pt-1 pointer-events-none">
        <div className="max-w-lg mx-auto surface-card rounded-2xl p-1 grid grid-cols-5 gap-1 pointer-events-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key && !showSearch;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setShowInsights(false);
                  setShowLibrary(false);
                  setShowSearch(false);
                }}
                className={`min-h-[44px] py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition duration-[var(--duration-fast)] ease-slow cursor-pointer ${
                  active
                    ? 'bg-raised text-accent border border-accent'
                    : 'text-muted hover:text-fg border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[11px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Incoming Signal Takeover Overlay */}
      {takeoverSpark && (
        <div className="fixed inset-0 z-50 bg-page/95 flex items-center justify-center p-6 animate-fade-in">
          <div className="w-full max-w-md surface-card rounded-2xl p-7 text-center relative border-accent">
            <button
              type="button"
              onClick={() => setTakeoverSpark(null)}
              aria-label="Close"
              className="absolute top-3 right-3 min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-muted hover:text-fg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="mx-auto w-24 h-24 rounded-full emblem-ring flex items-center justify-center mb-4 animate-signal-pulse text-accent">
              <SignalIcon name={takeoverPreset?.icon} className="w-9 h-9" />
            </div>

            <p className="text-[11px] uppercase tracking-[0.22em] text-accent mb-1">
              Signal from {partner.display_name}
            </p>
            <h2 className="font-display text-4xl text-fg font-semibold">
              {takeoverSpark.title}
            </h2>

            {takeoverSpark.message && (
              <p className="mt-3 text-sm text-fg bg-raised border border-line rounded-xl p-3.5 italic">
                &ldquo;{takeoverSpark.message}&rdquo;
              </p>
            )}

            {takeoverCareTips.length > 0 && (
              <div className="mt-5 text-left rounded-xl bg-raised border border-line p-4 space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-accent">
                  From {partner.display_name}&apos;s care notes
                </p>
                {takeoverCareTips.slice(0, 4).map((tip, i) => (
                  <p key={i} className="text-xs text-fg">
                    &bull; {tip}
                  </p>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setTakeoverSpark(null)}
              className="mt-6 w-full min-h-[44px] btn-primary rounded-xl py-3 text-sm font-semibold cursor-pointer"
            >
              I&apos;m here
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
