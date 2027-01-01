import {
  Activity,
  Suspense,
  ViewTransition,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Compass,
  Home,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { OFFLINE_SAVED_STATUS } from '../lib/offline';
import type { ConsentMap } from '../lib/events';
import { useVisualViewport } from '../lib/device/useVisualViewport';
import { triggerHaptic } from '../lib/device/haptics';
import type { StorySubTab } from '../features/story/StoryTab';
import { ModelConsentCard } from '../features/events';
import type { TargetRetentionOption } from '../features/insights/liveAdapters';
import type { UpdateTimezoneResult } from '../features/couple/useCoupleTimezone';
import type { ConversationCard } from '../data/cards';
import type { CoupleSettings, Profile, SparkEvent } from '../types';
import {
  INITIAL_BACK_STACK_STATE,
  popTopBackEntry,
  readHistoryDepth,
  reconcileBackStack,
  writeHistoryDepth,
  type BackOverlayId,
  type BackScreenId,
} from './backStack';
import type { PaletteDestination } from './commandPaletteItems';
import type { QuickActionId } from './QuickActionsDrawer';
import { OverlayErrorBoundary } from './OverlayErrorBoundary';
import { ScreenFallback } from './ScreenFallback';
import './shellOverlays.css';

export type TabKey = 'home' | 'chat' | 'play' | 'story' | 'us';

const LazyHomeTab = lazy(() =>
  import('../features/home/HomeTab').then((m) => ({ default: m.HomeTab }))
);
const LazyStoryTab = lazy(() =>
  import('../features/story/StoryTab').then((m) => ({ default: m.StoryTab }))
);
const LazyPlayTab = lazy(() =>
  import('../features/together/PlayTab').then((m) => ({ default: m.PlayTab }))
);
const LazyCareTab = lazy(() =>
  import('../features/care/CareTab').then((m) => ({ default: m.CareTab }))
);
const LazyUsTab = lazy(() =>
  import('../features/us/UsTab').then((m) => ({ default: m.UsTab }))
);
const LazyInsightsScreen = lazy(() =>
  import('../features/insights/InsightsScreen').then((m) => ({ default: m.InsightsScreen }))
);
const LazySearchScreen = lazy(() =>
  import('../features/search/SearchScreen').then((m) => ({ default: m.SearchScreen }))
);
const LazyAskArchiveView = lazy(() =>
  import('../features/search/AskArchiveView').then((m) => ({ default: m.AskArchiveView }))
);
const LazyChatScreen = lazy(() =>
  import('../features/chat/ChatScreen').then((m) => ({ default: m.ChatScreen }))
);
const LazyGamesHubScreen = lazy(() =>
  import('../features/games/GamesHubScreen').then((m) => ({ default: m.GamesHubScreen }))
);
const LazyWatchTogetherView = lazy(() =>
  import('../features/watch/WatchTogetherView').then((m) => ({ default: m.WatchTogetherView }))
);
const LazyQuickActionsDrawer = lazy(() =>
  import('./QuickActionsDrawer').then((m) => ({ default: m.QuickActionsDrawer }))
);
const LazySearchPalette = lazy(() =>
  import('./SearchPalette').then((m) => ({ default: m.SearchPalette }))
);

interface WorkspaceShellProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  onDateRefresh: () => void;
  onUpdateTimezone: (timezone: string) => Promise<UpdateTimezoneResult>;
  me: Profile;
  partner: Profile;
  onProfileUpdated: React.Dispatch<React.SetStateAction<Profile | null>>;
  settings: CoupleSettings | null;
  onSettingsUpdated: (s: CoupleSettings | null) => void;
  recentSparks: SparkEvent[];
  onSparkSent: (sp: SparkEvent) => void;
  isOnline: boolean;
  pendingOutbox: number;
  myConsent: ConsentMap;
  liveForecastRange: { startIso: string; endIso: string; observedCycles: number } | null;
  pickCardAdapter: (
    pool: ReadonlyArray<ConversationCard>,
    allCardsById?: ReadonlyMap<string, ConversationCard>
  ) => ReturnType<typeof import('../features/insights/liveAdapters').selectAdaptiveCard>;
  isQuestionDueAdapter:
    | ((
        history: ReadonlyArray<
          Parameters<typeof import('../features/insights/liveAdapters').isAttunementDueAdaptive>[0][number]
        >,
        dateIso: string,
        tz: string
      ) => boolean)
    | undefined;
  targetRetention: TargetRetentionOption;
  onChangeTargetRetention: (next: TargetRetentionOption) => void;
  activeTab: TabKey;
  onChangeTab: (tab: TabKey) => void;
  storyInitialTab: StorySubTab;
  onChangeStoryInitialTab: (tab: StorySubTab) => void;
  showInsights: boolean;
  onChangeShowInsights: (show: boolean) => void;
  showLibrary: boolean;
  onOpenGuide: (guideId?: string | null) => void;
  onCloseLibrary: () => void;
  showSearch: boolean;
  onChangeShowSearch: (show: boolean) => void;
  showGames: boolean;
  onChangeShowGames: (show: boolean) => void;
  onStartCall?: (kind: 'voice' | 'video') => void;
  callLogVersion?: number;
  onLeaveSpace: () => void;
  onSignOut: () => void;
  librarySlot: ReactNode;
  repairRevisitSlot: ReactNode;
  children?: ReactNode;
}

export function WorkspaceShell({
  coupleId,
  coupleTimezone,
  todayIso,
  onDateRefresh,
  onUpdateTimezone,
  me,
  partner,
  onProfileUpdated,
  settings,
  onSettingsUpdated,
  recentSparks,
  onSparkSent,
  isOnline,
  pendingOutbox,
  myConsent,
  liveForecastRange,
  pickCardAdapter,
  isQuestionDueAdapter,
  targetRetention,
  onChangeTargetRetention,
  activeTab,
  onChangeTab,
  storyInitialTab,
  onChangeStoryInitialTab,
  showInsights,
  onChangeShowInsights,
  showLibrary,
  onOpenGuide,
  onCloseLibrary,
  showSearch,
  onChangeShowSearch,
  showGames,
  onChangeShowGames,
  onStartCall,
  callLogVersion,
  onLeaveSpace,
  onSignOut,
  librarySlot,
  repairRevisitSlot,
  children,
}: WorkspaceShellProps) {
  const { t } = useI18n();
  useVisualViewport();

  const [showCareInUs, setShowCareInUs] = useState(false);
  const [showWatch, setShowWatch] = useState(false);
  const [homeFocusTarget, setHomeFocusTarget] = useState<'check_in' | 'goodnight' | null>(null);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [quickActionsMounted, setQuickActionsMounted] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMounted, setPaletteMounted] = useState(false);
  const [visitedTabs, setVisitedTabs] = useState<Set<TabKey>>(() => new Set<TabKey>([activeTab]));

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  // Global desktop Cmd+K / Ctrl+K shortcut for Search Palette.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteMounted(true);
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Deterministic back-stack synchronization (overlays close before secondary screens).
  const backStackRef = useRef(INITIAL_BACK_STACK_STATE);
  const handlingPopRef = useRef(false);

  useEffect(() => {
    const activeOverlays: BackOverlayId[] = [];
    if (quickActionsOpen) activeOverlays.push('quick_actions');
    if (paletteOpen) activeOverlays.push('search_palette');

    const activeScreens: BackScreenId[] = [];
    if (showGames) activeScreens.push('games');
    if (showWatch) activeScreens.push('watch');
    if (showSearch) activeScreens.push('search');
    if (showInsights) activeScreens.push('insights');
    if (showLibrary) activeScreens.push('library');

    const res = reconcileBackStack(backStackRef.current, {
      overlays: activeOverlays,
      screens: activeScreens,
    });
    backStackRef.current = res.state;

    if (!handlingPopRef.current && res.addedCount > 0 && typeof window !== 'undefined') {
      const currentDepth = readHistoryDepth(window.history.state);
      const targetDepth = res.state.entries.length;
      if (targetDepth > currentDepth) {
        writeHistoryDepth(window.history, targetDepth);
      }
    }
    handlingPopRef.current = false;
  }, [quickActionsOpen, paletteOpen, showGames, showWatch, showSearch, showInsights, showLibrary]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const poppedRes = popTopBackEntry(backStackRef.current);
      if (!poppedRes.popped) return;
      backStackRef.current = poppedRes.state;
      handlingPopRef.current = true;
      const entry = poppedRes.popped;
      if (entry.kind === 'overlay') {
        if (entry.id === 'quick_actions') setQuickActionsOpen(false);
        if (entry.id === 'search_palette') setPaletteOpen(false);
      } else {
        if (entry.id === 'games') onChangeShowGames(false);
        if (entry.id === 'watch') setShowWatch(false);
        if (entry.id === 'search') onChangeShowSearch(false);
        if (entry.id === 'insights') onChangeShowInsights(false);
        if (entry.id === 'library') onCloseLibrary();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [onChangeShowGames, onChangeShowSearch, onChangeShowInsights, onCloseLibrary]);

  const navigateTab = useCallback(
    (tab: TabKey) => {
      triggerHaptic('light');
      startTransition(() => {
        onChangeTab(tab);
        onChangeShowInsights(false);
        onCloseLibrary();
        onChangeShowSearch(false);
        onChangeShowGames(false);
        setShowWatch(false);
        if (tab !== 'us') setShowCareInUs(false);
      });
    },
    [onChangeTab, onChangeShowInsights, onCloseLibrary, onChangeShowSearch, onChangeShowGames]
  );

  const handleQuickAction = useCallback(
    (action: QuickActionId) => {
      if (action === 'check_in') {
        setHomeFocusTarget('check_in');
        navigateTab('home');
      } else if (action === 'add_memory') {
        onChangeStoryInitialTab('timeline');
        navigateTab('story');
      } else if (action === 'goodnight') {
        setHomeFocusTarget('goodnight');
        navigateTab('home');
      } else if (action === 'start_call') {
        onStartCall?.('voice');
      } else if (action === 'start_game') {
        startTransition(() => {
          onChangeTab('play');
          onChangeShowInsights(false);
          onCloseLibrary();
          onChangeShowSearch(false);
          setShowWatch(false);
          onChangeShowGames(true);
        });
      } else if (action === 'watch_together') {
        startTransition(() => {
          onChangeShowInsights(false);
          onCloseLibrary();
          onChangeShowSearch(false);
          onChangeShowGames(false);
          setShowWatch(true);
        });
      }
    },
    [
      navigateTab,
      onChangeStoryInitialTab,
      onStartCall,
      onChangeTab,
      onChangeShowInsights,
      onCloseLibrary,
      onChangeShowSearch,
      onChangeShowGames,
    ]
  );

  const handlePaletteNavigate = useCallback(
    (destination: PaletteDestination) => {
      if (destination.kind === 'tab') {
        if (destination.tab === 'us') setShowCareInUs(false);
        navigateTab(destination.tab);
      } else if (destination.kind === 'story_subtab') {
        onChangeStoryInitialTab(destination.subTab);
        navigateTab('story');
      } else if (destination.kind === 'quick_action') {
        handleQuickAction(destination.action);
      } else if (destination.kind === 'screen') {
        if (destination.screen === 'games') {
          startTransition(() => {
            onChangeTab('play');
            onChangeShowSearch(false);
            onChangeShowInsights(false);
            onCloseLibrary();
            onChangeShowGames(true);
          });
        } else if (destination.screen === 'search') {
          startTransition(() => {
            onChangeShowGames(false);
            onChangeShowInsights(false);
            onCloseLibrary();
            onChangeShowSearch(true);
          });
        } else if (destination.screen === 'insights') {
          startTransition(() => {
            onChangeTab('us');
            setShowCareInUs(false);
            onChangeShowGames(false);
            onChangeShowSearch(false);
            onCloseLibrary();
            onChangeShowInsights(true);
          });
        } else if (destination.screen === 'library') {
          onOpenGuide(null);
        } else if (destination.screen === 'care') {
          startTransition(() => {
            onChangeTab('us');
            onChangeShowGames(false);
            onChangeShowSearch(false);
            onChangeShowInsights(false);
            onCloseLibrary();
            setShowCareInUs(true);
          });
        }
      }
    },
    [
      navigateTab,
      onChangeStoryInitialTab,
      handleQuickAction,
      onChangeTab,
      onChangeShowSearch,
      onChangeShowInsights,
      onCloseLibrary,
      onChangeShowGames,
      onOpenGuide,
    ]
  );

  const navItems: Array<{ key: TabKey; label: string; icon: typeof Home }> = [
    { key: 'home', label: t('nav.home'), icon: Home },
    { key: 'chat', label: t('nav.chat'), icon: MessageCircle },
    { key: 'play', label: t('nav.play'), icon: Compass },
    { key: 'story', label: t('nav.story'), icon: Mail },
    { key: 'us', label: t('nav.us'), icon: Users },
  ];

  function handleOpenSearchEntry(sourceTable: string) {
    startTransition(() => {
      onChangeShowSearch(false);
      onChangeShowInsights(false);
      onCloseLibrary();
      onChangeShowGames(false);
      if (sourceTable === 'sealed_letters') {
        onChangeStoryInitialTab('letters');
        onChangeTab('story');
      } else if (sourceTable === 'timeline_entries') {
        onChangeStoryInitialTab('timeline');
        onChangeTab('story');
      } else if (sourceTable === 'weekly_reflections') {
        onChangeStoryInitialTab('reflections');
        onChangeTab('story');
      } else if (sourceTable === 'monthly_reviews') {
        onChangeStoryInitialTab('reviews');
        onChangeTab('story');
      } else if (sourceTable === 'agreements') {
        onChangeStoryInitialTab('agreements');
        onChangeTab('story');
      } else if (sourceTable === 'goodnight_notes') {
        onChangeTab('home');
      } else if (sourceTable === 'love_jar_notes' || sourceTable === 'coupons') {
        onChangeTab('play');
      } else {
        onChangeTab('us');
      }
    });
  }

  const isChatFocused = activeTab === 'chat' && !showSearch && !showGames && !showWatch;
  const showTopChrome = !isChatFocused && !showSearch && !showGames && !showWatch;

  const cycleSummarySlot = liveForecastRange ? (
    <section className="surface-card rounded-2xl p-4 space-y-1">
      <p className="text-xs font-medium text-accent">{t('home.cycleSummaryLabel')}</p>
      <p className="text-xs text-muted tabular-nums break-words">
        {t('home.cycleSummaryBody', {
          start: liveForecastRange.startIso,
          end: liveForecastRange.endIso,
        })}
      </p>
    </section>
  ) : null;

  return (
    <div className="min-h-screen flex flex-col items-center bg-page text-fg">
      <main
        className={
          isChatFocused ? 'w-full flex-1 min-h-0' : 'w-full max-w-lg px-4 pt-4 pb-28 flex-1'
        }
      >
        {showTopChrome && (
          <div className="flex items-center justify-between gap-2 mb-2">
            {!isOnline || pendingOutbox > 0 ? (
              <p role="status" className="text-xs text-muted px-2 py-1 break-words min-w-0">
                {pendingOutbox > 0
                  ? `${OFFLINE_SAVED_STATUS} (${pendingOutbox})`
                  : t('app.offlineBanner')}
              </p>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setQuickActionsMounted(true);
                  setQuickActionsOpen(true);
                }}
                aria-label={t('app.quickActionsAria')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-accent hover:border-accent flex items-center justify-center cursor-pointer tactile-press"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaletteMounted(true);
                  setPaletteOpen(true);
                }}
                aria-label={t('app.paletteAria')}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center gap-1.5 cursor-pointer tactile-press"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline text-[11px] font-medium text-muted">
                  {t('app.paletteShortcutHint')}
                </span>
              </button>
            </div>
          </div>
        )}

        {showWatch ? (
          <OverlayErrorBoundary
            fallbackLabel={t('app.overlayError')}
            dismissLabel={t('common.close')}
            onReset={() => setShowWatch(false)}
          >
            <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
              <LazyWatchTogetherView
                coupleId={coupleId}
                myUserId={me.id}
                partnerName={partner.display_name}
                onBack={() => setShowWatch(false)}
                onStartCall={onStartCall}
              />
            </Suspense>
          </OverlayErrorBoundary>
        ) : showGames ? (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyGamesHubScreen
              coupleId={coupleId}
              me={me}
              partner={partner}
              onBack={() => onChangeShowGames(false)}
              onStartCall={onStartCall}
            />
          </Suspense>
        ) : showSearch ? (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazySearchScreen
              coupleId={coupleId}
              todayIso={todayIso}
              myUserId={me.id}
              partnerName={partner.display_name}
              semanticConsentEnabled={myConsent.semantic_search}
              onBack={() => onChangeShowSearch(false)}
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
          <ViewTransition name="shell-tab">
            <div>
              {visitedTabs.has('home') && (
                <Activity mode={activeTab === 'home' ? 'visible' : 'hidden'}>
                  <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                    <LazyHomeTab
                      coupleId={coupleId}
                      coupleTimezone={coupleTimezone}
                      todayIso={todayIso}
                      onDateRefresh={onDateRefresh}
                      me={me}
                      partner={partner}
                      settings={settings}
                      onSettingsUpdated={onSettingsUpdated}
                      recentSparks={recentSparks}
                      onSparkSent={onSparkSent}
                      cycleSummarySlot={cycleSummarySlot}
                      focusTarget={homeFocusTarget}
                      onFocusConsumed={() => setHomeFocusTarget(null)}
                      repairRevisitSlot={repairRevisitSlot}
                    />
                  </Suspense>
                </Activity>
              )}

              {activeTab === 'chat' && (
                <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                  <LazyChatScreen
                    coupleId={coupleId}
                    me={me}
                    partner={partner}
                    onBack={() => navigateTab('home')}
                    onOpenSecurity={() => {
                      setShowCareInUs(false);
                      navigateTab('us');
                    }}
                    onStartCall={onStartCall}
                    callLogVersion={callLogVersion}
                  />
                </Suspense>
              )}

              {visitedTabs.has('play') && (
                <Activity mode={activeTab === 'play' ? 'visible' : 'hidden'}>
                  <div className="space-y-3">
                    <div
                      role="group"
                      aria-label={t('play.hubAria')}
                      className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-page border border-line"
                    >
                      <button
                        type="button"
                        onClick={() => onChangeShowGames(false)}
                        className="min-h-[44px] py-2 rounded-lg text-xs font-semibold btn-primary cursor-pointer"
                      >
                        {t('nav.together')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeShowGames(true)}
                        className="min-h-[44px] py-2 rounded-lg text-xs font-semibold text-muted hover:text-fg cursor-pointer"
                      >
                        {t('play.mode.games')}
                      </button>
                    </div>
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
                  </div>
                </Activity>
              )}

              {visitedTabs.has('story') && (
                <Activity mode={activeTab === 'story' ? 'visible' : 'hidden'}>
                  <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                    <LazyStoryTab
                      key={storyInitialTab}
                      coupleId={coupleId}
                      coupleTimezone={coupleTimezone}
                      todayIso={todayIso}
                      me={me}
                      partner={partner}
                      initialSubTab={storyInitialTab}
                      onOpenGuide={(id) => onOpenGuide(id)}
                    />
                  </Suspense>
                </Activity>
              )}

              {activeTab === 'us' && showInsights && (
                <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                  <LazyInsightsScreen
                    me={me}
                    partner={partner}
                    coupleTimezone={coupleTimezone}
                    onBack={() => onChangeShowInsights(false)}
                    targetRetention={targetRetention}
                    onChangeTargetRetention={onChangeTargetRetention}
                    consentSlot={<ModelConsentCard userId={me.id} />}
                  />
                </Suspense>
              )}

              {activeTab === 'us' && !showInsights && showLibrary && librarySlot}

              {activeTab === 'us' && !showInsights && !showLibrary && showCareInUs && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowCareInUs(false)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl btn-secondary text-xs font-semibold cursor-pointer"
                  >
                    {t('common.back')}
                  </button>
                  <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                    <LazyCareTab
                      coupleTimezone={coupleTimezone}
                      todayIso={todayIso}
                      me={me}
                      partner={partner}
                      forecastRange={liveForecastRange}
                      onProfileUpdated={onProfileUpdated}
                      onOpenGuide={(id) => onOpenGuide(id)}
                    />
                  </Suspense>
                </div>
              )}

              {activeTab === 'us' && !showInsights && !showLibrary && !showCareInUs && (
                <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                  <LazyUsTab
                    coupleId={coupleId}
                    coupleTimezone={coupleTimezone}
                    todayIso={todayIso}
                    onUpdateTimezone={onUpdateTimezone}
                    me={me}
                    partner={partner}
                    onProfileUpdated={onProfileUpdated}
                    onOpenCare={() => setShowCareInUs(true)}
                    onOpenSearch={() => {
                      onChangeShowGames(false);
                      onChangeShowInsights(false);
                      onCloseLibrary();
                      onChangeShowSearch(true);
                    }}
                    onOpenInsights={() => onChangeShowInsights(true)}
                    onOpenLibrary={() => onOpenGuide(null)}
                    onLeaveSpace={onLeaveSpace}
                    onSignOut={onSignOut}
                  />
                </Suspense>
              )}
            </div>
          </ViewTransition>
        )}
      </main>

      {!isChatFocused && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-40 px-3 pt-1 pointer-events-none"
          style={{ paddingBottom: 'calc(0.75rem + var(--vv-keyboard-inset, 0px))' }}
        >
          <div className="max-w-lg mx-auto surface-card rounded-2xl p-1 grid grid-cols-5 gap-1 pointer-events-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key && !showSearch && !showGames && !showWatch;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateTab(item.key)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition duration-[var(--duration-fast)] ease-slow cursor-pointer ${
                    active
                      ? 'bg-raised text-accent border border-accent'
                      : 'text-muted hover:text-fg border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span className="text-[11px] font-medium">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {quickActionsMounted && (
        <OverlayErrorBoundary
          fallbackLabel={t('app.overlayError')}
          dismissLabel={t('common.close')}
          onReset={() => setQuickActionsOpen(false)}
        >
          <Suspense fallback={null}>
            <LazyQuickActionsDrawer
              open={quickActionsOpen}
              onOpenChange={setQuickActionsOpen}
              onSelectAction={handleQuickAction}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}

      {paletteMounted && (
        <OverlayErrorBoundary
          fallbackLabel={t('app.overlayError')}
          dismissLabel={t('common.close')}
          onReset={() => setPaletteOpen(false)}
        >
          <Suspense fallback={null}>
            <LazySearchPalette
              open={paletteOpen}
              onOpenChange={setPaletteOpen}
              onNavigate={handlePaletteNavigate}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}

      {children}
    </div>
  );
}
