import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CircleDot, RefreshCw, XCircle } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import { ScratchOffCoupon } from './components/ScratchOffCoupon';
import { SoundToggleButton } from './components/SoundToggleButton';
import { playGameSound } from './lib/soundEngine';
import type { GameSessionRow } from './gameTypes';
import {
  cancelGameSession,
  claimGameReward,
  getGameSession,
  playMancalaPit,
} from './gamesRepo';
import {
  mancalaBottomRowPits,
  mancalaStoreIndex,
  mancalaTopRowPits,
  parseMancalaPublicState,
} from './mancalaLogic';

interface MancalaGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

export function MancalaGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: MancalaGameProps) {
  const { t, formatNumber } = useI18n();
  const state = useMemo(() => parseMancalaPublicState(session.public_state), [session.public_state]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isPlayerA = session.player_a === me.id;
  const myStoreIdx = mancalaStoreIndex(isPlayerA);
  const oppStoreIdx = mancalaStoreIndex(!isPlayerA);
  const bottomPits = mancalaBottomRowPits(isPlayerA);
  const topPits = mancalaTopRowPits(isPlayerA);

  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const isDraw = session.status === 'completed' && session.winner_id === null;

  const refresh = useCallback(async () => {
    const { data, error } = await getGameSession(session.id);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data);
  }, [session.id, onSessionUpdated]);

  useEffect(() => {
    if (refreshTick > 0) void refresh();
  }, [refreshTick, refresh]);

  async function handlePitClick(pit: number) {
    if (!isMyTurn || busy || (state.pits[pit] ?? 0) <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    playGameSound('step');
    const { data, error } = await playMancalaPit(session.id, pit);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      const res = data.move.result as { captured?: number; free_turn?: boolean } | null;
      if (data.session.status === 'completed' && data.session.winner_id === me.id) {
        playGameSound('win');
      } else if ((res?.captured ?? 0) > 0) {
        playGameSound('capture');
      } else if (res?.free_turn) {
        playGameSound('coin');
      }
      onSessionUpdated(data.session);
    }
  }

  async function handleClaimReward() {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await claimGameReward(session.id);
    setBusy(false);
    if (error) setErrorMsg(error);
    else if (data) {
      playGameSound('coin');
      onSessionUpdated(data.session);
    }
  }

  async function handleCancel() {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await cancelGameSession(session.id);
    setBusy(false);
    setConfirmCancel(false);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data);
  }

  return (
    <div className="games-theme space-y-3.5 pb-8">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-fg flex items-center gap-1.5 cursor-pointer hover:border-accent"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('games.backToHub')}</span>
        </button>
        <div className="flex items-center gap-2">
          <SoundToggleButton />
          <button
            type="button"
            onClick={() => void refresh()}
            aria-label={t('games.refreshAria')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="games-table rounded-2xl p-3.5 space-y-2.5">
        <h2 className="font-display text-2xl font-semibold text-fg flex items-center gap-2 break-words">
          <CircleDot className="w-5 h-5 text-accent shrink-0" />
          <span>{t('games.mancalaTitle')}</span>
        </h2>

        <div
          className={`rounded-xl px-3 py-2 ${
            isMyTurn ? 'games-turn-banner' : 'games-turn-banner-wait'
          }`}
        >
          <p className="text-xs font-semibold text-fg flex items-center gap-2 break-words">
            {isMyTurn && <span className="games-turn-dot shrink-0" aria-hidden="true" />}
            <span>
              {session.status === 'completed'
                ? isWinner
                  ? t('games.youWon')
                  : isDraw
                    ? t('games.mancalaDraw')
                    : t('games.partnerWon', { partner: partner.display_name })
                : session.status === 'cancelled'
                  ? t('games.matchCancelled')
                  : isMyTurn
                    ? state.free_turn
                      ? t('games.mancalaFreeTurn')
                      : t('games.yourTurn')
                    : t('games.partnerTurn', { partner: partner.display_name })}
            </span>
          </p>
        </div>

        {state.captured > 0 && (
          <p className="text-xs text-accent break-words">
            {t('games.mancalaCaptured', { count: formatNumber(state.captured) })}
          </p>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Mancala Board oriented with current player's pits on the bottom */}
      <div className="games-table rounded-2xl p-3 space-y-2">
        <p className="text-[11px] text-muted text-center break-words">
          {partner.display_name} ({formatNumber(state.pits[oppStoreIdx] ?? 0)})
        </p>
        <div className="grid grid-cols-[44px_1fr_44px] gap-2 items-stretch">
          {/* Opponent Store (left) */}
          <div className="mancala-store rounded-2xl flex flex-col items-center justify-center p-1">
            <span className="font-display text-xl font-semibold text-fg tabular-nums">
              {formatNumber(state.pits[oppStoreIdx] ?? 0)}
            </span>
          </div>

          {/* 2 x 6 Pits */}
          <div className="space-y-2">
            <div className="grid grid-cols-6 gap-1.5">
              {topPits.map((pitIdx) => (
                <div
                  key={pitIdx}
                  className="mancala-pit aspect-square min-h-[44px] rounded-full flex items-center justify-center"
                  aria-label={t('games.mancalaPitAria', {
                    count: formatNumber(state.pits[pitIdx] ?? 0),
                  })}
                >
                  <span className="text-sm font-semibold text-muted tabular-nums">
                    {formatNumber(state.pits[pitIdx] ?? 0)}
                  </span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {bottomPits.map((pitIdx) => {
                const count = state.pits[pitIdx] ?? 0;
                const playable = isMyTurn && !busy && count > 0;
                return (
                  <button
                    key={pitIdx}
                    type="button"
                    disabled={!playable}
                    onClick={() => void handlePitClick(pitIdx)}
                    aria-label={t('games.mancalaPitAria', { count: formatNumber(count) })}
                    className={`mancala-pit aspect-square min-h-[44px] rounded-full flex items-center justify-center tabular-nums text-sm font-semibold ${
                      playable
                        ? 'mancala-pit-playable cursor-pointer text-fg'
                        : 'text-muted cursor-not-allowed opacity-75'
                    }`}
                  >
                    {formatNumber(count)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* My Store (right) */}
          <div className="mancala-store mancala-store-me rounded-2xl flex flex-col items-center justify-center p-1">
            <span className="font-display text-xl font-semibold text-fg tabular-nums">
              {formatNumber(state.pits[myStoreIdx] ?? 0)}
            </span>
          </div>
        </div>
        <p className="text-[11px] text-accent text-center break-words">
          {me.display_name} ({formatNumber(state.pits[myStoreIdx] ?? 0)})
        </p>
      </div>

      {session.status === 'completed' && session.reward_title && (
        <div className="games-table rounded-2xl p-4">
          {isWinner || session.reward_coupon_id ? (
            <ScratchOffCoupon
              title={session.reward_title}
              description={session.reward_description}
              claimed={Boolean(session.reward_coupon_id)}
              canClaim={isWinner && !session.reward_coupon_id}
              busy={busy}
              celebrateOnMount={isWinner}
              onClaim={() => void handleClaimReward()}
            />
          ) : (
            <p className="text-xs text-muted break-words">
              {t('games.rewardPendingWinner', { partner: partner.display_name })}
            </p>
          )}
        </div>
      )}

      {session.status === 'active' && (
        <div className="pt-1">
          {!confirmCancel ? (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="w-full min-h-[44px] rounded-xl border border-line bg-surface text-xs text-muted hover:text-fg hover:border-accent flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4 shrink-0" />
              <span className="break-words">{t('games.cancelMatch')}</span>
            </button>
          ) : (
            <div className="games-table rounded-2xl p-3 space-y-2">
              <p className="text-xs text-muted break-words">{t('games.cancelConfirmText')}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="min-h-[44px] rounded-xl border border-line bg-page text-xs text-fg cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCancel()}
                  className="min-h-[44px] btn-secondary rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                >
                  {t('games.cancelConfirmAction')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
