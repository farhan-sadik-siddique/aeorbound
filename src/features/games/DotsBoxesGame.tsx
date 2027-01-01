import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Grid3X3, RefreshCw, XCircle } from 'lucide-react';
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
  placeDotsBoxesEdge,
} from './gamesRepo';
import {
  edgeKey,
  parseDotsBoxesPublicState,
  type EdgeOrient,
} from './dotsBoxesLogic';

interface DotsBoxesGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

const PAD = 26;
const STEP = 58;

export function DotsBoxesGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: DotsBoxesGameProps) {
  const { t } = useI18n();
  const state = useMemo(() => parseDotsBoxesPublicState(session.public_state), [session.public_state]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const isDraw = session.status === 'completed' && session.winner_id === null;

  const myInitial = (me.display_name || 'A').slice(0, 1).toUpperCase();
  const partnerInitial = (partner.display_name || 'B').slice(0, 1).toUpperCase();
  const myScore = state.scores[me.id] ?? 0;
  const partnerScore = state.scores[partner.id] ?? 0;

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

  async function handleEdge(orient: EdgeOrient, row: number, col: number) {
    if (!isMyTurn || busy) return;
    const key = edgeKey(row, col);
    if (orient === 'h' && state.h_edges[key]) return;
    if (orient === 'v' && state.v_edges[key]) return;

    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await placeDotsBoxesEdge(session.id, orient, row, col);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      const closed = (data.move.result as { closed_boxes?: string[] } | null)?.closed_boxes ?? [];
      if (data.session.status === 'completed' && data.session.winner_id === me.id) {
        playGameSound('win');
      } else if (closed.length > 0) {
        playGameSound('capture');
      } else {
        playGameSound('step');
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

  const width = PAD * 2 + state.cols * STEP;
  const height = PAD * 2 + state.rows * STEP;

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
          <Grid3X3 className="w-5 h-5 text-accent shrink-0" />
          <span>{t('games.dotsBoxesTitle')}</span>
        </h2>

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-raised border border-line p-2">
            <p className="text-[11px] text-muted break-words">{me.display_name} ({myInitial})</p>
            <p className="font-display text-xl font-semibold text-fg tabular-nums">{myScore}</p>
          </div>
          <div className="rounded-xl bg-raised border border-line p-2">
            <p className="text-[11px] text-muted break-words">{partner.display_name} ({partnerInitial})</p>
            <p className="font-display text-xl font-semibold text-fg tabular-nums">{partnerScore}</p>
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
                    ? t('games.dotsBoxesDraw')
                    : t('games.partnerWon', { partner: partner.display_name })
                : session.status === 'cancelled'
                  ? t('games.matchCancelled')
                  : isMyTurn
                    ? state.bonus_turn
                      ? t('games.dotsBoxesBonusTurn')
                      : t('games.yourTurn')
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

      <div className="games-table rounded-2xl p-3 flex justify-center">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full max-w-[340px] h-auto select-none"
          role="group"
          aria-label={t('games.dotsBoxesTitle')}
        >
          {/* Filled boxes */}
          {Array.from({ length: state.rows }, (_, r) =>
            Array.from({ length: state.cols }, (_, c) => {
              const owner = state.boxes[edgeKey(r, c)];
              if (!owner) return null;
              const isMe = owner === me.id;
              return (
                <g key={`b-${r}-${c}`}>
                  <rect
                    x={PAD + c * STEP + 3}
                    y={PAD + r * STEP + 3}
                    width={STEP - 6}
                    height={STEP - 6}
                    rx={8}
                    className={isMe ? 'dots-boxes-box-a' : 'dots-boxes-box-b'}
                  />
                  <text
                    x={PAD + c * STEP + STEP / 2}
                    y={PAD + r * STEP + STEP / 2 + 6}
                    textAnchor="middle"
                    className="dots-boxes-box-label"
                  >
                    {isMe ? myInitial : partnerInitial}
                  </text>
                </g>
              );
            })
          )}

          {/* Horizontal edges */}
          {Array.from({ length: state.rows + 1 }, (_, r) =>
            Array.from({ length: state.cols }, (_, c) => {
              const key = edgeKey(r, c);
              const owner = state.h_edges[key];
              const x1 = PAD + c * STEP;
              const y = PAD + r * STEP;
              const x2 = x1 + STEP;
              const cls = owner
                ? owner === me.id
                  ? 'dots-boxes-edge-a'
                  : 'dots-boxes-edge-b'
                : 'dots-boxes-edge-idle';
              const interactive = isMyTurn && !owner && !busy;
              return (
                <g
                  key={`h-${key}`}
                  className={interactive ? 'dots-boxes-edge-hit cursor-pointer' : undefined}
                  role={interactive ? 'button' : undefined}
                  tabIndex={interactive ? 0 : undefined}
                  aria-label={t('games.dotsBoxesEdgeAria', {
                    row: String(r + 1),
                    col: String(c + 1),
                  })}
                  onClick={interactive ? () => void handleEdge('h', r, c) : undefined}
                  onKeyDown={
                    interactive
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void handleEdge('h', r, c);
                          }
                        }
                      : undefined
                  }
                >
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke="transparent" strokeWidth={24} />
                  <line x1={x1} y1={y} x2={x2} y2={y} className={cls} />
                </g>
              );
            })
          )}

          {/* Vertical edges */}
          {Array.from({ length: state.rows }, (_, r) =>
            Array.from({ length: state.cols + 1 }, (_, c) => {
              const key = edgeKey(r, c);
              const owner = state.v_edges[key];
              const x = PAD + c * STEP;
              const y1 = PAD + r * STEP;
              const y2 = y1 + STEP;
              const cls = owner
                ? owner === me.id
                  ? 'dots-boxes-edge-a'
                  : 'dots-boxes-edge-b'
                : 'dots-boxes-edge-idle';
              const interactive = isMyTurn && !owner && !busy;
              return (
                <g
                  key={`v-${key}`}
                  className={interactive ? 'dots-boxes-edge-hit cursor-pointer' : undefined}
                  role={interactive ? 'button' : undefined}
                  tabIndex={interactive ? 0 : undefined}
                  aria-label={t('games.dotsBoxesEdgeAria', {
                    row: String(r + 1),
                    col: String(c + 1),
                  })}
                  onClick={interactive ? () => void handleEdge('v', r, c) : undefined}
                  onKeyDown={
                    interactive
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void handleEdge('v', r, c);
                          }
                        }
                      : undefined
                  }
                >
                  <line x1={x} y1={y1} x2={x} y2={y2} stroke="transparent" strokeWidth={24} />
                  <line x1={x} y1={y1} x2={x} y2={y2} className={cls} />
                </g>
              );
            })
          )}

          {/* Corner dots */}
          {Array.from({ length: state.rows + 1 }, (_, r) =>
            Array.from({ length: state.cols + 1 }, (_, c) => (
              <circle
                key={`d-${r}-${c}`}
                cx={PAD + c * STEP}
                cy={PAD + r * STEP}
                r={5.5}
                className="dots-boxes-dot"
              />
            ))
          )}
        </svg>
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
