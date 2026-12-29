import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, CircleDot, RefreshCw, XCircle } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import { ScratchOffCoupon } from './components/ScratchOffCoupon';
import { SoundToggleButton } from './components/SoundToggleButton';
import { playGameSound } from './lib/soundEngine';
import type { GameSessionRow } from './gameTypes';
import {
  cancelGameSession,
  claimGameReward,
  dropFourInRowDisc,
  getGameSession,
} from './gamesRepo';
import {
  cellCoordKey,
  isColumnPlayable,
  parseFourInRowPublicState,
} from './fourInRowLogic';

interface FourInRowGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

export function FourInRowGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: FourInRowGameProps) {
  const { t } = useI18n();
  const state = useMemo(() => parseFourInRowPublicState(session.public_state), [session.public_state]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const isDraw = session.status === 'completed' && session.winner_id === null;

  const winningSet = useMemo(() => {
    const set = new Set<string>();
    for (const [r, c] of state.winning_cells ?? []) {
      set.add(cellCoordKey(r, c));
    }
    return set;
  }, [state.winning_cells]);

  const refresh = useCallback(async () => {
    const { data, error } = await getGameSession(session.id);
    if (error) {
      setErrorMsg(error);
    } else if (data) {
      onSessionUpdated(data);
    }
  }, [session.id, onSessionUpdated]);

  useEffect(() => {
    if (refreshTick > 0) void refresh();
  }, [refreshTick, refresh]);

  async function handleDrop(col: number) {
    if (!isMyTurn || busy || !isColumnPlayable(state.board, col)) return;
    setBusy(true);
    setErrorMsg(null);
    playGameSound('step');
    const { data, error } = await dropFourInRowDisc(session.id, col);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      if (data.session.status === 'completed' && data.session.winner_id === me.id) {
        playGameSound('win');
      } else {
        playGameSound('capture');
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
          <span>{t('games.fourInRowTitle')}</span>
        </h2>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full ludo-swatch-a" aria-hidden="true" />
            <span>{me.display_name}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full ludo-swatch-b" aria-hidden="true" />
            <span>{partner.display_name}</span>
          </span>
        </div>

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
                    ? t('games.fourInRowDraw')
                    : t('games.partnerWon', { partner: partner.display_name })
                : session.status === 'cancelled'
                  ? t('games.matchCancelled')
                  : isMyTurn
                    ? t('games.yourTurn')
                    : t('games.partnerTurn', { partner: partner.display_name })}
            </span>
          </p>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      <div className="games-table rounded-2xl p-3 space-y-2">
        {/* Column drop buttons */}
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: state.cols }, (_, col) => {
            const playable = isMyTurn && !busy && isColumnPlayable(state.board, col);
            return (
              <button
                key={col}
                type="button"
                disabled={!playable}
                onClick={() => void handleDrop(col)}
                aria-label={t('games.fourInRowDropAria', { col: String(col + 1) })}
                className="min-h-[44px] rounded-xl bg-raised border border-line text-accent flex items-center justify-center cursor-pointer hover:border-accent disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            );
          })}
        </div>

        {/* 6x7 gravity grid */}
        <div className="fia-board">
          <div className="grid grid-cols-7 gap-1.5">
            {state.board.map((rowArr, r) =>
              rowArr.map((cell, c) => {
                const isWinCell = winningSet.has(cellCoordKey(r, c));
                const ownerCls =
                  cell === me.id ? 'fia-disc-a' : cell ? 'fia-disc-b' : '';
                return (
                  <div
                    key={`${r}-${c}`}
                    className="fia-slot aspect-square p-0.5 flex items-center justify-center"
                  >
                    {cell ? (
                      <span
                        className={`fia-disc ${ownerCls} ${isWinCell ? 'fia-disc-win' : ''}`}
                      />
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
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
