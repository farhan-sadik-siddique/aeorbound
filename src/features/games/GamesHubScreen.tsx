import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Gamepad2, Lock, Plus, RefreshCw } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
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

const LazyRansomLudoGame = lazy(() =>
  import('./RansomLudoGame').then((m) => ({ default: m.RansomLudoGame }))
);

const LazyOurLittleEmpireGame = lazy(() =>
  import('./OurLittleEmpireGame').then((m) => ({ default: m.OurLittleEmpireGame }))
);

interface GamesHubScreenProps {
  coupleId: string;
  me: Profile;
  partner: Profile;
  onBack: () => void;
}

export function GamesHubScreen({ coupleId, me, partner, onBack }: GamesHubScreenProps) {
  const { t } = useI18n();
  const [sessions, setSessions] = useState<GameSessionRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creatingKind, setCreatingKind] = useState<GameKind | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rewardTitles, setRewardTitles] = useState<Record<string, string>>({});
  const [rewardDescs, setRewardDescs] = useState<Record<string, string>>({});
  const [refreshTick, setRefreshTick] = useState(0);

  const loadSessions = useCallback(async () => {
    setErrorMsg(null);
    const { data, error } = await listGameSessions(coupleId);
    if (error) {
      setErrorMsg(error);
    } else {
      setSessions(data);
    }
    setLoading(false);
  }, [coupleId]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const { notifySessionUpdated } = useGamesChannel({
    coupleId,
    onSignal: () => {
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
      notifySessionUpdated(next.id);
    },
    [notifySessionUpdated]
  );

  async function handleStartGame(e: React.FormEvent, kind: GameKind) {
    e.preventDefault();
    setCreatingKind(kind);
    setErrorMsg(null);
    const { data, error } = await createGameSession(
      kind,
      rewardTitles[kind] ?? '',
      rewardDescs[kind] ?? ''
    );
    setCreatingKind(null);
    if (error) {
      setErrorMsg(error);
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
    );
  }

  if (selectedSession && selectedSession.kind === 'ransom_ludo') {
    return (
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
    );
  }

  if (selectedSession && selectedSession.kind === 'our_little_empire') {
    return (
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
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-fg flex items-center gap-1.5 cursor-pointer hover:border-accent"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="break-words">{t('common.back')}</span>
        </button>

        <button
          type="button"
          onClick={() => void loadSessions()}
          aria-label={t('games.refreshAria')}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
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
            <div key={entry.kind} className="surface-card rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-display text-xl font-semibold text-fg break-words">
                    {t(entry.titleKey)}
                  </h3>
                  <p className="text-xs text-muted break-words">{t(entry.descriptionKey)}</p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-muted shrink-0">
                  {isPlayable ? t('games.playableBadge') : t('games.comingSoonBadge')}
                </span>
              </div>

              {isPlayable ? (
                <form
                  onSubmit={(e) => void handleStartGame(e, entry.kind)}
                  className="space-y-2.5 pt-1 border-t border-line"
                >
                  <p className="text-xs text-accent break-words pt-2">{t('games.rewardOptionalLabel')}</p>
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
                  <button
                    type="submit"
                    disabled={creatingKind !== null}
                    className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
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

      {/* Matches list */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <h3 className="text-xs text-accent break-words">{t('games.matchesTitle')}</h3>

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
                    onClick={() => setSelectedId(s.id)}
                    className="w-full min-h-[44px] rounded-xl bg-raised border border-line hover:border-accent px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-fg break-words">{title}</p>
                      <p className="text-xs text-muted break-words">
                        {isMyTurn ? t('games.yourTurn') : statusLabel}
                      </p>
                    </div>
                    <span className="text-xs text-accent shrink-0">{t('games.openMatch')}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
