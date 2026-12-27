import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Dices,
  Flag,
  Gift,
  Lock,
  RefreshCw,
  Shield,
  Shuffle,
  Star,
  Trophy,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import { Dice3D } from './components/Dice3D';
import { FlipCard } from './components/FlipCard';
import { ScratchOffCoupon } from './components/ScratchOffCoupon';
import { SoundToggleButton } from './components/SoundToggleButton';
import { playGameSound } from './lib/soundEngine';
import type { GameSessionRow } from './gameTypes';
import {
  DARE_MOOD_ORDER,
  LUDO_DARE_DECKS,
  pickDarePresetText,
  readSavedDareMood,
  saveDareMood,
  type DareMood,
} from './ludoDareDecks';
import {
  cancelGameSession,
  claimGameReward,
  getGameSession,
  moveLudoToken,
  releaseLudoRansom,
  rollLudoDie,
  setLudoRansom,
} from './gamesRepo';
import {
  gridToHomeStretch,
  gridToTrackIndex,
  isSafeTrackSquare,
  LUDO_FINISH_POS,
  LUDO_MAX_RANSOM_LENGTH,
  LUDO_RANSOM_POS,
  LUDO_START_A,
  LUDO_START_B,
  LUDO_TOKENS_PER_PLAYER,
  LUDO_YARD_POS,
  parseLudoConfig,
  parseLudoPublicState,
  relativeToGlobalTrack,
} from './ludoLogic';

interface RansomLudoGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

interface PlacedToken {
  side: 'a' | 'b';
  ownerId: string;
  tokenIndex: number;
  pos: number;
  isLegal: boolean;
}

function locationBucket(pos: number): string {
  if (pos === LUDO_YARD_POS) return 'yard';
  if (pos === LUDO_RANSOM_POS) return 'hold';
  if (pos === LUDO_FINISH_POS) return 'done';
  return `pos:${pos}`;
}

export function RansomLudoGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: RansomLudoGameProps) {
  const { t, language } = useI18n();
  const [current, setCurrent] = useState<GameSessionRow>(session);
  const [busy, setBusy] = useState(false);
  const [rollingDie, setRollingDie] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ransomInput, setRansomInput] = useState('');
  const [dareMood, setDareMood] = useState<DareMood>(() => readSavedDareMood());
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rewardClaimedMsg, setRewardClaimedMsg] = useState(false);
  const [dareCardFlipped, setDareCardFlipped] = useState(false);
  const prevPhaseRef = useRef<string | null>(null);

  const moodLabel = (mood: DareMood) =>
    mood === 'cozy'
      ? t('games.ludoMoodCozy')
      : mood === 'playful'
        ? t('games.ludoMoodPlayful')
        : t('games.ludoMoodBold');

  const handleSelectMood = (next: DareMood) => {
    setDareMood(next);
    saveDareMood(next);
  };

  const activeDareDeck = LUDO_DARE_DECKS[dareMood];

  const handleShuffleDarePreset = () => {
    if (activeDareDeck.length === 0) return;
    const currentIdx = activeDareDeck.findIndex(
      (item) => pickDarePresetText(item, language) === ransomInput
    );
    const nextIdx =
      currentIdx >= 0
        ? (currentIdx + 1) % activeDareDeck.length
        : Math.floor(Math.random() * activeDareDeck.length);
    setRansomInput(pickDarePresetText(activeDareDeck[nextIdx], language));
    playGameSound('step');
  };

  useEffect(() => {
    setCurrent(session);
  }, [session]);

  const refreshSession = useCallback(async () => {
    const { data, error } = await getGameSession(current.id);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      setCurrent(data);
    }
  }, [current.id]);

  useEffect(() => {
    if (refreshTick > 0) {
      void refreshSession();
    }
  }, [refreshTick, refreshSession]);

  const config = useMemo(
    () => parseLudoConfig(current.config, current.player_a, current.player_b),
    [current.config, current.player_a, current.player_b]
  );

  const state = useMemo(
    () => parseLudoPublicState(current.public_state, current.player_a, current.player_b),
    [current.public_state, current.player_a, current.player_b]
  );

  const mySide: 'a' | 'b' = current.player_a === me.id ? 'a' : 'b';
  const isMyTurn = current.status === 'active' && current.current_turn_user_id === me.id;
  const isWinner = current.status === 'completed' && current.winner_id === me.id;
  const myTokens = state.tokens[me.id] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const partnerTokens = state.tokens[partner.id] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const aTokens = state.tokens[current.player_a] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const bTokens = state.tokens[current.player_b] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const startA = config.start_squares[current.player_a] ?? LUDO_START_A;
  const startB = config.start_squares[current.player_b] ?? LUDO_START_B;

  // Trigger 3D flip animation when entering dare prompt phase
  useEffect(() => {
    const showDare =
      current.status === 'active' && isMyTurn && state.phase === 'awaiting_ransom_prompt';
    if (showDare) {
      if (prevPhaseRef.current !== 'awaiting_ransom_prompt') {
        playGameSound('capture');
        setDareCardFlipped(false);
        const timer = window.setTimeout(() => {
          setDareCardFlipped(true);
          playGameSound('cardFlip');
        }, 180);
        prevPhaseRef.current = state.phase;
        return () => window.clearTimeout(timer);
      }
      setDareCardFlipped(true);
    } else {
      setDareCardFlipped(false);
    }
    prevPhaseRef.current = state.phase;
    return undefined;
  }, [current.status, isMyTurn, state.phase]);

  const myHomeCount = myTokens.filter((p) => p === LUDO_FINISH_POS).length;
  const partnerHomeCount = partnerTokens.filter((p) => p === LUDO_FINISH_POS).length;
  const aHomeCount = aTokens.filter((p) => p === LUDO_FINISH_POS).length;
  const bHomeCount = bTokens.filter((p) => p === LUDO_FINISH_POS).length;

  const myHeldRansoms = state.held_ransoms[me.id] ?? {};
  const legalSet = useMemo(
    () =>
      new Set(
        isMyTurn && state.phase === 'awaiting_move' ? state.legal_tokens : []
      ),
    [isMyTurn, state.phase, state.legal_tokens]
  );

  // Determine whether multiple legal pawns share the same square/zone
  const stackedLegalIndices = useMemo(() => {
    if (!isMyTurn || state.phase !== 'awaiting_move' || state.legal_tokens.length < 2) {
      return [] as number[];
    }
    const counts = new Map<string, number[]>();
    for (const idx of state.legal_tokens) {
      const bucket = locationBucket(myTokens[idx] ?? LUDO_YARD_POS);
      const list = counts.get(bucket) ?? [];
      list.push(idx);
      counts.set(bucket, list);
    }
    const out: number[] = [];
    for (const list of counts.values()) {
      if (list.length > 1) out.push(...list);
    }
    return out.sort((x, y) => x - y);
  }, [isMyTurn, state.phase, state.legal_tokens, myTokens]);

  const allPlacedTokens = useMemo<PlacedToken[]>(() => {
    const out: PlacedToken[] = [];
    aTokens.forEach((pos, idx) => {
      out.push({
        side: 'a',
        ownerId: current.player_a,
        tokenIndex: idx,
        pos,
        isLegal: mySide === 'a' && legalSet.has(idx),
      });
    });
    bTokens.forEach((pos, idx) => {
      out.push({
        side: 'b',
        ownerId: current.player_b,
        tokenIndex: idx,
        pos,
        isLegal: mySide === 'b' && legalSet.has(idx),
      });
    });
    return out;
  }, [aTokens, bTokens, current.player_a, current.player_b, mySide, legalSet]);

  const tokensByTrack = useMemo(() => {
    const map = new Map<number, PlacedToken[]>();
    for (const tok of allPlacedTokens) {
      if (tok.pos >= 0 && tok.pos <= 27) {
        const start = tok.side === 'a' ? startA : startB;
        const globalSq = relativeToGlobalTrack(start, tok.pos);
        if (globalSq !== null) {
          const list = map.get(globalSq) ?? [];
          list.push(tok);
          map.set(globalSq, list);
        }
      }
    }
    return map;
  }, [allPlacedTokens, startA, startB]);

  const tokensByHome = useMemo(() => {
    const map = new Map<string, PlacedToken[]>();
    for (const tok of allPlacedTokens) {
      if (tok.pos >= 28 && tok.pos <= 31) {
        const key = `${tok.side}:${tok.pos}`;
        const list = map.get(key) ?? [];
        list.push(tok);
        map.set(key, list);
      }
    }
    return map;
  }, [allPlacedTokens]);

  const aYard = allPlacedTokens.filter((tok) => tok.side === 'a' && tok.pos === LUDO_YARD_POS);
  const bYard = allPlacedTokens.filter((tok) => tok.side === 'b' && tok.pos === LUDO_YARD_POS);
  const aHold = allPlacedTokens.filter((tok) => tok.side === 'a' && tok.pos === LUDO_RANSOM_POS);
  const bHold = allPlacedTokens.filter((tok) => tok.side === 'b' && tok.pos === LUDO_RANSOM_POS);

  const aLabel = current.player_a === me.id ? t('games.ludoYouLabel') : partner.display_name;
  const bLabel = current.player_b === me.id ? t('games.ludoYouLabel') : partner.display_name;

  function applyUpdatedSession(next: GameSessionRow) {
    setCurrent(next);
    onSessionUpdated(next);
  }

  async function handleRoll() {
    if (!isMyTurn || state.phase !== 'awaiting_roll' || busy) return;
    setBusy(true);
    setRollingDie(true);
    setErrorMsg(null);
    playGameSound('dice');
    const { data, error } = await rollLudoDie(current.id);
    setRollingDie(false);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) applyUpdatedSession(data.session);
  }

  async function handleMoveToken(tokenIndex: number) {
    if (!isMyTurn || state.phase !== 'awaiting_move' || !legalSet.has(tokenIndex) || busy) return;
    setBusy(true);
    setErrorMsg(null);
    playGameSound('step');
    const { data, error } = await moveLudoToken(current.id, tokenIndex);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) applyUpdatedSession(data.session);
  }

  async function handleSetRansom(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = ransomInput.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await setLudoRansom(current.id, cleaned);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    playGameSound('cardFlip');
    setRansomInput('');
    if (data) applyUpdatedSession(data.session);
  }

  async function handleReleaseRansom(tokenIndex: number) {
    if (!isMyTurn || state.phase !== 'awaiting_roll' || busy) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await releaseLudoRansom(current.id, tokenIndex);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    playGameSound('coin');
    if (data) applyUpdatedSession(data.session);
  }

  async function handleClaimReward() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await claimGameReward(current.id);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      playGameSound('coin');
      setRewardClaimedMsg(true);
      applyUpdatedSession(data.session);
    }
  }

  async function handleCancel() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await cancelGameSession(current.id);
    setBusy(false);
    setConfirmCancel(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) applyUpdatedSession(data);
  }

  function describeTokenState(pos: number): string {
    if (pos === LUDO_YARD_POS) return t('games.ludoTokenInYard');
    if (pos === LUDO_RANSOM_POS) return t('games.ludoTokenInHold');
    if (pos === LUDO_FINISH_POS) return t('games.ludoTokenFinished');
    return t('games.ludoTokenOnSquare');
  }

  function renderTokenChip(tok: PlacedToken, compact: boolean) {
    const label = `${tok.tokenIndex + 1}`;
    const pawnSideCls = tok.side === 'a' ? 'ludo-pawn-a' : 'ludo-pawn-b';
    const sizeCls = compact ? 'w-5 h-5 text-[10px]' : 'w-6 h-6 text-[11px]';

    if (tok.isLegal) {
      return (
        <button
          key={`${tok.side}-${tok.tokenIndex}`}
          type="button"
          disabled={busy}
          onClick={() => void handleMoveToken(tok.tokenIndex)}
          aria-label={t('games.ludoTokenAria', {
            num: label,
            state: describeTokenState(tok.pos),
          })}
          className={`ludo-pawn ludo-pawn-legal ${pawnSideCls} ${sizeCls} shrink-0`}
        >
          {label}
        </button>
      );
    }

    return (
      <span
        key={`${tok.side}-${tok.tokenIndex}`}
        aria-label={t('games.ludoTokenAria', {
          num: label,
          state: describeTokenState(tok.pos),
        })}
        className={`ludo-pawn ${pawnSideCls} ${sizeCls} shrink-0`}
      >
        {label}
      </span>
    );
  }

  const lastRoll = state.last_roll;
  const lastRollActor = lastRoll
    ? lastRoll.actor_id === me.id
      ? t('games.ludoYouLabel')
      : partner.display_name
    : '';
  const shownDie = state.pending_die ?? lastRoll?.die ?? null;

  const myHeldEntries = myTokens
    .map((pos, idx) => ({ pos, idx, info: myHeldRansoms[String(idx)] }))
    .filter((item) => item.pos === LUDO_RANSOM_POS && item.info?.status === 'held');

  const statusLabel =
    current.status === 'active'
      ? t('games.statusActive')
      : current.status === 'completed'
        ? t('games.statusCompleted')
        : t('games.statusCancelled');

  const borderCells: Array<{ row: number; col: number; trackIdx: number }> = [];
  const homeCells: Array<{ row: number; col: number; side: 'a' | 'b'; relPos: number }> = [];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const tr = gridToTrackIndex(row, col);
      if (tr !== null) {
        borderCells.push({ row, col, trackIdx: tr });
        continue;
      }
      const hs = gridToHomeStretch(row, col);
      if (hs !== null) {
        homeCells.push({ row, col, side: hs.side, relPos: hs.relPos });
      }
    }
  }

  const showDareModal =
    current.status === 'active' && isMyTurn && state.phase === 'awaiting_ransom_prompt';

  return (
    <div className="games-theme space-y-3.5 pb-8">
      {/* Header */}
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
            onClick={() => void refreshSession()}
            aria-label={t('games.refreshAria')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Match Title & Compact Score */}
      <div className="games-table rounded-2xl p-3.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-fg break-words">
            {t('games.ransomLudoTitle')}
          </h2>
          <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-accent shrink-0">
            {statusLabel}
          </span>
        </div>
        <p className="text-xs text-muted break-words">
          {t('games.opponentLine', { partner: partner.display_name })}
        </p>
        <p className="text-xs text-fg break-words">
          {t('games.ludoHomeScore', {
            mine: String(myHomeCount),
            theirs: String(partnerHomeCount),
            partner: partner.display_name,
            total: String(LUDO_TOKENS_PER_PLAYER),
          })}
        </p>
        <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted break-words">{t('games.ludoMoodLabel')}</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('games.ludoMoodLabel')}>
            {DARE_MOOD_ORDER.map((mood) => {
              const active = dareMood === mood;
              return (
                <button
                  key={mood}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectMood(mood)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer tactile-press ${
                    active
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-raised text-muted border-line hover:text-fg hover:border-accent'
                  }`}
                >
                  {moodLabel(mood)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Staked reward preview during active play */}
      {current.reward_title && current.status !== 'completed' && (
        <div className="rounded-xl bg-raised border border-line px-3 py-2 flex items-start gap-2">
          <Gift className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] text-accent break-words">{t('games.stakedRewardLabel')}</p>
            <p className="text-xs font-medium text-fg break-words">{current.reward_title}</p>
            {current.reward_description && (
              <p className="text-[11px] text-muted break-words">{current.reward_description}</p>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Completed Banner with Scratch-Off Coupon */}
      {current.status === 'completed' && (
        <div className="games-table rounded-2xl p-4 space-y-3 border border-accent">
          <p className="font-display text-xl font-semibold text-fg break-words">
            {isWinner
              ? t('games.youWon')
              : t('games.partnerWon', { partner: partner.display_name })}
          </p>

          {current.reward_title ? (
            isWinner || current.reward_coupon_id || rewardClaimedMsg ? (
              <ScratchOffCoupon
                title={current.reward_title}
                description={current.reward_description}
                claimed={Boolean(current.reward_coupon_id || rewardClaimedMsg)}
                canClaim={isWinner && !current.reward_coupon_id && !rewardClaimedMsg}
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
        </div>
      )}

      {/* Cancelled Banner */}
      {current.status === 'cancelled' && (
        <div className="games-table rounded-2xl p-4 flex items-center gap-2 text-xs text-muted">
          <XCircle className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('games.matchCancelled')}</span>
        </div>
      )}

      {/* Turn Controls & 3D Die Panel */}
      {current.status === 'active' && (
        <div
          className={`rounded-2xl p-3 space-y-2.5 ${
            isMyTurn ? 'games-turn-banner' : 'games-turn-banner-wait'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold text-fg flex items-center gap-2 break-words">
                {isMyTurn && <span className="games-turn-dot shrink-0" aria-hidden="true" />}
                <span>
                  {isMyTurn
                    ? t('games.yourTurn')
                    : t('games.partnerTurn', { partner: partner.display_name })}
                </span>
              </p>
              {lastRoll ? (
                <p className="text-xs text-muted break-words">
                  {t('games.ludoLastRoll', {
                    actor: lastRollActor,
                    die: String(lastRoll.die),
                  })}
                </p>
              ) : (
                <p className="text-xs text-muted break-words">{t('games.ludoBonusTurnNote')}</p>
              )}
              {lastRoll?.forfeited && (
                <p className="text-xs text-accent break-words">{t('games.ludoThreeSixes')}</p>
              )}
              {!lastRoll?.forfeited && lastRoll?.auto_passed && (
                <p className="text-xs text-accent break-words">{t('games.ludoNoLegalMove')}</p>
              )}
            </div>

            <div className="shrink-0">
              <Dice3D
                value={shownDie}
                rolling={rollingDie}
                rollKey={lastRoll?.turn_number}
                size="md"
                interactive={isMyTurn && state.phase === 'awaiting_roll'}
                disabled={busy}
                onClick={() => void handleRoll()}
                ariaLabel={t('games.ludoRollDie')}
              />
            </div>
          </div>

          {isMyTurn && state.phase === 'awaiting_roll' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRoll()}
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <Dices className="w-4 h-4 shrink-0" />
              <span>{busy ? t('games.ludoRolling') : t('games.ludoRollDie')}</span>
            </button>
          )}

          {isMyTurn && state.phase === 'awaiting_move' && state.pending_die !== null && (
            <p className="text-xs font-medium text-accent break-words">
              {t('games.ludoPickToken', { die: String(state.pending_die) })}
            </p>
          )}

          {!isMyTurn && state.phase === 'awaiting_move' && (
            <p className="text-xs text-muted break-words">
              {t('games.ludoWaitingPartnerMove', { partner: partner.display_name })}
            </p>
          )}

          {!isMyTurn && state.phase === 'awaiting_ransom_prompt' && (
            <p className="text-xs text-accent break-words">
              {t('games.ludoWaitingRansomSet', { partner: partner.display_name })}
            </p>
          )}
        </div>
      )}

      {/* My Held Pawns Dare Card */}
      {current.status === 'active' && myHeldEntries.length > 0 && (
        <div className="games-table rounded-2xl p-3.5 space-y-2.5 border border-accent-alt">
          {myHeldEntries.map(({ idx, info }) => (
            <div key={idx} className="space-y-2">
              <div className="flex items-start gap-2">
                <Lock className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <p className="text-xs text-fg break-words">
                  {t('games.ludoHeldTokenNotice', {
                    num: String(idx + 1),
                    prompt: info.prompt ?? '',
                  })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isMyTurn && state.phase === 'awaiting_roll' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReleaseRansom(idx)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-raised border border-accent text-xs font-medium text-fg cursor-pointer hover:bg-accent hover:text-on-accent disabled:opacity-40"
                  >
                    {t('games.ludoAcceptRansom')}
                  </button>
                )}
                <span className="text-xs text-muted break-words">{t('games.ludoOrRollSix')}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Classic 8x8 Ludo Board (no raw 0..27 track numbers) */}
      <div className="games-table rounded-2xl p-2 space-y-2.5">
        <div
          className="ludo-board-frame grid grid-cols-8 grid-rows-8 gap-0.5 aspect-square w-full max-w-[360px] mx-auto"
          role="grid"
          aria-label={t('games.ransomLudoTitle')}
        >
          {/* Outer 28-square track */}
          {borderCells.map(({ row, col, trackIdx }) => {
            const safe = isSafeTrackSquare(trackIdx);
            const isStartA = trackIdx === startA;
            const isStartB = trackIdx === startB;
            const cellTokens = tokensByTrack.get(trackIdx) ?? [];
            const cellCls = isStartA
              ? 'ludo-start-a'
              : isStartB
                ? 'ludo-start-b'
                : safe
                  ? 'ludo-track-safe'
                  : 'ludo-track-cell';

            return (
              <div
                key={`t-${trackIdx}`}
                style={{ gridRow: row + 1, gridColumn: col + 1 }}
                className={`relative rounded ${cellCls} flex flex-wrap items-center justify-center gap-0.5 p-0.5 min-w-0 min-h-0`}
              >
                {cellTokens.length === 0 && isStartA && (
                  <ArrowRight className="w-3.5 h-3.5 opacity-90" aria-hidden="true" />
                )}
                {cellTokens.length === 0 && isStartB && (
                  <ArrowLeft className="w-3.5 h-3.5 opacity-90" aria-hidden="true" />
                )}
                {cellTokens.length === 0 && !isStartA && !isStartB && safe && (
                  <Star className="w-3.5 h-3.5 ludo-safe-star" aria-hidden="true" />
                )}
                {cellTokens.map((tok) => renderTokenChip(tok, cellTokens.length > 1))}
              </div>
            );
          })}

          {/* Color-tinted home stretches (4 squares each) */}
          {homeCells.map(({ row, col, side, relPos }) => {
            const key = `${side}:${relPos}`;
            const cellTokens = tokensByHome.get(key) ?? [];
            const isFinal = relPos === 31;
            const cls = side === 'a' ? 'ludo-home-a' : 'ludo-home-b';

            return (
              <div
                key={key}
                style={{ gridRow: row + 1, gridColumn: col + 1 }}
                className={`relative rounded ${cls} flex flex-wrap items-center justify-center gap-0.5 p-0.5 min-w-0 min-h-0`}
              >
                {cellTokens.length === 0 && isFinal && (
                  <Flag className="w-3.5 h-3.5 text-fg opacity-75" aria-hidden="true" />
                )}
                {cellTokens.length === 0 && !isFinal && side === 'a' && (
                  <ChevronDown className="w-3 h-3 text-fg opacity-35" aria-hidden="true" />
                )}
                {cellTokens.length === 0 && !isFinal && side === 'b' && (
                  <ChevronUp className="w-3 h-3 text-fg opacity-35" aria-hidden="true" />
                )}
                {cellTokens.map((tok) => renderTokenChip(tok, cellTokens.length > 1))}
              </div>
            );
          })}

          {/* A Ransom Cage */}
          <div
            style={{ gridRow: '2 / span 2', gridColumn: '2 / span 2' }}
            className="ludo-cage ludo-cage-a p-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] text-muted flex items-center gap-0.5 leading-tight break-words">
              <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>{t('games.ludoHoldLabel')}</span>
            </span>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {aHold.map((tok) => renderTokenChip(tok, true))}
            </div>
          </div>

          {/* A Corner Home Yard (Warm Gold) */}
          <div
            style={{ gridRow: '2 / span 2', gridColumn: '6 / span 2' }}
            className="ludo-yard-a p-1.5 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] font-semibold text-fg text-center leading-tight break-words">
              {aLabel}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-1">
              {aYard.map((tok) => (
                <span key={`${tok.side}-${tok.tokenIndex}`} className="ludo-yard-nest">
                  {renderTokenChip(tok, true)}
                </span>
              ))}
            </div>
          </div>

          {/* B Corner Home Yard (Rose Coral) */}
          <div
            style={{ gridRow: '6 / span 2', gridColumn: '2 / span 2' }}
            className="ludo-yard-b p-1.5 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] font-semibold text-fg text-center leading-tight break-words">
              {bLabel}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-1">
              {bYard.map((tok) => (
                <span key={`${tok.side}-${tok.tokenIndex}`} className="ludo-yard-nest">
                  {renderTokenChip(tok, true)}
                </span>
              ))}
            </div>
          </div>

          {/* B Ransom Cage */}
          <div
            style={{ gridRow: '6 / span 2', gridColumn: '6 / span 2' }}
            className="ludo-cage ludo-cage-b p-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] text-muted flex items-center gap-0.5 leading-tight break-words">
              <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>{t('games.ludoHoldLabel')}</span>
            </span>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {bHold.map((tok) => renderTokenChip(tok, true))}
            </div>
          </div>

          {/* Centered Trophy Home Hubs */}
          <div
            style={{ gridRow: '4 / span 2', gridColumn: '2 / span 2' }}
            className="ludo-trophy-hub p-1 flex flex-col items-center justify-center text-center gap-0.5 min-w-0 min-h-0"
          >
            <Trophy className="w-4 h-4 text-accent" aria-hidden="true" />
            <span className="text-[9px] text-fg leading-tight break-words">{aLabel}</span>
            <span className="text-xs font-bold text-fg leading-none">
              {aHomeCount}/{LUDO_TOKENS_PER_PLAYER}
            </span>
          </div>

          <div
            style={{ gridRow: '4 / span 2', gridColumn: '6 / span 2' }}
            className="ludo-trophy-hub-b p-1 flex flex-col items-center justify-center text-center gap-0.5 min-w-0 min-h-0"
          >
            <Trophy className="w-4 h-4 text-fg" aria-hidden="true" />
            <span className="text-[9px] text-fg leading-tight break-words">{bLabel}</span>
            <span className="text-xs font-bold text-fg leading-none">
              {bHomeCount}/{LUDO_TOKENS_PER_PLAYER}
            </span>
          </div>
        </div>

        {/* Clean color-swatch legend (no codes) */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted px-1">
          <span className="w-2.5 h-2.5 rounded-full ludo-swatch-a shrink-0" aria-hidden="true" />
          <span className="w-2.5 h-2.5 rounded-full ludo-swatch-b shrink-0" aria-hidden="true" />
          <Shield className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
          <span className="break-words text-center">
            {t('games.ludoLegendLine', { me: aLabel, partner: bLabel })}
          </span>
        </div>
      </div>

      {/* Compact stacked-pawn helper strip ONLY when multiple legal pawns share one square/zone */}
      {stackedLegalIndices.length > 0 && (
        <div className="games-table rounded-2xl p-3 space-y-2 border border-accent">
          <p className="text-xs text-accent font-medium break-words">
            {t('games.ludoYourTokensLabel')} · {t('games.ludoStackHelper')}
          </p>
          <div className="flex flex-wrap gap-2">
            {stackedLegalIndices.map((idx) => (
              <button
                key={idx}
                type="button"
                disabled={busy}
                onClick={() => void handleMoveToken(idx)}
                className="flex-1 min-h-[44px] rounded-xl px-3 py-2 bg-accent text-on-accent text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {t('games.ludoTokenAria', {
                  num: String(idx + 1),
                  state: describeTokenState(myTokens[idx] ?? LUDO_YARD_POS),
                })}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Dare History Log */}
      {state.ransom_log.length > 0 && (
        <div className="games-table rounded-2xl p-3.5 space-y-2">
          <h3 className="text-xs font-medium text-accent break-words">
            {t('games.ludoRansomLogTitle')}
          </h3>
          <ul className="space-y-1.5">
            {state.ransom_log
              .slice()
              .reverse()
              .slice(0, 6)
              .map((entry, idx) => {
                const actor = entry.by_id === me.id ? t('games.ludoYouLabel') : partner.display_name;
                return (
                  <li
                    key={`${entry.at}-${idx}`}
                    className="text-xs text-muted bg-raised rounded-lg px-2.5 py-2 border border-line break-words"
                  >
                    {entry.action === 'accepted'
                      ? t('games.ludoRansomLogAccepted', { by: actor, prompt: entry.prompt })
                      : t('games.ludoRansomLogSet', { by: actor, prompt: entry.prompt })}
                  </li>
                );
              })}
          </ul>
        </div>
      )}

      {/* Cancel match */}
      {current.status === 'active' && (
        <div className="pt-1">
          {confirmCancel ? (
            <div className="games-table rounded-2xl p-3 space-y-2 border border-accent">
              <p className="text-xs text-fg break-words">{t('games.ludoCancelConfirmText')}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCancel()}
                  className="flex-1 min-h-[44px] rounded-xl bg-accent-alt text-fg border border-line text-xs font-medium cursor-pointer disabled:opacity-40"
                >
                  {t('games.cancelConfirmAction')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="flex-1 min-h-[44px] rounded-xl bg-surface border border-line text-xs text-fg cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="w-full min-h-[44px] rounded-xl bg-surface border border-line text-xs text-muted hover:text-fg hover:border-accent cursor-pointer"
            >
              {t('games.cancelMatch')}
            </button>
          )}
        </div>
      )}

      {/* Playful FlipCard Dare Modal on Capture */}
      {showDareModal && (
        <div
          className="games-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('games.ludoRansomCaptureTitle')}
        >
          <div className="w-full max-w-[360px]">
            <FlipCard
              flipped={dareCardFlipped}
              back={
                <div className="p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[260px]">
                  <Lock className="w-8 h-8 text-accent" aria-hidden="true" />
                  <p className="font-display text-lg font-semibold text-fg break-words">
                    {t('games.ludoRansomCardBack')}
                  </p>
                </div>
              }
              front={
                <form
                  onSubmit={handleSetRansom}
                  className="bg-surface border border-accent rounded-2xl p-4 space-y-3"
                >
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-semibold text-fg flex items-center gap-2 break-words">
                      <Lock className="w-4 h-4 text-accent shrink-0" />
                      <span>{t('games.ludoRansomCaptureTitle')}</span>
                    </h3>
                    <p className="text-xs text-muted break-words">
                      {t('games.ludoRansomCaptureHint')}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-accent break-words">
                        {t('games.ludoMoodLabel')}
                      </span>
                      <button
                        type="button"
                        onClick={handleShuffleDarePreset}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-raised border border-line text-[11px] text-fg hover:border-accent flex items-center gap-1 cursor-pointer tactile-press shrink-0"
                      >
                        <Shuffle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{t('games.ludoShufflePreset')}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('games.ludoMoodLabel')}>
                      {DARE_MOOD_ORDER.map((mood) => {
                        const active = dareMood === mood;
                        return (
                          <button
                            key={mood}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleSelectMood(mood)}
                            className={`flex-1 min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-medium border cursor-pointer tactile-press ${
                              active
                                ? 'bg-accent text-on-accent border-accent'
                                : 'bg-raised text-muted border-line hover:text-fg hover:border-accent'
                            }`}
                          >
                            {moodLabel(mood)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 max-h-[180px] overflow-y-auto pr-0.5">
                    {activeDareDeck.map((item) => {
                      const presetText = pickDarePresetText(item, language);
                      const selected = ransomInput === presetText;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setRansomInput(presetText)}
                          className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs border cursor-pointer text-left break-words tactile-press ${
                            selected
                              ? 'bg-accent text-on-accent border-accent font-medium'
                              : 'bg-raised text-fg border-line hover:border-accent'
                          }`}
                        >
                          {presetText}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    maxLength={LUDO_MAX_RANSOM_LENGTH}
                    value={ransomInput}
                    onChange={(e) => setRansomInput(e.target.value)}
                    placeholder={t('games.ludoRansomPlaceholder')}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                  />

                  <button
                    type="submit"
                    disabled={busy || ransomInput.trim().length === 0}
                    className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {t('games.ludoSetRansom')}
                  </button>
                </form>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
