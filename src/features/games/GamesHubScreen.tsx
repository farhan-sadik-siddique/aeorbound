import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Boxes,
  CircleDot,
  Compass,
  Contrast,
  Dices,
  Disc3,
  Gamepad2,
  Grid3X3,
  Lock,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  Store,
  Swords,
  Type,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useDataSource } from '../../lib/dataSource';
import type { Profile } from '../../types';
import { SoundToggleButton } from './components/SoundToggleButton';
import {
  createDemoGameSession,
  isMissingGameMigrationError,
  SUPPORTED_GAME_KINDS,
} from './gameLaunchHelper';
import { GAME_REGISTRY, getGameRegistryEntry } from './gameRegistry';
import {
  GAME_MAX_REWARD_DESC,
  GAME_MAX_REWARD_TITLE,
  type GameKind,
  type GameSessionRow,
} from './gameTypes';
import { createGameSession, listGameSessions } from './gamesRepo';
import { useGamesChannel } from './useGamesChannel';
import { BuriedTreasureGame } from './BuriedTreasureGame';
import './gamesUI.css';

const LazyRansomLudoGame = lazy(() =>
  import('./RansomLudoGame').then((m) => ({ default: m.RansomLudoGame }))
);

const LazyOurLittleEmpireGame = lazy(() =>
  import('./OurLittleEmpireGame').then((m) => ({ default: m.OurLittleEmpireGame }))
);

const LazyMindSyncGame = lazy(() =>
  import('./MindSyncGame').then((m) => ({ default: m.MindSyncGame }))
);

const LazyWordRaceGame = lazy(() =>
  import('./WordRaceGame').then((m) => ({ default: m.WordRaceGame }))
);

const LazyDotsBoxesGame = lazy(() =>
  import('./DotsBoxesGame').then((m) => ({ default: m.DotsBoxesGame }))
);

const LazyFourInRowGame = lazy(() =>
  import('./FourInRowGame').then((m) => ({ default: m.FourInRowGame }))
);

const LazyMancalaGame = lazy(() =>
  import('./MancalaGame').then((m) => ({ default: m.MancalaGame }))
);

const LazyReversiGame = lazy(() =>
  import('./ReversiGame').then((m) => ({ default: m.ReversiGame }))
);

const LazyQuartoGame = lazy(() =>
  import('./QuartoGame').then((m) => ({ default: m.QuartoGame }))
);

const LazyChessGame = lazy(() =>
  import('./ChessGame').then((m) => ({ default: m.ChessGame }))
);

const LazyDateSpinnerModal = lazy(() =>
  import('../../ui/spinner/DateSpinnerModal').then((m) => ({ default: m.DateSpinnerModal }))
);

interface GamesHubScreenProps {
  coupleId: string;
  me: Profile;
  partner: Profile;
  onBack: () => void;
  onStartCall?: (kind: 'voice' | 'video') => void;
}

function gameIcon(kind: GameKind) {
  switch (kind) {
    case 'buried_treasure':
      return <Compass className="w-5 h-5 text-accent shrink-0" />;
    case 'ransom_ludo':
      return <Dices className="w-5 h-5 text-accent shrink-0" />;
    case 'our_little_empire':
      return <Store className="w-5 h-5 text-accent shrink-0" />;
    case 'mind_sync':
      return <Radio className="w-5 h-5 text-accent shrink-0" />;
    case 'word_race':
      return <Type className="w-5 h-5 text-accent shrink-0" />;
    case 'dots_boxes':
      return <Grid3X3 className="w-5 h-5 text-accent shrink-0" />;
    case 'four_in_a_row':
      return <CircleDot className="w-5 h-5 text-accent shrink-0" />;
    case 'mancala':
      return <CircleDot className="w-5 h-5 text-accent shrink-0" />;
    case 'reversi':
      return <Contrast className="w-5 h-5 text-accent shrink-0" />;
    case 'quarto':
      return <Boxes className="w-5 h-5 text-accent shrink-0" />;
    case 'chess':
      return <Swords className="w-5 h-5 text-accent shrink-0" />;
  }
}

export function GamesHubScreen({ coupleId, me, partner, onBack, onStartCall }: GamesHubScreenProps) {
  const { t } = useI18n();
  const isDemo = useDataSource() === 'demo';
  const [sessions, setSessions] = useState<GameSessionRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isDemo);
  const [creatingKind, setCreatingKind] = useState<GameKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorByKind, setErrorByKind] = useState<Partial<Record<GameKind, string>>>({});
  const [rewardTitles, setRewardTitles] = useState<Record<string, string>>({});
  const [rewardDescs, setRewardDescs] = useState<Record<string, string>>({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [spinnerOpen, setSpinnerOpen] = useState(false);

  const loadSessions = useCallback(async () => {
    if (isDemo) {
      setLoading(false);
      return;
    }
    setErrorMsg(null);
    const { data, error } = await listGameSessions(coupleId);
    if (error) {
      setErrorMsg(error);
    } else {
      setSessions(data);
    }
    setLoading(false);
  }, [coupleId, isDemo]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const { notifySessionUpdated } = useGamesChannel({
    coupleId: isDemo ? '' : coupleId,
    onSignal: () => {
      if (isDemo) return;
      void loadSessions();
      setRefreshTick((n) => n + 1);
    },
  });

  const handleSessionUpdated = useCallback(
    (next: GameSessionRow) => {
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === next.id);
        if (!exists) return [next, ...prev];
        return prev.map((s) => (s.id === next.id ? next : s));
      });
      if (!isDemo) notifySessionUpdated(next.id);
    },
    [isDemo, notifySessionUpdated]
  );

  async function handleStartGame(e: React.FormEvent, kind: GameKind) {
    e.preventDefault();
    setCreatingKind(kind);
    setErrorMsg(null);
    setErrorByKind((prev) => {
      const next = { ...prev };
      delete next[kind];
      return next;
    });

    if (isDemo) {
      const localSession = createDemoGameSession(
        kind,
        coupleId,
        me.id,
        partner.id,
        rewardTitles[kind] ?? '',
        rewardDescs[kind] ?? ''
      );
      setCreatingKind(null);
      setRewardTitles((prev) => ({ ...prev, [kind]: '' }));
      setRewardDescs((prev) => ({ ...prev, [kind]: '' }));
      handleSessionUpdated(localSession);
      setSelectedId(localSession.id);
      return;
    }

    const { data, error } = await createGameSession(
      kind,
      rewardTitles[kind] ?? '',
      rewardDescs[kind] ?? ''
    );
    setCreatingKind(null);
    if (error) {
      const formatted = isMissingGameMigrationError(error)
        ? t('games.gameUnavailableMigration')
        : error;
      setErrorMsg(formatted);
      setErrorByKind((prev) => ({ ...prev, [kind]: formatted }));
      return;
    }
    if (data) {
      setRewardTitles((prev) => ({ ...prev, [kind]: '' }));
      setRewardDescs((prev) => ({ ...prev, [kind]: '' }));
      handleSessionUpdated(data);
      setSelectedId(data.id);
    }
  }

  const selectedSession = selectedId ? sessions.find((s) => s.id === selectedId) ?? null : null;

  if (selectedSession && selectedSession.kind === 'buried_treasure') {
    return (
      <div className="games-theme">
        <BuriedTreasureGame
          session={selectedSession}
          me={me}
          partner={partner}
          refreshTick={refreshTick}
          onSessionUpdated={handleSessionUpdated}
          onBack={() => {
            setSelectedId(null);
            void loadSessions();
          }}
        />
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'ransom_ludo') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyRansomLudoGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'our_little_empire') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyOurLittleEmpireGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'mind_sync') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyMindSyncGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'word_race') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyWordRaceGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'dots_boxes') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyDotsBoxesGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'four_in_a_row') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyFourInRowGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'mancala') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyMancalaGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'reversi') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyReversiGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'quarto') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyQuartoGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (selectedSession && selectedSession.kind === 'chess') {
    return (
      <div className="games-theme">
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyChessGame
            session={selectedSession}
            me={me}
            partner={partner}
            refreshTick={refreshTick}
            onSessionUpdated={handleSessionUpdated}
            onBack={() => {
              setSelectedId(null);
              void loadSessions();
            }}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="games-theme space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-fg flex items-center gap-1.5 cursor-pointer hover:border-accent"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('common.back')}</span>
        </button>

        <div className="flex items-center gap-2">
          {onStartCall && (
            <button
              type="button"
              onClick={() => onStartCall('voice')}
              aria-label={t('games.coPlayCallAria')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-accent font-medium flex items-center gap-1.5 cursor-pointer hover:border-accent"
            >
              <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="break-words">{t('games.coPlayCall')}</span>
            </button>
          )}
          <SoundToggleButton />
          <button
            type="button"
            onClick={() => void loadSessions()}
            aria-label={t('games.refreshAria')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <h2 className="font-display text-3xl font-semibold text-fg flex items-center gap-2 break-words">
          <Gamepad2 className="w-6 h-6 text-accent shrink-0" />
          <span>{t('games.hubTitle')}</span>
        </h2>
        <p className="text-xs text-muted break-words">{t('games.hubSubtitle')}</p>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Registry cards */}
      <div className="space-y-3">
        {GAME_REGISTRY.map((entry) => {
          const isPlayable = entry.availability === 'playable';
          const titleVal = rewardTitles[entry.kind] ?? '';
          const descVal = rewardDescs[entry.kind] ?? '';
          const isCreatingThis = creatingKind === entry.kind;
          return (
            <div key={entry.kind} className="games-table rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-raised border border-line flex items-center justify-center shrink-0">
                    {gameIcon(entry.kind)}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="font-display text-xl font-semibold text-fg break-words">
                      {t(entry.titleKey)}
                    </h3>
                    <p className="text-xs text-muted break-words">{t(entry.descriptionKey)}</p>
                  </div>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-accent shrink-0">
                  {isPlayable ? t('games.playableBadge') : t('games.comingSoonBadge')}
                </span>
              </div>

              {isPlayable ? (
                <form
                  onSubmit={(e) => void handleStartGame(e, entry.kind)}
                  className="space-y-2.5 pt-2 border-t border-line"
                >
                  <p className="text-xs text-accent break-words">{t('games.rewardOptionalLabel')}</p>
                  <input
                    type="text"
                    maxLength={GAME_MAX_REWARD_TITLE}
                    value={titleVal}
                    onChange={(e) =>
                      setRewardTitles((prev) => ({ ...prev, [entry.kind]: e.target.value }))
                    }
                    placeholder={t('games.rewardTitlePlaceholder')}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                  />
                  {titleVal.trim().length > 0 && (
                    <input
                      type="text"
                      maxLength={GAME_MAX_REWARD_DESC}
                      value={descVal}
                      onChange={(e) =>
                        setRewardDescs((prev) => ({ ...prev, [entry.kind]: e.target.value }))
                      }
                      placeholder={t('games.rewardDescPlaceholder')}
                      className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                    />
                  )}
                  {errorByKind[entry.kind] && (
                    <div
                      role="alert"
                      className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg break-words"
                    >
                      {errorByKind[entry.kind]}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={creatingKind !== null}
                    className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="break-words">
                      {isCreatingThis ? t('common.loading') : t('games.startMatch')}
                    </span>
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-muted pt-1 border-t border-line">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span className="break-words">{t('games.reservedSlotNote')}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Tie-Breaker Spinner Entry */}
      <div className="games-table rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-raised border border-line flex items-center justify-center shrink-0">
            <Disc3 className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h3 className="font-display text-xl font-semibold text-fg break-words">
              {t('games.spinnerCardTitle')}
            </h3>
            <p className="text-xs text-muted break-words">{t('games.spinnerCardDesc')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSpinnerOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl btn-secondary text-xs font-semibold cursor-pointer shrink-0"
        >
          {t('games.spinnerOpen')}
        </button>
      </div>

      {/* Matches list */}
      <div className="games-table rounded-2xl p-4 space-y-3">
        <h3 className="text-xs text-accent font-medium break-words">{t('games.matchesTitle')}</h3>

        {loading ? (
          <p className="text-xs text-muted">{t('common.loading')}</p>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-muted break-words">{t('games.matchesEmpty')}</p>
        ) : (
          <ul className="space-y-2">
            {sessions.map((s) => {
              const entry = getGameRegistryEntry(s.kind);
              const title = entry ? t(entry.titleKey) : s.kind;
              const statusLabel =
                s.status === 'setup'
                  ? t('games.statusSetup')
                  : s.status === 'active'
                    ? t('games.statusActive')
                    : s.status === 'completed'
                      ? t('games.statusCompleted')
                      : t('games.statusCancelled');
              const isMyTurn = s.status === 'active' && s.current_turn_user_id === me.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!SUPPORTED_GAME_KINDS.has(s.kind)) {
                        setErrorMsg(t('games.gameUnavailableMigration'));
                        return;
                      }
                      setSelectedId(s.id);
                    }}
                    className={`w-full min-h-[44px] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer border transition-colors ${
                      isMyTurn
                        ? 'games-turn-banner hover:border-accent'
                        : 'bg-raised border-line hover:border-accent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {gameIcon(s.kind as GameKind)}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-fg break-words">{title}</p>
                        <p className={`text-xs break-words flex items-center gap-1.5 ${isMyTurn ? 'text-accent font-medium' : 'text-muted'}`}>
                          {isMyTurn && <span className="games-turn-dot shrink-0" aria-hidden="true" />}
                          <span>{isMyTurn ? t('games.yourTurn') : statusLabel}</span>
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-accent font-medium shrink-0">{t('games.openMatch')}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {spinnerOpen && (
        <Suspense fallback={<p className="text-xs text-muted p-4">{t('common.loading')}</p>}>
          <LazyDateSpinnerModal onClose={() => setSpinnerOpen(false)} initialPack="dares" />
        </Suspense>
      )}
    </div>
  );
}
