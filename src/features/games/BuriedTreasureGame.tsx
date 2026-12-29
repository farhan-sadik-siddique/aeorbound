import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Gem,
  Gift,
  Lock,
  RefreshCw,
  Snowflake,
  Sun,
  Wind,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import { ScratchOffCoupon } from './components/ScratchOffCoupon';
import { SoundToggleButton } from './components/SoundToggleButton';
import { playGameSound } from './lib/soundEngine';
import {
  BURIED_MAX_CLUE_LENGTH,
  isValidSpotSelection,
  parseBuriedConfig,
  parseMovePayload,
  parseMoveResult,
  parsePublicState,
  spotKey,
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

function tempTileClass(temp: DigTemperature): string {
  switch (temp) {
    case 'hit':
      return 'buried-tile-hit';
    case 'burning':
      return 'buried-crater buried-temp-burning';
    case 'warm':
      return 'buried-crater buried-temp-warm';
    case 'cool':
      return 'buried-crater buried-temp-cool';
    case 'cold':
      return 'buried-crater buried-temp-cold';
  }
}

function renderTempIcon(temp: DigTemperature, className = 'w-5 h-5') {
  switch (temp) {
    case 'hit':
      return <Gem className={className} aria-hidden="true" />;
    case 'burning':
      return <Flame className={className} aria-hidden="true" />;
    case 'warm':
      return <Sun className={className} aria-hidden="true" />;
    case 'cool':
      return <Wind className={className} aria-hidden="true" />;
    case 'cold':
      return <Snowflake className={className} aria-hidden="true" />;
  }
}

function soundForTemp(temp: DigTemperature): void {
  switch (temp) {
    case 'hit':
      playGameSound('hit');
      return;
    case 'burning':
      playGameSound('pingHot');
      return;
    case 'warm':
      playGameSound('pingWarm');
      return;
    case 'cool':
    case 'cold':
      playGameSound('pingCold');
      return;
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
  const [digLogOpen, setDigLogOpen] = useState(false);
  const [radarPing, setRadarPing] = useState<{ key: string; temp: DigTemperature; seq: number } | null>(null);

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

  const myDigHistory = useMemo(() => {
    const items: Array<{ id: string; temp: DigTemperature; num: number }> = [];
    let num = 0;
    for (const move of moves) {
      if (move.actor_id !== me.id || move.move_type !== 'dig') continue;
      const r = parseMoveResult(move.result);
      if (r) {
        num += 1;
        items.push({ id: move.id, temp: r.temperature, num });
      }
    }
    return items.reverse();
  }, [moves, me.id]);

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
      playGameSound('hit');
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
    const key = spotKey(x, y);
    if (myDigMap.has(key)) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    playGameSound('dig');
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
        soundForTemp(res.temperature);
        setRadarPing((prev) => ({ key, temp: res.temperature, seq: (prev?.seq ?? 0) + 1 }));
        setStatusMsg(t('games.lastMove', { temp: t(tempLabelKey(res.temperature)) }));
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
      playGameSound('coin');
      onSessionUpdated(data.session);
      setStatusMsg(t('games.rewardClaimed'));
    }
  }

  function renderGemSlots(found: number, total: number, isPartner: boolean) {
    return (
      <div className="flex items-center gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, idx) => {
          const isLit = idx < found;
          const slotCls = isLit
            ? isPartner
              ? 'buried-gem-slot buried-gem-slot-found-partner'
              : 'buried-gem-slot buried-gem-slot-found'
            : 'buried-gem-slot';
          return (
            <span key={idx} className={slotCls}>
              <Gem className="w-3.5 h-3.5" />
            </span>
          );
        })}
      </div>
    );
  }

  function renderGridCells(mode: 'setup' | 'search' | 'mine' | 'reveal_partner' | 'reveal_mine') {
    const cells: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < config.grid_size; y += 1) {
      for (let x = 0; x < config.grid_size; x += 1) {
        cells.push({ x, y });
      }
    }

    return (
      <div className="buried-board-frame">
        <div className="grid grid-cols-6 gap-1.5">
          {cells.map(({ x, y }) => {
            const key = spotKey(x, y);
            const rowNum = String(y + 1);
            const colNum = String(x + 1);

            if (mode === 'setup') {
              const selected = draftSpots.some((s) => spotKey(s.x, s.y) === key);
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  aria-pressed={selected}
                  aria-label={t('games.digAria', { row: rowNum, col: colNum })}
                  onClick={() => {
                    playGameSound('step');
                    setDraftSpots((prev) =>
                      toggleSpotSelection(prev, { x, y }, config.spots_per_player, config.grid_size)
                    );
                  }}
                  className={`buried-tile buried-tile-interactive aspect-square min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer ${
                    selected ? 'buried-tile-selected' : 'text-muted'
                  }`}
                >
                  {selected ? (
                    <Gem className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <span className="buried-tile-texture" aria-hidden="true" />
                  )}
                </button>
              );
            }

            if (mode === 'search') {
              const dig = myDigMap.get(key);
              const isPinged = radarPing?.key === key;
              const tileStateCls = dig
                ? tempTileClass(dig.temperature)
                : isMyTurn
                  ? 'buried-tile-interactive cursor-pointer'
                  : 'opacity-70 cursor-not-allowed';

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!isMyTurn || Boolean(dig) || busy}
                  aria-label={
                    dig
                      ? `${t('games.digAria', { row: rowNum, col: colNum })}, ${t(tempLabelKey(dig.temperature))}`
                      : t('games.digAria', { row: rowNum, col: colNum })
                  }
                  onClick={() => void handleDig(x, y)}
                  className={`buried-tile aspect-square min-w-[44px] min-h-[44px] flex items-center justify-center ${tileStateCls}`}
                >
                  {isPinged && (
                    <span
                      key={radarPing.seq}
                      className={`buried-radar-ring buried-radar-${radarPing.temp}`}
                      aria-hidden="true"
                    />
                  )}
                  {dig ? (
                    renderTempIcon(dig.temperature, 'w-5 h-5')
                  ) : (
                    <span className="buried-tile-texture" aria-hidden="true" />
                  )}
                </button>
              );
            }

            if (mode === 'mine' || mode === 'reveal_mine') {
              const isHidden = myHiddenSet.has(key);
              const partnerDig = partnerDigMap.get(key);
              const wasHit = isHidden && partnerDig?.outcome === 'hit';
              const cellCls = wasHit
                ? 'buried-tile-hit'
                : isHidden
                  ? 'buried-tile-selected'
                  : partnerDig
                    ? tempTileClass(partnerDig.temperature)
                    : 'text-muted';

              return (
                <div
                  key={key}
                  aria-label={t('games.digAria', { row: rowNum, col: colNum })}
                  className={`buried-tile aspect-square min-w-[44px] min-h-[44px] flex items-center justify-center ${cellCls}`}
                >
                  {wasHit || isHidden ? (
                    <Gem className="w-5 h-5" aria-hidden="true" />
                  ) : partnerDig ? (
                    renderTempIcon(partnerDig.temperature, 'w-4 h-4')
                  ) : (
                    <span className="buried-tile-texture" aria-hidden="true" />
                  )}
                </div>
              );
            }

            const isPartnerSpot = partnerRevealedSet.has(key);
            const myDig = myDigMap.get(key);
            const foundSpot = isPartnerSpot && myDig?.outcome === 'hit';
            const cellCls = foundSpot
              ? 'buried-tile-hit'
              : isPartnerSpot
                ? 'buried-tile-selected'
                : myDig
                  ? tempTileClass(myDig.temperature)
                  : 'text-muted';

            return (
              <div
                key={key}
                aria-label={t('games.digAria', { row: rowNum, col: colNum })}
                className={`buried-tile aspect-square min-w-[44px] min-h-[44px] flex items-center justify-center ${cellCls}`}
              >
                {foundSpot || isPartnerSpot ? (
                  <Gem className="w-5 h-5" aria-hidden="true" />
                ) : myDig ? (
                  renderTempIcon(myDig.temperature, 'w-4 h-4')
                ) : (
                  <span className="buried-tile-texture" aria-hidden="true" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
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
            onClick={() => void loadDetails()}
            aria-label={t('games.refreshAria')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Compact Title & Status */}
      <div className="games-table rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-semibold text-fg break-words flex items-center gap-2">
              <Compass className="w-5 h-5 text-accent shrink-0" />
              <span>{t('games.buriedFindTitle')}</span>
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

        {session.reward_title && session.status !== 'completed' && (
          <div className="rounded-xl bg-raised border border-line px-3 py-2 flex items-start gap-2">
            <Gift className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] text-accent">{t('games.stakedRewardLabel')}</p>
              <p className="text-xs font-medium text-fg break-words">{session.reward_title}</p>
              {session.reward_description && (
                <p className="text-[11px] text-muted break-words mt-0.5">{session.reward_description}</p>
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
        <div role="status" className="rounded-xl bg-surface border border-line px-3 py-2 text-xs text-accent break-words">
          {statusMsg}
        </div>
      )}

      {loading ? (
        <div className="games-table rounded-2xl p-6 text-center text-xs text-muted">
          {t('common.loading')}
        </div>
      ) : null}

      {/* SETUP PHASE */}
      {!loading && session.status === 'setup' && !iAmLocked && (
        <div className="games-table rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium text-fg break-words">
                {t('games.hidePrompt', {
                  selected: draftSpots.length,
                  total: config.spots_per_player,
                })}
              </p>
              <p className="text-xs text-muted break-words">{t('games.secretNotice')}</p>
            </div>
            {renderGemSlots(draftSpots.length, config.spots_per_player, false)}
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
            <Lock className="w-4 h-4 shrink-0" />
            <span className="break-words">{t('games.lockBoard')}</span>
          </button>
        </div>
      )}

      {!loading && session.status === 'setup' && iAmLocked && (
        <div className="games-table rounded-2xl p-3.5 space-y-3">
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
        <div className="space-y-3">
          {/* Sleek Compact Top HUD */}
          <div className="games-table rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] text-muted break-words">{t('games.buriedYouLabel')}</p>
                {renderGemSlots(myFound, config.spots_per_player, false)}
              </div>
              <span className="sr-only">
                {t('games.scoreLine', {
                  mine: myFound,
                  partner: partner.display_name,
                  partnerFound,
                  total: config.spots_per_player,
                })}
              </span>
              <div className="space-y-1 min-w-0 text-right">
                <p className="text-[11px] text-muted break-words">
                  {t('games.buriedPartnerLabel', { partner: partner.display_name })}
                </p>
                <div className="flex justify-end">
                  {renderGemSlots(partnerFound, config.spots_per_player, true)}
                </div>
              </div>
            </div>

            <div
              className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 ${
                isMyTurn ? 'games-turn-banner' : 'games-turn-banner-wait'
              }`}
            >
              <p className="text-xs font-semibold text-fg flex items-center gap-2 break-words">
                {isMyTurn && <span className="games-turn-dot shrink-0" aria-hidden="true" />}
                <span>
                  {isMyTurn
                    ? t('games.yourTurn')
                    : t('games.partnerTurn', { partner: partner.display_name })}
                </span>
              </p>
              {lastMyMove && (
                <span className="text-[11px] text-accent flex items-center gap-1 shrink-0">
                  {renderTempIcon(lastMyMove.result.temperature, 'w-3.5 h-3.5')}
                  <span>{t(tempLabelKey(lastMyMove.result.temperature))}</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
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

          <div className="games-table rounded-2xl p-3 space-y-2.5">
            {boardTab === 'search' ? (
              <>
                {renderGridCells('search')}
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted pt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                    <span>{t('games.tempBurning')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Sun className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                    <span>{t('games.tempWarm')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Wind className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                    <span>{t('games.tempCool')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Snowflake className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                    <span>{t('games.tempCold')}</span>
                  </span>
                </div>
                <p className="text-[11px] text-muted text-center break-words">
                  {t('games.heatLegend')}
                </p>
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

          {/* Collapsible Dig Log */}
          <div className="games-table rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setDigLogOpen((prev) => !prev)}
              aria-expanded={digLogOpen}
              className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-fg cursor-pointer hover:bg-raised"
            >
              <span className="font-medium break-words">
                {t('games.digLogTitle')} ({myDigHistory.length})
              </span>
              {digLogOpen ? (
                <ChevronUp className="w-4 h-4 text-muted shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-muted shrink-0" />
              )}
            </button>
            {digLogOpen && (
              <div className="px-3.5 pb-3 pt-1 border-t border-line">
                {myDigHistory.length === 0 ? (
                  <p className="text-xs text-muted break-words">{t('games.digLogEmpty')}</p>
                ) : (
                  <ul className="space-y-1.5">
                    {myDigHistory.slice(0, 12).map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center gap-2 rounded-lg bg-raised border border-line px-2.5 py-1.5 text-xs text-fg"
                      >
                        {renderTempIcon(item.temp, 'w-3.5 h-3.5 shrink-0')}
                        <span className="break-words">
                          {t('games.digSpotLabel', {
                            num: String(item.num),
                            temp: t(tempLabelKey(item.temp)),
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* COMPLETED PHASE */}
      {!loading && session.status === 'completed' && (
        <div className="space-y-3.5">
          <div className="games-table rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-xl font-semibold text-fg break-words">
              {isWinner
                ? t('games.youWon')
                : t('games.partnerWon', { partner: partner.display_name })}
            </h3>

            {session.reward_title ? (
              isWinner || session.reward_coupon_id ? (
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
              )
            ) : null}

            {!session.reward_title && session.reward_coupon_id && (
              <p className="text-xs text-accent break-words flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{t('games.rewardClaimed')}</span>
              </p>
            )}
          </div>

          <div className="games-table rounded-2xl p-3 space-y-2">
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

          <div className="games-table rounded-2xl p-3 space-y-2">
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
        <div className="games-table rounded-2xl p-4 space-y-1">
          <p className="text-sm font-medium text-fg break-words">{t('games.matchCancelled')}</p>
          <p className="text-xs text-muted break-words">{t('games.cancelKeptHidden')}</p>
        </div>
      )}

      {/* CANCEL ACTION */}
      {!loading && (session.status === 'setup' || session.status === 'active') && (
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
