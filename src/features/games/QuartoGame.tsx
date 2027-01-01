import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Boxes, RefreshCw, XCircle } from 'lucide-react';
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
  placeQuartoPiece,
  selectQuartoPiece,
} from './gamesRepo';
import { decodeQuartoPiece, parseQuartoPublicState } from './quartoLogic';

interface QuartoGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

/**
 * Renders a Quarto piece with 4 distinct non-color-only visual cues:
 * tall/short height, round/square silhouette, solid/hollow core, and contrasting accent/surface tone.
 */
function QuartoPieceGlyph({ piece, size = 34 }: { piece: number; size?: number }) {
  const tr = decodeQuartoPiece(piece);
  const h = tr.tall ? 34 : 22;
  const w = tr.tall ? 26 : 24;
  const y = 40 - h;
  const fill = tr.dark ? 'var(--game-p2)' : 'var(--game-die-face)';
  const stroke = tr.dark ? 'var(--game-highlight)' : 'var(--game-shadow)';

  return (
    <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true">
      {tr.round ? (
        <rect
          x={(44 - w) / 2}
          y={y}
          width={w}
          height={h}
          rx={w / 2}
          fill={fill}
          stroke={stroke}
          strokeWidth={2.2}
        />
      ) : (
        <rect
          x={(44 - w) / 2}
          y={y}
          width={w}
          height={h}
          rx={3}
          fill={fill}
          stroke={stroke}
          strokeWidth={2.2}
        />
      )}
      {!tr.solid && (
        <circle cx={22} cy={y + h / 2} r={5} fill="var(--page)" stroke={stroke} strokeWidth={1.8} />
      )}
    </svg>
  );
}

export function QuartoGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: QuartoGameProps) {
  const { t, formatNumber } = useI18n();
  const state = useMemo(() => parseQuartoPublicState(session.public_state), [session.public_state]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const isDraw = session.status === 'completed' && session.winner_id === null;

  const winningSet = useMemo(() => {
    const set = new Set<string>();
    for (const [r, c] of state.winning_cells ?? []) set.add(`${r},${c}`);
    return set;
  }, [state.winning_cells]);

  const traitLabel = (piece: number) => {
    const tr = decodeQuartoPiece(piece);
    return [
      tr.tall ? t('games.quartoTall') : t('games.quartoShort'),
      tr.dark ? t('games.quartoDark') : t('games.quartoLight'),
      tr.round ? t('games.quartoRound') : t('games.quartoSquare'),
      tr.solid ? t('games.quartoSolid') : t('games.quartoHollow'),
    ].join(', ');
  };

  const refresh = useCallback(async () => {
    const { data, error } = await getGameSession(session.id);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data);
  }, [session.id, onSessionUpdated]);

  useEffect(() => {
    if (refreshTick > 0) void refresh();
  }, [refreshTick, refresh]);

  async function handleSelectPiece(piece: number) {
    if (!isMyTurn || state.phase !== 'select_piece' || busy) return;
    setBusy(true);
    setErrorMsg(null);
    playGameSound('cardFlip');
    const { data, error } = await selectQuartoPiece(session.id, piece);
    setBusy(false);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data.session);
  }

  async function handlePlaceSquare(row: number, col: number) {
    if (!isMyTurn || state.phase !== 'place_piece' || busy || state.board[row]?.[col] !== null) return;
    setBusy(true);
    setErrorMsg(null);
    playGameSound('step');
    const { data, error } = await placeQuartoPiece(session.id, row, col);
    setBusy(false);
    if (error) setErrorMsg(error);
    else if (data) {
      if (data.session.status === 'completed' && data.session.winner_id === me.id) {
        playGameSound('win');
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
          <Boxes className="w-5 h-5 text-accent shrink-0" />
          <span>{t('games.quartoTitle')}</span>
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
                    ? t('games.quartoDraw')
                    : t('games.partnerWon', { partner: partner.display_name })
                : session.status === 'cancelled'
                  ? t('games.matchCancelled')
                  : isMyTurn
                    ? state.phase === 'place_piece'
                      ? t('games.quartoPlacePrompt')
                      : t('games.quartoPickPrompt')
                    : t('games.partnerTurn', { partner: partner.display_name })}
            </span>
          </p>
        </div>

        {state.pending_piece !== null && session.status === 'active' && (
          <div className="rounded-xl bg-raised border border-accent px-3 py-2 flex items-center gap-3">
            <QuartoPieceGlyph piece={state.pending_piece} size={40} />
            <div className="min-w-0">
              <p className="text-xs text-accent font-medium">{t('games.quartoHandedLabel')}</p>
              <p className="text-xs text-fg break-words">{traitLabel(state.pending_piece)}</p>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* 4x4 Board */}
      <div className="games-table rounded-2xl p-3">
        <div className="grid grid-cols-4 gap-2 max-w-[280px] mx-auto">
          {state.board.map((rowArr, r) =>
            rowArr.map((piece, c) => {
              const isWin = winningSet.has(`${r},${c}`);
              const canPlace = isMyTurn && state.phase === 'place_piece' && piece === null && !busy;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={!canPlace}
                  onClick={() => void handlePlaceSquare(r, c)}
                  aria-label={
                    piece !== null
                      ? traitLabel(piece)
                      : t('games.quartoSquareAria', {
                          row: formatNumber(r + 1),
                          col: formatNumber(c + 1),
                        })
                  }
                  className={`quarto-cell aspect-square min-h-[54px] rounded-xl flex items-center justify-center ${
                    isWin
                      ? 'quarto-cell-win'
                      : canPlace
                        ? 'quarto-cell-open cursor-pointer'
                        : ''
                  }`}
                >
                  {piece !== null ? <QuartoPieceGlyph piece={piece} size={38} /> : null}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Shared piece tray */}
      {session.status === 'active' && (
        <div className="games-table rounded-2xl p-3 space-y-2">
          <p className="text-xs text-accent font-medium break-words">
            {t('games.quartoTrayTitle')}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {state.available_pieces.map((piece) => {
              const canPick = isMyTurn && state.phase === 'select_piece' && !busy;
              return (
                <button
                  key={piece}
                  type="button"
                  disabled={!canPick}
                  onClick={() => void handleSelectPiece(piece)}
                  aria-label={traitLabel(piece)}
                  className={`quarto-tray-item min-h-[52px] rounded-xl flex flex-col items-center justify-center p-1 ${
                    canPick ? 'quarto-cell-open cursor-pointer' : 'opacity-65 cursor-not-allowed'
                  }`}
                >
                  <QuartoPieceGlyph piece={piece} size={32} />
                </button>
              );
            })}
          </div>
        </div>
      )}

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
