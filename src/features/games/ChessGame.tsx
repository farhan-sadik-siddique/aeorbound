import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { ArrowLeft, Flag, RefreshCw, Swords } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useDataSource } from '../../lib/dataSource';
import type { Profile } from '../../types';
import { ScratchOffCoupon } from './components/ScratchOffCoupon';
import { SoundToggleButton } from './components/SoundToggleButton';
import { playGameSound } from './lib/soundEngine';
import type { GameSessionRow } from './gameTypes';
import {
  claimGameReward,
  getGameSession,
  resignChessGame,
  submitChessMove,
} from './gamesRepo';
import {
  activeColorFromFen,
  parseChessPublicState,
  type ChessPromotion,
} from './chessLogic';
import { CUSTOM_CHESS_PIECES } from './chessPieces';

interface ChessGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

const PROMO_OPTIONS: ReadonlyArray<{ piece: ChessPromotion; labelKey: 'games.chessPromoQ' | 'games.chessPromoR' | 'games.chessPromoB' | 'games.chessPromoN' }> = [
  { piece: 'q', labelKey: 'games.chessPromoQ' },
  { piece: 'r', labelKey: 'games.chessPromoR' },
  { piece: 'b', labelKey: 'games.chessPromoB' },
  { piece: 'n', labelKey: 'games.chessPromoN' },
];

export function ChessGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: ChessGameProps) {
  const { t, formatNumber } = useI18n();
  const isDemo = useDataSource() === 'demo';
  const serverState = useMemo(
    () => parseChessPublicState(session.public_state, session.player_a, session.player_b),
    [session.public_state, session.player_a, session.player_b]
  );

  const [demoFen, setDemoFen] = useState(serverState.fen);
  const [demoHistory, setDemoHistory] = useState<string[]>(serverState.history);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  const fen = isDemo ? demoFen : serverState.fen;
  const history = isDemo ? demoHistory : serverState.history;
  const myColor: 'w' | 'b' = serverState.white_user_id === me.id ? 'w' : 'b';
  const turnColor = activeColorFromFen(fen);
  const isMyTurn =
    session.status === 'active' && (isDemo || turnColor === myColor);
  const isWinner = session.status === 'completed' && session.winner_id === me.id;

  const chessInstance = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Set<string>();
    const moves = chessInstance.moves({ square: selectedSquare, verbose: true });
    return new Set(moves.map((m) => m.to));
  }, [chessInstance, selectedSquare]);

  const refresh = useCallback(async () => {
    if (isDemo) return;
    const { data, error } = await getGameSession(session.id);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data);
  }, [isDemo, session.id, onSessionUpdated]);

  useEffect(() => {
    if (refreshTick > 0) void refresh();
  }, [refreshTick, refresh]);

  const executeMove = useCallback(
    async (from: Square, to: Square, promotion?: ChessPromotion) => {
      if (busy) return;
      setSelectedSquare(null);
      setPendingPromo(null);
      setErrorMsg(null);

      // Verify move locally first for snappy UX and promotion detection.
      const probe = new Chess(fen);
      const candidates = probe.moves({ square: from, verbose: true });
      const matching = candidates.filter((m) => m.to === to);
      if (matching.length === 0) return;

      const needsPromo = matching.some((m) => Boolean(m.promotion));
      if (needsPromo && !promotion) {
        setPendingPromo({ from, to });
        return;
      }

      if (isDemo) {
        const moved = probe.move({ from, to, promotion });
        if (moved) {
          playGameSound(moved.captured ? 'capture' : 'step');
          setDemoFen(probe.fen());
          setDemoHistory((prev) => [...prev, moved.san]);
        }
        return;
      }

      setBusy(true);
      const { data, error, conflict } = await submitChessMove({
        sessionId: session.id,
        from,
        to,
        promotion,
        expectedPly: serverState.ply,
      });
      setBusy(false);

      if (error) {
        setErrorMsg(conflict ? t('games.chessConflict') : error);
        if (conflict) void refresh();
        return;
      }

      if (data) {
        if (data.session.status === 'completed' && data.session.winner_id === me.id) {
          playGameSound('win');
        } else {
          playGameSound('step');
        }
        onSessionUpdated(data.session);
      }
    },
    [busy, fen, isDemo, me.id, onSessionUpdated, refresh, serverState.ply, session.id, t]
  );

  function handleSquareClick({ square }: { square: string }) {
    if (!isMyTurn || busy) return;
    const sq = square as Square;
    if (selectedSquare && legalTargets.has(sq)) {
      void executeMove(selectedSquare, sq);
      return;
    }
    const piece = chessInstance.get(sq);
    if (piece && (isDemo ? piece.color === turnColor : piece.color === myColor)) {
      setSelectedSquare(sq === selectedSquare ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  }

  function handlePieceDrop({
    sourceSquare,
    targetSquare,
  }: {
    sourceSquare: string;
    targetSquare: string | null;
  }): boolean {
    if (!isMyTurn || busy || !targetSquare) return false;
    void executeMove(sourceSquare as Square, targetSquare as Square);
    return true;
  }

  async function handleResign() {
    if (isDemo) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await resignChessGame(session.id);
    setBusy(false);
    setConfirmResign(false);
    if (error) setErrorMsg(error);
    else if (data) onSessionUpdated(data);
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

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (selectedSquare) {
    squareStyles[selectedSquare] = {
      boxShadow: 'inset 0 0 0 3px var(--accent)',
    };
  }
  for (const target of legalTargets) {
    squareStyles[target] = {
      backgroundImage:
        'radial-gradient(circle, color-mix(in srgb, var(--accent) 55%, transparent) 24%, transparent 28%)',
    };
  }

  const statusText = (() => {
    if (serverState.status === 'checkmate') {
      return isWinner
        ? t('games.chessCheckmateWin')
        : t('games.chessCheckmateLoss', { partner: partner.display_name });
    }
    if (serverState.status === 'stalemate') return t('games.chessStalemate');
    if (
      serverState.status === 'draw' ||
      serverState.status === 'threefold' ||
      serverState.status === 'insufficient_material'
    ) {
      return t('games.chessDraw');
    }
    if (serverState.status === 'resigned') {
      return isWinner
        ? t('games.chessPartnerResigned', { partner: partner.display_name })
        : t('games.chessYouResigned');
    }
    if (isMyTurn) {
      return chessInstance.inCheck() ? t('games.chessYourTurnCheck') : t('games.yourTurn');
    }
    return t('games.partnerTurn', { partner: partner.display_name });
  })();

  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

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

      <div className="games-table rounded-2xl p-3.5 space-y-2">
        <h2 className="font-display text-2xl font-semibold text-fg flex items-center gap-2 break-words">
          <Swords className="w-5 h-5 text-accent shrink-0" />
          <span>{t('games.chessTitle')}</span>
        </h2>
        <p className="text-xs text-muted break-words">
          {myColor === 'w' ? t('games.chessPlayingWhite') : t('games.chessPlayingBlack')}
        </p>
        <div
          className={`rounded-xl px-3 py-2 ${
            isMyTurn ? 'games-turn-banner' : 'games-turn-banner-wait'
          }`}
        >
          <p className="text-xs font-semibold text-fg flex items-center gap-2 break-words">
            {isMyTurn && <span className="games-turn-dot shrink-0" aria-hidden="true" />}
            <span>{statusText}</span>
          </p>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      <div className="games-table rounded-2xl p-2.5 flex justify-center">
        <div className="w-full max-w-[360px]">
          <Chessboard
            options={{
              id: `chess-${session.id}`,
              position: fen,
              boardOrientation: myColor === 'w' ? 'white' : 'black',
              pieces: CUSTOM_CHESS_PIECES,
              allowDragging: isMyTurn && !busy,
              showAnimations: !reducedMotion,
              squareStyles,
              lightSquareStyle: { backgroundColor: 'var(--raised)' },
              darkSquareStyle: { backgroundColor: 'var(--page)' },
              boardStyle: {
                borderRadius: '0.75rem',
                overflow: 'hidden',
                border: '1.5px solid var(--line)',
              },
              onSquareClick: handleSquareClick,
              onPieceDrop: handlePieceDrop,
            }}
          />
        </div>
      </div>

      {/* Promotion chooser modal */}
      {pendingPromo && (
        <div className="games-modal-backdrop" role="dialog" aria-modal="true" aria-label={t('games.chessPromoteTitle')}>
          <div className="games-table rounded-2xl p-4 w-full max-w-[300px] space-y-3">
            <h3 className="font-display text-xl text-fg">{t('games.chessPromoteTitle')}</h3>
            <div className="grid grid-cols-2 gap-2">
              {PROMO_OPTIONS.map((opt) => (
                <button
                  key={opt.piece}
                  type="button"
                  onClick={() => void executeMove(pendingPromo.from, pendingPromo.to, opt.piece)}
                  className="min-h-[44px] rounded-xl bg-raised border border-accent text-sm font-semibold text-fg cursor-pointer hover:opacity-90"
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="w-full min-h-[44px] rounded-xl border border-line bg-page text-xs text-muted cursor-pointer"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Move history (SAN) */}
      <div className="games-table rounded-2xl p-3 space-y-1.5">
        <p className="text-xs text-accent font-medium">{t('games.chessMovesTitle')}</p>
        {history.length === 0 ? (
          <p className="text-xs text-muted">{t('games.chessMovesEmpty')}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5 text-xs text-fg tabular-nums">
            {history.map((san, idx) => (
              <span
                key={`${idx}-${san}`}
                className="px-2 py-0.5 rounded-lg bg-raised border border-line"
              >
                {idx % 2 === 0 ? `${formatNumber(Math.floor(idx / 2) + 1)}. ` : ''}
                {san}
              </span>
            ))}
          </div>
        )}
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

      {session.status === 'active' && !isDemo && (
        <div className="pt-1">
          {!confirmResign ? (
            <button
              type="button"
              onClick={() => setConfirmResign(true)}
              className="w-full min-h-[44px] rounded-xl border border-line bg-surface text-xs text-muted hover:text-fg hover:border-accent flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Flag className="w-4 h-4 shrink-0" />
              <span className="break-words">{t('games.chessResign')}</span>
            </button>
          ) : (
            <div className="games-table rounded-2xl p-3 space-y-2">
              <p className="text-xs text-muted break-words">{t('games.chessResignConfirm')}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResign(false)}
                  className="min-h-[44px] rounded-xl border border-line bg-page text-xs text-fg cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResign()}
                  className="min-h-[44px] btn-secondary rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                >
                  {t('games.chessResignAction')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
