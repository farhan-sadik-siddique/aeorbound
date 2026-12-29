import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Contrast, RefreshCw, XCircle } from 'lucide-react';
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
  placeReversiDisc,
} from './gamesRepo';
import { getLegalReversiMoves, parseReversiPublicState } from './reversiLogic';

interface ReversiGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

export function ReversiGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: ReversiGameProps) {
  const { t, formatNumber } = useI18n();
  const state = useMemo(() => parseReversiPublicState(session.public_state), [session.public_state]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const isDraw = session.status === 'completed' && session.winner_id === null;

  const legalMoves = useMemo(
    () => (isMyTurn ? getLegalReversiMoves(state.board, me.id, partner.id) : new Set<string>()),
    [isMyTurn, state.board, me.id, partner.id]
  );

  const myScore = state.scores[me.id] ?? 0;
  const partnerScore = state.scores[partner.id] ?? 0;

  const refresh = useCallback(async () => {
    const { data, error } = await getGameSession(session.id);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data);
  }, [session.id, onSessionUpdated]);

  useEffect(() => {
    if (refreshTick > 0) void refresh();
  }, [refreshTick, refresh]);

  async function handlePlace(row: number, col: number) {
    if (!isMyTurn || busy || !legalMoves.has(`${row},${col}`)) return;
    setBusy(true);
    setErrorMsg(null);
    playGameSound('step');
    const { data, error } = await placeReversiDisc(session.id, row, col);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      if (data.session.status === 'completed' && data.session.winner_id === me.id) {
        playGameSound('win');
      } else {
        playGameSound('cardFlip');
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
          <Contrast className="w-5 h-5 text-accent shrink-0" />
          <span>{t('games.reversiTitle')}</span>
        </h2>

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-raised border border-line p-2">
            <p className="text-[11px] text-muted break-words">{me.display_name}</p>
            <p className="font-display text-xl font-semibold text-fg tabular-nums">
              {formatNumber(myScore)}
            </p>
          </div>
          <div className="rounded-xl bg-raised border border-line p-2">
            <p className="text-[11px] text-muted break-words">{partner.display_name}</p>
            <p className="font-display text-xl font-semibold text-fg tabular-nums">
              {formatNumber(partnerScore)}
            </p>
          </div>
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
                    ? t('games.reversiDraw')
                    : t('games.partnerWon', { partner: partner.display_name })
                : session.status === 'cancelled'
                  ? t('games.matchCancelled')
                  : isMyTurn
                    ? t('games.yourTurn')
                    : t('games.partnerTurn', { partner: partner.display_name })}
            </span>
          </p>
        </div>

        {state.passed_player_id && session.status === 'active' && (
          <p className="text-xs text-accent break-words">
            {t('games.reversiForcedPass', {
              player: state.passed_player_id === me.id ? me.display_name : partner.display_name,
            })}
          </p>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      <div className="games-table rounded-2xl p-2.5">
        <div className="grid grid-cols-8 gap-0.5 max-w-[360px] mx-auto">
          {state.board.map((rowArr, r) =>
            rowArr.map((cell, c) => {
              const isLegal = legalMoves.has(`${r},${c}`);
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={!isLegal || busy}
                  onClick={() => void handlePlace(r, c)}
                  aria-label={t('games.reversiCellAria', {
                    row: formatNumber(r + 1),
                    col: formatNumber(c + 1),
                  })}
                  className={`reversi-cell aspect-square flex items-center justify-center ${
                    isLegal ? 'reversi-cell-legal cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {cell ? (
                    <span
                      className={`reversi-disc ${
                        cell === me.id ? 'reversi-disc-a' : 'reversi-disc-b'
                      }`}
                    />
                  ) : isLegal ? (
                    <span className="reversi-hint-dot" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })
          )}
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
