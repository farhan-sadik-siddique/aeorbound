import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Compass, Crosshair, Gift, Lock, RefreshCw, XCircle } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import {
  BURIED_MAX_CLUE_LENGTH,
  formatSpotLabel,
  isValidSpotSelection,
  parseBuriedConfig,
  parseMovePayload,
  parseMoveResult,
  parsePublicState,
  spotKey,
  temperatureSymbol,
  toggleSpotSelection,
  type BuriedBoardSecret,
  type DigMoveResult,
  type DigTemperature,
  type GameMoveRow,
  type GameSessionRow,
  type GridSpot,
} from './gameTypes';
import {
  cancelGameSession,
  claimGameReward,
  getGameSession,
  getMyBuriedBoard,
  listGameMoves,
  lockBuriedBoard,
  submitBuriedDig,
} from './gamesRepo';

interface BuriedTreasureGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

type ActiveBoardTab = 'search' | 'mine';

function tempLabelKey(
  temp: DigTemperature
):
  | 'games.tempHit'
  | 'games.tempBurning'
  | 'games.tempWarm'
  | 'games.tempCool'
  | 'games.tempCold' {
  switch (temp) {
    case 'hit':
      return 'games.tempHit';
    case 'burning':
      return 'games.tempBurning';
    case 'warm':
      return 'games.tempWarm';
    case 'cool':
      return 'games.tempCool';
    case 'cold':
      return 'games.tempCold';
  }
}

export function BuriedTreasureGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: BuriedTreasureGameProps) {
  const { t } = useI18n();
  const config = useMemo(() => parseBuriedConfig(session.config), [session.config]);
  const publicState = useMemo(() => parsePublicState(session.public_state), [session.public_state]);

  const [moves, setMoves] = useState<GameMoveRow[]>([]);
  const [myBoard, setMyBoard] = useState<BuriedBoardSecret | null>(null);
  const [draftSpots, setDraftSpots] = useState<GridSpot[]>([]);
  const [draftClue, setDraftClue] = useState('');
  const [boardTab, setBoardTab] = useState<ActiveBoardTab>('search');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const lockedPlayers = useMemo(() => publicState.locked_players ?? [], [publicState]);
  const iAmLocked = lockedPlayers.includes(me.id);
  const partnerId = session.player_a === me.id ? session.player_b : session.player_a;
  const partnerLocked = lockedPlayers.includes(partnerId);
  const myFound = publicState.found_counts?.[me.id] ?? 0;
  const partnerFound = publicState.found_counts?.[partnerId] ?? 0;
  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const revealedBoards = publicState.revealed_boards ?? null;

  const loadDetails = useCallback(async () => {
    setErrorMsg(null);
    const [sessionRes, movesRes, secretRes] = await Promise.all([
      getGameSession(session.id),
      listGameMoves(session.id),
      getMyBuriedBoard(session.id),
    ]);

    if (sessionRes.data) {
      onSessionUpdated(sessionRes.data);
    }
    if (movesRes.error) {
      setErrorMsg(movesRes.error);
    } else {
      setMoves(movesRes.data);
    }
    if (secretRes.error) {
      setErrorMsg(secretRes.error);
    } else {
      setMyBoard(secretRes.data);
    }
    setLoading(false);
  }, [session.id, onSessionUpdated]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails, refreshTick]);

  const myDigMap = useMemo(() => {
    const map = new Map<string, DigMoveResult>();
    for (const move of moves) {
      if (move.actor_id !== me.id || move.move_type !== 'dig') continue;
      const p = parseMovePayload(move.payload);
      const r = parseMoveResult(move.result);
      if (p && r) map.set(spotKey(p.x, p.y), r);
    }
    return map;
  }, [moves, me.id]);

  const partnerDigMap = useMemo(() => {
    const map = new Map<string, DigMoveResult>();
    for (const move of moves) {
      if (move.actor_id !== partnerId || move.move_type !== 'dig') continue;
      const p = parseMovePayload(move.payload);
      const r = parseMoveResult(move.result);
      if (p && r) map.set(spotKey(p.x, p.y), r);
    }
    return map;
  }, [moves, partnerId]);

  const myHiddenSet = useMemo(() => {
    const set = new Set<string>();
    const source = myBoard?.spots ?? revealedBoards?.[me.id]?.spots ?? [];
    for (const s of source) set.add(spotKey(s.x, s.y));
    return set;
  }, [myBoard, revealedBoards, me.id]);

  const partnerRevealedSet = useMemo(() => {
    const set = new Set<string>();
    const source = revealedBoards?.[partnerId]?.spots ?? [];
    for (const s of source) set.add(spotKey(s.x, s.y));
    return set;
  }, [revealedBoards, partnerId]);

  const lastMyMove = useMemo(() => {
    for (let i = moves.length - 1; i >= 0; i -= 1) {
      if (moves[i].actor_id === me.id && moves[i].move_type === 'dig') {
        const p = parseMovePayload(moves[i].payload);
        const r = parseMoveResult(moves[i].result);
        if (p && r) return { spot: p, result: r };
      }
    }
    return null;
  }, [moves, me.id]);

  async function handleLockBoard() {
    if (!isValidSpotSelection(draftSpots, config.spots_per_player, config.grid_size)) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const { data, error } = await lockBuriedBoard(session.id, draftSpots, draftClue);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      onSessionUpdated(data);
      setMyBoard({
        spots: draftSpots,
        clue: draftClue.trim() || null,
      });
      setStatusMsg(t('games.boardLocked'));
    }
  }

  async function handleDig(x: number, y: number) {
    if (!isMyTurn || busy) return;
    if (myDigMap.has(spotKey(x, y))) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const { data, error } = await submitBuriedDig(session.id, x, y);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      onSessionUpdated(data.session);
      setMoves((prev) =>
        prev.some((m) => m.id === data.move.id) ? prev : [...prev, data.move]
      );
      const res = parseMoveResult(data.move.result);
      if (res) {
        setStatusMsg(
          `${formatSpotLabel(x, y)}: ${t(tempLabelKey(res.temperature))}`
        );
      }
    }
  }

  async function handleCancel() {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await cancelGameSession(session.id);
    setBusy(false);
    setConfirmCancel(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      onSessionUpdated(data);
      setStatusMsg(t('games.matchCancelled'));
    }
  }

  async function handleClaimReward() {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const { data, error } = await claimGameReward(session.id);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      onSessionUpdated(data.session);
      setStatusMsg(t('games.rewardClaimed'));
    }
  }

  function renderGridCells(mode: 'setup' | 'search' | 'mine' | 'reveal_partner' | 'reveal_mine') {
    const cells: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < config.grid_size; y += 1) {
      for (let x = 0; x < config.grid_size; x += 1) {
        cells.push({ x, y });
      }
    }

    return (
      <div className="grid grid-cols-6 gap-1">
        {cells.map(({ x, y }) => {
          const key = spotKey(x, y);
          const coordLabel = formatSpotLabel(x, y);

          if (mode === 'setup') {
            const selected = draftSpots.some((s) => spotKey(s.x, s.y) === key);
            return (
              <button
                key={key}
                type="button"
                disabled={busy}
                aria-pressed={selected}
                aria-label={coordLabel}
                onClick={() =>
                  setDraftSpots((prev) =>
                    toggleSpotSelection(prev, { x, y }, config.spots_per_player, config.grid_size)
                  )
                }
                className={`aspect-square min-w-[44px] min-h-[44px] rounded-lg border text-xs font-semibold flex flex-col items-center justify-center cursor-pointer transition duration-[var(--duration-fast)] ease-slow ${
                  selected
                    ? 'bg-raised border-accent text-accent'
                    : 'bg-page border-line text-muted hover:border-accent hover:text-fg'
                }`}
              >
                {selected ? <Check className="w-4 h-4" /> : coordLabel}
              </button>
            );
          }

          if (mode === 'search') {
            const dig = myDigMap.get(key);
            const isHit = dig?.outcome === 'hit';
            const isBurning = dig?.temperature === 'burning';
            const isWarm = dig?.temperature === 'warm';
            const cellClass = dig
              ? isHit
                ? 'bg-accent text-page border-accent'
                : isBurning || isWarm
                  ? 'bg-raised border-accent text-accent'
                  : 'bg-surface border-line text-muted'
              : isMyTurn
                ? 'bg-page border-line text-muted hover:border-accent hover:text-fg cursor-pointer'
                : 'bg-page border-line text-muted opacity-70 cursor-not-allowed';

            return (
              <button
                key={key}
                type="button"
                disabled={!isMyTurn || Boolean(dig) || busy}
                aria-label={
                  dig
                    ? `${coordLabel} ${t(tempLabelKey(dig.temperature))}`
                    : `${t('games.digAria', { coord: coordLabel })}`
                }
                onClick={() => void handleDig(x, y)}
                className={`aspect-square min-w-[44px] min-h-[44px] rounded-lg border text-xs font-semibold flex flex-col items-center justify-center transition duration-[var(--duration-fast)] ease-slow ${cellClass}`}
              >
                {dig ? (
                  <>
                    <span className="leading-none tabular-nums">{temperatureSymbol(dig.temperature)}</span>
                    <span className="text-[9px] leading-tight">{coordLabel}</span>
                  </>
                ) : (
                  coordLabel
                )}
              </button>
            );
          }

          if (mode === 'mine' || mode === 'reveal_mine') {
            const isHidden = myHiddenSet.has(key);
            const partnerDig = partnerDigMap.get(key);
            const wasHit = isHidden && partnerDig?.outcome === 'hit';
            const cellClass = wasHit
              ? 'bg-accent text-page border-accent'
              : isHidden
                ? 'bg-raised border-accent text-accent'
                : partnerDig
                  ? 'bg-surface border-line text-muted'
                  : 'bg-page border-line text-muted';

            return (
              <div
                key={key}
                aria-label={coordLabel}
                className={`aspect-square min-w-[44px] min-h-[44px] rounded-lg border text-xs font-semibold flex flex-col items-center justify-center ${cellClass}`}
              >
                {wasHit ? (
                  <Crosshair className="w-4 h-4" />
                ) : isHidden ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : partnerDig ? (
                  <span className="text-[10px] tabular-nums">{temperatureSymbol(partnerDig.temperature)}</span>
                ) : (
                  coordLabel
                )}
              </div>
            );
          }

          const isPartnerSpot = partnerRevealedSet.has(key);
          const myDig = myDigMap.get(key);
          const foundSpot = isPartnerSpot && myDig?.outcome === 'hit';
          const cellClass = foundSpot
            ? 'bg-accent text-page border-accent'
            : isPartnerSpot
              ? 'bg-raised border-accent text-accent'
              : myDig
                ? 'bg-surface border-line text-muted'
                : 'bg-page border-line text-muted';

          return (
            <div
              key={key}
              aria-label={coordLabel}
              className={`aspect-square min-w-[44px] min-h-[44px] rounded-lg border text-xs font-semibold flex flex-col items-center justify-center ${cellClass}`}
            >
              {foundSpot ? (
                <Check className="w-4 h-4" />
              ) : isPartnerSpot ? (
                <Compass className="w-3.5 h-3.5" />
              ) : myDig ? (
                <span className="text-[10px] tabular-nums">{temperatureSymbol(myDig.temperature)}</span>
              ) : (
                coordLabel
              )}
            </div>
          );
        })}
      </div>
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
          <span className="break-words">{t('games.backToHub')}</span>
        </button>

        <button
          type="button"
          onClick={() => void loadDetails()}
          aria-label={t('games.refreshAria')}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="surface-card rounded-2xl p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-semibold text-fg break-words">
              {t('games.buriedFindTitle')}
            </h2>
            <p className="text-xs text-muted break-words">
              {t('games.opponentLine', { partner: partner.display_name })}
            </p>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-accent shrink-0">
            {session.status === 'setup'
              ? t('games.statusSetup')
              : session.status === 'active'
                ? t('games.statusActive')
                : session.status === 'completed'
                  ? t('games.statusCompleted')
                  : t('games.statusCancelled')}
          </span>
        </div>

        {session.reward_title && (
          <div className="rounded-xl bg-raised border border-line p-3 flex items-start gap-2">
            <Gift className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs text-accent">{t('games.stakedRewardLabel')}</p>
              <p className="text-sm font-medium text-fg break-words">{session.reward_title}</p>
              {session.reward_description && (
                <p className="text-xs text-muted break-words mt-0.5">{session.reward_description}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div role="status" className="rounded-xl bg-surface border border-line p-3 text-xs text-accent break-words">
          {statusMsg}
        </div>
      )}

      {loading ? (
        <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
          {t('common.loading')}
        </div>
      ) : null}

      {/* SETUP PHASE */}
      {!loading && session.status === 'setup' && !iAmLocked && (
        <div className="surface-card rounded-2xl p-3 space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-fg break-words">
              {t('games.hidePrompt', {
                selected: draftSpots.length,
                total: config.spots_per_player,
              })}
            </p>
            <p className="text-xs text-muted break-words">{t('games.secretNotice')}</p>
          </div>

          {renderGridCells('setup')}

          <div className="space-y-1.5">
            <label htmlFor="buried-clue" className="block text-xs text-accent break-words">
              {t('games.clueLabel')}
            </label>
            <input
              id="buried-clue"
              type="text"
              maxLength={BURIED_MAX_CLUE_LENGTH}
              value={draftClue}
              onChange={(e) => setDraftClue(e.target.value)}
              placeholder={t('games.cluePlaceholder')}
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
            />
          </div>

          <button
            type="button"
            disabled={
              busy ||
              !isValidSpotSelection(draftSpots, config.spots_per_player, config.grid_size)
            }
            onClick={() => void handleLockBoard()}
            className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Lock className="w-4 h-4" />
            <span className="break-words">{t('games.lockBoard')}</span>
          </button>
        </div>
      )}

      {!loading && session.status === 'setup' && iAmLocked && (
        <div className="surface-card rounded-2xl p-3 space-y-3">
          <p className="text-sm font-medium text-fg break-words">
            {partnerLocked
              ? t('games.refreshAria')
              : t('games.waitingForPartnerLock', { partner: partner.display_name })}
          </p>
          {myBoard?.clue && (
            <p className="text-xs text-muted break-words">
              {t('games.yourClue', { clue: myBoard.clue })}
            </p>
          )}
          {renderGridCells('mine')}
        </div>
      )}

      {/* ACTIVE PHASE */}
      {!loading && session.status === 'active' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-fg font-medium break-words">
                {t('games.scoreLine', {
                  mine: myFound,
                  partnerFound,
                  total: config.spots_per_player,
                })}
              </span>
              <span className="text-accent font-medium break-words">
                {isMyTurn
                  ? t('games.yourTurn')
                  : t('games.partnerTurn', { partner: partner.display_name })}
              </span>
            </div>

            {lastMyMove && (
              <p className="text-xs text-muted break-words">
                {t('games.lastMove', {
                  coord: formatSpotLabel(lastMyMove.spot.x, lastMyMove.spot.y),
                  temp: t(tempLabelKey(lastMyMove.result.temperature)),
                })}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBoardTab('search')}
                className={`min-h-[44px] rounded-xl text-xs font-medium border px-2 py-2 cursor-pointer break-words ${
                  boardTab === 'search'
                    ? 'bg-raised border-accent text-accent'
                    : 'bg-page border-line text-muted'
                }`}
              >
                {t('games.searchBoardTab')}
              </button>
              <button
                type="button"
                onClick={() => setBoardTab('mine')}
                className={`min-h-[44px] rounded-xl text-xs font-medium border px-2 py-2 cursor-pointer break-words ${
                  boardTab === 'mine'
                    ? 'bg-raised border-accent text-accent'
                    : 'bg-page border-line text-muted'
                }`}
              >
                {t('games.myBoardTab')}
              </button>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-3 space-y-3">
            {boardTab === 'search' ? (
              <>
                {renderGridCells('search')}
                <p className="text-xs text-muted break-words">{t('games.heatLegend')}</p>
              </>
            ) : (
              <>
                {renderGridCells('mine')}
                {myBoard?.clue && (
                  <p className="text-xs text-muted break-words">
                    {t('games.yourClue', { clue: myBoard.clue })}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* COMPLETED PHASE */}
      {!loading && session.status === 'completed' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-xl font-semibold text-fg break-words">
              {isWinner
                ? t('games.youWon')
                : t('games.partnerWon', { partner: partner.display_name })}
            </h3>

            {session.reward_title && (
              <div className="space-y-2">
                {session.reward_coupon_id ? (
                  <p className="text-xs text-accent break-words flex items-center gap-1.5">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{t('games.rewardClaimed')}</span>
                  </p>
                ) : isWinner ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleClaimReward()}
                    className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Gift className="w-4 h-4" />
                    <span className="break-words">{t('games.claimReward')}</span>
                  </button>
                ) : (
                  <p className="text-xs text-muted break-words">
                    {t('games.rewardPendingWinner', { partner: partner.display_name })}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-3 space-y-2">
            <p className="text-xs text-accent break-words">
              {t('games.revealedPartnerBoard', { partner: partner.display_name })}
            </p>
            {revealedBoards?.[partnerId]?.clue && (
              <p className="text-xs text-fg break-words">
                {t('games.clueReveal', { clue: revealedBoards[partnerId].clue ?? '' })}
              </p>
            )}
            {renderGridCells('reveal_partner')}
          </div>

          <div className="surface-card rounded-2xl p-3 space-y-2">
            <p className="text-xs text-accent break-words">{t('games.revealedMyBoard')}</p>
            {revealedBoards?.[me.id]?.clue && (
              <p className="text-xs text-fg break-words">
                {t('games.clueReveal', { clue: revealedBoards[me.id].clue ?? '' })}
              </p>
            )}
            {renderGridCells('reveal_mine')}
          </div>
        </div>
      )}

      {/* CANCELLED PHASE */}
      {!loading && session.status === 'cancelled' && (
        <div className="surface-card rounded-2xl p-4 space-y-1">
          <p className="text-sm font-medium text-fg break-words">{t('games.matchCancelled')}</p>
          <p className="text-xs text-muted break-words">{t('games.cancelKeptHidden')}</p>
        </div>
      )}

      {/* CANCEL ACTION */}
      {!loading && (session.status === 'setup' || session.status === 'active') && (
        <div className="surface-card rounded-2xl p-3">
          {!confirmCancel ? (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="w-full min-h-[44px] rounded-xl border border-line bg-page text-xs text-muted hover:text-fg hover:border-accent flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span className="break-words">{t('games.cancelMatch')}</span>
            </button>
          ) : (
            <div className="space-y-2">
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
