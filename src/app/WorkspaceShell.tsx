import { Suspense, lazy, type ReactNode } from 'react';
import {
  Compass,
  Gamepad2,
  Home,
  Mail,
  MessageCircle,
  Moon,
  Search,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { OFFLINE_SAVED_STATUS } from '../lib/offline';
import type { ConsentMap } from '../lib/events';
import type { StorySubTab } from '../features/story/StoryTab';
import { ModelConsentCard } from '../features/events';
import type { TargetRetentionOption } from '../features/insights/liveAdapters';
import type { UpdateTimezoneResult } from '../features/couple/useCoupleTimezone';
import type { CoupleSettings, Profile, SparkEvent } from '../types';
import type { ConversationCard } from '../data/cards';
import { ScreenFallback } from './ScreenFallback';

export type TabKey = 'home' | 'story' | 'together' | 'care' | 'us';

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
  showChat: boolean;
  onChangeShowChat: (show: boolean) => void;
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
  showChat,
  onChangeShowChat,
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

  const navItems: Array<{ key: TabKey; label: string; icon: typeof Home }> = [
    { key: 'home', label: t('nav.home'), icon: Home },
    { key: 'story', label: t('nav.story'), icon: Mail },
    { key: 'together', label: t('nav.together'), icon: Compass },
    { key: 'care', label: t('nav.care'), icon: Moon },
    { key: 'us', label: t('nav.us'), icon: Users },
  ];

  function handleOpenSearchEntry(sourceTable: string) {
    onChangeShowSearch(false);
    onChangeShowInsights(false);
    onCloseLibrary();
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
      onChangeTab('together');
    } else {
      onChangeTab('us');
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center bg-page text-fg">
      <main className={showChat ? 'w-full flex-1 min-h-0' : 'w-full max-w-lg px-4 pt-4 pb-28 flex-1'}>
        {!showSearch && !showChat && !showGames && (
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
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onChangeShowSearch(false);
                  onChangeShowChat(false);
                  onChangeShowGames(true);
                }}
                aria-label={t('app.gamesAria')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Gamepad2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeShowSearch(false);
                  onChangeShowGames(false);
                  onChangeShowChat(true);
                }}
                aria-label={t('app.chatAria')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <MessageCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeShowChat(false);
                  onChangeShowGames(false);
                  onChangeShowSearch(true);
                }}
                aria-label={t('app.searchAria')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {showGames ? (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyGamesHubScreen
              coupleId={coupleId}
              me={me}
              partner={partner}
              onBack={() => onChangeShowGames(false)}
            />
          </Suspense>
        ) : showChat ? (
          <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
            <LazyChatScreen
              coupleId={coupleId}
              me={me}
              partner={partner}
              onBack={() => onChangeShowChat(false)}
              onOpenSecurity={() => {
                onChangeShowChat(false);
                onChangeShowSearch(false);
                onChangeShowInsights(false);
                onCloseLibrary();
                onChangeTab('us');
              }}
              onStartCall={onStartCall}
              callLogVersion={callLogVersion}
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
          <>
            {activeTab === 'home' && (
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
                  repairRevisitSlot={repairRevisitSlot}
                />
              </Suspense>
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
                  onOpenGuide={(id) => onOpenGuide(id)}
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
                  onProfileUpdated={onProfileUpdated}
                  onOpenGuide={(id) => onOpenGuide(id)}
                />
              </Suspense>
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

            {activeTab === 'us' && !showInsights && !showLibrary && (
              <Suspense fallback={<ScreenFallback label={t('app.opening')} />}>
                <LazyUsTab
                  coupleId={coupleId}
                  coupleTimezone={coupleTimezone}
                  todayIso={todayIso}
                  onUpdateTimezone={onUpdateTimezone}
                  me={me}
                  partner={partner}
                  onProfileUpdated={onProfileUpdated}
                  onOpenInsights={() => onChangeShowInsights(true)}
                  onOpenLibrary={() => onOpenGuide(null)}
                  onLeaveSpace={onLeaveSpace}
                  onSignOut={onSignOut}
                />
              </Suspense>
            )}
          </>
        )}
      </main>

      {!showChat && (
        <nav className="fixed bottom-0 left-0 right-0 z-40 px-3 pb-3 pt-1 pointer-events-none">
          <div className="max-w-lg mx-auto surface-card rounded-2xl p-1 grid grid-cols-5 gap-1 pointer-events-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key && !showSearch && !showChat && !showGames;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onChangeTab(item.key);
                    onChangeShowInsights(false);
                    onCloseLibrary();
                    onChangeShowSearch(false);
                    onChangeShowChat(false);
                    onChangeShowGames(false);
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
      )}

      {children}
    </div>
  );
}
