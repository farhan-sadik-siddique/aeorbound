import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Coffee,
  Coins,
  Croissant,
  CupSoda,
  Flag,
  Gift,
  Lamp,
  Leaf,
  Music,
  RefreshCw,
  ScrollText,
  Shuffle,
  Star,
  Trees,
  UtensilsCrossed,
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
  buyEmpireProperty,
  cancelGameSession,
  claimGameReward,
  getGameSession,
  rollEmpireTurn,
  skipEmpireAction,
  upgradeEmpireProperty,
} from './gamesRepo';
import {
  countOwnedProperties,
  EMPIRE_MAX_LEVEL,
  getEmpireRent,
  getEmpireTileSpec,
  getEmpireUpgradeCost,
  gridToEmpireTile,
  parseEmpireConfig,
  parseEmpirePublicState,
} from './empireLogic';
import {
  EMPIRE_CARD_COPY,
  EMPIRE_COPY,
  EMPIRE_TILE_COPY,
  pickEmpireBonusPrompt,
  pickEmpireText,
  type LocalizedText,
} from './empireData';

interface OurLittleEmpireGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

const GRID_CELLS = Array.from({ length: 25 }, (_, i) => ({
  row: Math.floor(i / 5),
  col: i % 5,
}));

function districtBandClass(tileIdx: number): string {
  switch (tileIdx) {
    case 0:
      return 'empire-band-start';
    case 1:
    case 2:
      return 'empire-dist-1';
    case 3:
    case 10:
      return 'empire-band-match';
    case 4:
    case 5:
      return 'empire-dist-2';
    case 6:
    case 13:
      return 'empire-band-surprise';
    case 7:
    case 9:
      return 'empire-dist-3';
    case 8:
      return 'empire-band-rest';
    case 11:
    case 12:
      return 'empire-dist-4';
    case 14:
    case 15:
      return 'empire-dist-5';
    default:
      return 'empire-dist-1';
  }
}

function districtLabelEntry(tileIdx: number): LocalizedText {
  switch (tileIdx) {
    case 1:
    case 2:
      return EMPIRE_COPY.districtMorning;
    case 4:
    case 5:
      return EMPIRE_COPY.districtLantern;
    case 7:
    case 9:
      return EMPIRE_COPY.districtTerrace;
    case 11:
    case 12:
      return EMPIRE_COPY.districtLoft;
    case 14:
    case 15:
      return EMPIRE_COPY.districtHarbor;
    default:
      return EMPIRE_COPY.districtSpecial;
  }
}

function renderTileIcon(tileIdx: number, className = 'w-4 h-4') {
  switch (tileIdx) {
    case 0:
      return <Flag className={className} aria-hidden="true" />;
    case 1:
      return <Coffee className={className} aria-hidden="true" />;
    case 2:
      return <Croissant className={className} aria-hidden="true" />;
    case 3:
    case 10:
      return <Shuffle className={className} aria-hidden="true" />;
    case 4:
      return <BookOpen className={className} aria-hidden="true" />;
    case 5:
      return <Lamp className={className} aria-hidden="true" />;
    case 6:
    case 13:
      return <Star className={className} aria-hidden="true" />;
    case 7:
      return <CupSoda className={className} aria-hidden="true" />;
    case 8:
      return <Leaf className={className} aria-hidden="true" />;
    case 9:
      return <UtensilsCrossed className={className} aria-hidden="true" />;
    case 11:
      return <Clapperboard className={className} aria-hidden="true" />;
    case 12:
      return <Music className={className} aria-hidden="true" />;
    case 14:
      return <Trees className={className} aria-hidden="true" />;
    case 15:
      return <Anchor className={className} aria-hidden="true" />;
    default:
      return <Coffee className={className} aria-hidden="true" />;
  }
}

export function OurLittleEmpireGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: OurLittleEmpireGameProps) {
  const { t, language } = useI18n();
  const [current, setCurrent] = useState<GameSessionRow>(session);
  const [busy, setBusy] = useState(false);
  const [rollingDie, setRollingDie] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rewardClaimedMsg, setRewardClaimedMsg] = useState(false);
  const [deedsOpen, setDeedsOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [promptOffset, setPromptOffset] = useState(0);
  const seenCardKeyRef = useRef<string | null>(null);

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

  const config = useMemo(() => parseEmpireConfig(current.config), [current.config]);
  const state = useMemo(
    () => parseEmpirePublicState(current.public_state, current.player_a, current.player_b),
    [current.public_state, current.player_a, current.player_b]
  );

  // Open centered FlipCard automatically when a new Match or Surprise card is drawn
  const lastCardSignature = state.last_card
    ? `${state.turns_taken}:${state.last_card.actor_id}:${state.last_card.card_id}`
    : null;

  useEffect(() => {
    if (!lastCardSignature) return;
    if (seenCardKeyRef.current === null) {
      // Do not pop modal on initial page open of an old match
      seenCardKeyRef.current = lastCardSignature;
      return;
    }
    if (seenCardKeyRef.current !== lastCardSignature) {
      seenCardKeyRef.current = lastCardSignature;
      setPromptOffset(0);
      setCardModalOpen(true);
      setCardFlipped(false);
      const timer = window.setTimeout(() => {
        setCardFlipped(true);
        playGameSound('cardFlip');
      }, 180);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [lastCardSignature]);

  const myName = pickEmpireText(EMPIRE_COPY.you, language);
  const partnerName = partner.display_name || t('games.statusActive');
  const labelFor = useCallback(
    (uid: string) => (uid === me.id ? myName : partnerName),
    [me.id, myName, partnerName]
  );
  const tileName = useCallback(
    (idx: number) => pickEmpireText(EMPIRE_TILE_COPY[idx]?.name ?? EMPIRE_TILE_COPY[0].name, language),
    [language]
  );

  const isActive = current.status === 'active';
  const isCompleted = current.status === 'completed';
  const isCancelled = current.status === 'cancelled';
  const isWinner = isCompleted && current.winner_id === me.id;
  const isMyTurn = isActive && current.current_turn_user_id === me.id;
  const myCash = state.cash[me.id] ?? 0;
  const partnerCash = state.cash[partner.id] ?? 0;
  const myNetWorth = state.net_worth[me.id] ?? myCash;
  const partnerNetWorth = state.net_worth[partner.id] ?? partnerCash;
  const myPropsCount = countOwnedProperties(state.properties, me.id);
  const partnerPropsCount = countOwnedProperties(state.properties, partner.id);
  const myPos = state.positions[me.id] ?? 0;
  const partnerPos = state.positions[partner.id] ?? 0;

  const pendingTileSpec =
    state.pending_tile !== null ? getEmpireTileSpec(state.pending_tile) : null;
  const pendingProp =
    state.pending_tile !== null ? state.properties[String(state.pending_tile)] ?? null : null;
  const pendingUpgradeCost =
    state.pending_tile !== null && pendingProp
      ? getEmpireUpgradeCost(state.pending_tile, pendingProp.level)
      : null;

  const runAction = async (
    action: () => Promise<{ data: { session: GameSessionRow } | null; error: string | null }>,
    sound?: 'dice' | 'coin' | 'step'
  ) => {
    setBusy(true);
    setErrorMsg(null);
    if (sound === 'dice') {
      setRollingDie(true);
      playGameSound('dice');
    }
    const { data, error } = await action();
    setRollingDie(false);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      void refreshSession();
      return;
    }
    if (sound === 'coin' || sound === 'step') {
      playGameSound(sound);
    }
    if (data?.session) {
      setCurrent(data.session);
      onSessionUpdated(data.session);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await cancelGameSession(current.id);
    setBusy(false);
    setConfirmCancel(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      setCurrent(data);
      onSessionUpdated(data);
    }
  };

  const handleClaimReward = async () => {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await claimGameReward(current.id);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data?.session) {
      playGameSound('coin');
      setCurrent(data.session);
      setRewardClaimedMsg(true);
      onSessionUpdated(data.session);
    }
  };

  const ownedDeeds = useMemo(() => {
    const mine: Array<{ tileIdx: number; level: number; rent: number }> = [];
    const theirs: Array<{ tileIdx: number; level: number; rent: number }> = [];
    for (const [k, prop] of Object.entries(state.properties)) {
      const tileIdx = Number(k);
      if (!Number.isInteger(tileIdx)) continue;
      const item = { tileIdx, level: prop.level, rent: getEmpireRent(tileIdx, prop.level) };
      if (prop.owner === me.id) mine.push(item);
      else theirs.push(item);
    }
    mine.sort((a, b) => a.tileIdx - b.tileIdx);
    theirs.sort((a, b) => a.tileIdx - b.tileIdx);
    return { mine, theirs };
  }, [state.properties, me.id]);

  const inspectedIndex = selectedTile ?? state.pending_tile ?? myPos;
  const inspectedSpec = getEmpireTileSpec(inspectedIndex);
  const inspectedCopy = EMPIRE_TILE_COPY[inspectedIndex];
  const inspectedProp = state.properties[String(inspectedIndex)] ?? null;

  const lastCardCopy = state.last_card ? EMPIRE_CARD_COPY[state.last_card.card_id] : null;
  const recentLog = [...state.log].reverse().slice(0, 8);

  const openLastCard = () => {
    if (!state.last_card || !lastCardCopy) return;
    setCardModalOpen(true);
    setCardFlipped(true);
    playGameSound('cardFlip');
  };

  const renderUpgradePips = (level: number) => (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {Array.from({ length: EMPIRE_MAX_LEVEL }, (_, i) => (
        <span
          key={i}
          className={i < level ? 'empire-upgrade-pip' : 'empire-upgrade-pip-dim'}
        />
      ))}
    </span>
  );

  const renderLogEntry = (entry: (typeof state.log)[number], idx: number) => {
    const actor = labelFor(entry.actor_id);
    const tName = typeof entry.tile === 'number' ? tileName(entry.tile) : '';
    const amount = entry.amount ?? 0;

    switch (entry.event) {
      case 'buy':
        return pickEmpireText(EMPIRE_COPY.logBuy, language, { actor, tile: tName, amount });
      case 'upgrade':
        return pickEmpireText(EMPIRE_COPY.logUpgrade, language, {
          actor,
          tile: tName,
          level: entry.level ?? 2,
          amount,
        });
      case 'rent':
        return pickEmpireText(EMPIRE_COPY.logRent, language, { actor, tile: tName, amount });
      case 'bankrupt':
        return pickEmpireText(EMPIRE_COPY.logBankrupt, language, { actor, tile: tName });
      case 'start':
        return pickEmpireText(EMPIRE_COPY.logStart, language, { actor });
      case 'rest':
        return pickEmpireText(EMPIRE_COPY.logRest, language, { actor, amount });
      case 'skip':
        return pickEmpireText(EMPIRE_COPY.logSkip, language, { actor, tile: tName });
      case 'cannot_afford':
        return pickEmpireText(EMPIRE_COPY.logCannotAfford, language, { actor, tile: tName });
      case 'own_tile':
        return pickEmpireText(EMPIRE_COPY.logOwn, language, { actor, tile: tName });
      case 'card': {
        const cardTitle = entry.card_id
          ? pickEmpireText(
              EMPIRE_CARD_COPY[entry.card_id]?.title ?? { en: entry.card_id, bn: entry.card_id },
              language
            )
          : `#${idx + 1}`;
        return pickEmpireText(EMPIRE_COPY.logCard, language, { actor, card: cardTitle });
      }
      default:
        return `${actor} ${tName}`.trim();
    }
  };

  const winReasonText =
    state.win_reason === 'net_worth_goal'
      ? pickEmpireText(EMPIRE_COPY.winReasonGoal, language)
      : state.win_reason === 'bankruptcy'
        ? pickEmpireText(EMPIRE_COPY.winReasonBankruptcy, language)
        : state.win_reason === 'turn_cap'
          ? pickEmpireText(EMPIRE_COPY.winReasonTurnCap, language)
          : '';

  return (
    <div className="games-theme space-y-3 pb-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-line text-xs text-fg flex items-center gap-1.5 cursor-pointer hover:border-accent"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('common.back')}</span>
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

      {/* Compact Title & Goal */}
      <div className="games-table rounded-2xl px-3.5 py-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-display text-xl font-semibold text-fg break-words">
            {t('games.empireTitle')}
          </h2>
          <p className="text-[11px] text-accent break-words">
            {pickEmpireText(EMPIRE_COPY.goalLine, language, {
              goal: config.target_net_worth,
              turn: state.turns_taken,
              cap: config.turn_cap,
            })}
          </p>
        </div>
        <span className="text-[11px] px-2 py-1 rounded-full bg-raised border border-line text-muted shrink-0">
          {isCompleted
            ? t('games.statusCompleted')
            : isCancelled
              ? t('games.statusCancelled')
              : t('games.statusActive')}
        </span>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Staked reward preview while active */}
      {current.reward_title && !isCompleted && (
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

      {/* Completed / cancelled banners */}
      {isCompleted && (
        <div className="games-table rounded-2xl p-4 space-y-3 border border-accent">
          <div className="flex items-start gap-2">
            <Flag className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <p className="font-display text-xl font-semibold text-fg break-words">
                {isWinner
                  ? t('games.youWon')
                  : t('games.partnerWon', { partner: partnerName })}
              </p>
              {winReasonText && <p className="text-xs text-muted break-words">{winReasonText}</p>}
            </div>
          </div>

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
                {t('games.rewardPendingWinner', { partner: partnerName })}
              </p>
            )
          ) : null}
        </div>
      )}

      {isCancelled && (
        <div className="games-table rounded-2xl p-4 flex items-center gap-2 text-xs text-muted">
          <XCircle className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('games.matchCancelled')}</span>
        </div>
      )}

      {/* Compact Player Standings (no A/B codes) */}
      <div className="grid grid-cols-2 gap-2">
        <div
          className={`rounded-2xl px-3 py-2 space-y-0.5 border ${
            isMyTurn ? 'games-turn-banner' : 'bg-surface border-line'
          }`}
        >
          <p className="text-xs text-fg font-semibold flex items-center gap-1.5 break-words">
            <span className="empire-token-me shrink-0" aria-hidden="true" />
            <span>{myName}</span>
          </p>
          <p className="text-sm font-semibold text-fg flex items-center gap-1">
            <Coins className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>{myCash}</span>
          </p>
          <p className="text-[11px] text-muted break-words">
            {pickEmpireText(EMPIRE_COPY.netWorthLabel, language)}: {myNetWorth} · {myPropsCount}
          </p>
        </div>

        <div
          className={`rounded-2xl px-3 py-2 space-y-0.5 border ${
            isActive && !isMyTurn ? 'bg-raised border-accent' : 'bg-surface border-line'
          }`}
        >
          <p className="text-xs text-fg font-semibold flex items-center gap-1.5 break-words">
            <span className="empire-token-partner shrink-0" aria-hidden="true" />
            <span>{partnerName}</span>
          </p>
          <p className="text-sm font-semibold text-fg flex items-center gap-1">
            <Coins className="w-3.5 h-3.5 text-muted shrink-0" />
            <span>{partnerCash}</span>
          </p>
          <p className="text-[11px] text-muted break-words">
            {pickEmpireText(EMPIRE_COPY.netWorthLabel, language)}: {partnerNetWorth} · {partnerPropsCount}
          </p>
        </div>
      </div>

      {/* 5x5 Monopoly-Style Perimeter Board + Live Center Table */}
      <div className="games-table rounded-2xl p-2 space-y-2">
        <div className="empire-board-frame grid grid-cols-5 gap-1">
          {GRID_CELLS.map(({ row, col }) => {
            const tileIdx = gridToEmpireTile(row, col);

            if (tileIdx === null) {
              // Live Board Table rendered once at center 3x3
              if (row === 1 && col === 1) {
                const showInlineDecision =
                  isActive &&
                  isMyTurn &&
                  state.phase === 'awaiting_decision' &&
                  state.pending_tile !== null;

                return (
                  <div
                    key="center"
                    className="empire-center-table col-span-3 row-span-3 p-2 flex flex-col items-center justify-center text-center gap-1.5 min-w-0 min-h-0"
                  >
                    <p className="text-[11px] text-accent font-semibold flex items-center justify-center gap-1.5 break-words">
                      {isMyTurn && isActive && (
                        <span className="games-turn-dot shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {isCompleted
                          ? t('games.statusCompleted')
                          : isCancelled
                            ? t('games.statusCancelled')
                            : isMyTurn
                              ? t('games.yourTurn')
                              : t('games.partnerTurn', { partner: partnerName })}
                      </span>
                    </p>

                    {showInlineDecision && state.pending_tile !== null ? (
                      <div className="w-full space-y-1.5">
                        <div className="flex items-center justify-center gap-1 text-fg">
                          {renderTileIcon(state.pending_tile, 'w-4 h-4 text-accent shrink-0')}
                          <span className="text-xs font-semibold break-words">
                            {tileName(state.pending_tile)}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1">
                          {state.pending_action === 'buy' && pendingTileSpec?.price !== undefined && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(() => buyEmpireProperty(current.id), 'coin')
                              }
                              className="w-full min-h-[44px] px-2 py-1 btn-primary rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-40 break-words"
                            >
                              {pickEmpireText(EMPIRE_COPY.buyButton, language, {
                                amount: pendingTileSpec.price,
                              })}
                            </button>
                          )}
                          {state.pending_action === 'upgrade' &&
                            pendingProp &&
                            pendingUpgradeCost !== null && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(() => upgradeEmpireProperty(current.id), 'coin')
                                }
                                className="w-full min-h-[44px] px-2 py-1 btn-primary rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-40 break-words"
                              >
                                {pickEmpireText(EMPIRE_COPY.upgradeButton, language, {
                                  level: pendingProp.level + 1,
                                  amount: pendingUpgradeCost,
                                })}
                              </button>
                            )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(() => skipEmpireAction(current.id), 'step')
                            }
                            className="w-full min-h-[44px] px-2 py-1 rounded-xl bg-raised border border-line text-[11px] text-fg cursor-pointer hover:border-accent disabled:opacity-40"
                          >
                            {pickEmpireText(EMPIRE_COPY.skipButton, language)}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <Dice3D
                          value={state.last_roll?.die ?? null}
                          rolling={rollingDie}
                          rollKey={state.turns_taken}
                          size="lg"
                          interactive={isActive && isMyTurn && state.phase === 'awaiting_roll'}
                          disabled={busy}
                          onClick={() =>
                            void runAction(() => rollEmpireTurn(current.id), 'dice')
                          }
                          ariaLabel={pickEmpireText(EMPIRE_COPY.rollButton, language)}
                        />

                        {isActive && state.phase === 'awaiting_roll' && isMyTurn && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(() => rollEmpireTurn(current.id), 'dice')
                            }
                            className="min-h-[44px] px-3.5 py-1.5 btn-primary rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
                          >
                            {busy
                              ? pickEmpireText(EMPIRE_COPY.rolling, language)
                              : pickEmpireText(EMPIRE_COPY.rollButton, language)}
                          </button>
                        )}

                        {state.last_roll && (
                          <p className="text-[10px] text-muted leading-tight break-words px-1">
                            {pickEmpireText(EMPIRE_COPY.lastRollLine, language, {
                              actor: labelFor(state.last_roll.actor_id),
                              die: state.last_roll.die,
                              tile: tileName(state.last_roll.to_tile),
                            })}
                          </p>
                        )}

                        {state.last_roll?.passed_start && (
                          <p className="text-[10px] text-accent font-medium break-words">
                            {pickEmpireText(EMPIRE_COPY.passedStartNote, language)}
                          </p>
                        )}

                        {isActive &&
                          state.phase === 'awaiting_decision' &&
                          !isMyTurn &&
                          state.pending_tile !== null && (
                            <p className="text-[10px] text-muted break-words px-1">
                              {pickEmpireText(EMPIRE_COPY.waitingPartnerDecision, language, {
                                partner: partnerName,
                                tile: tileName(state.pending_tile),
                              })}
                            </p>
                          )}

                        {state.last_card && lastCardCopy && (
                          <button
                            type="button"
                            onClick={openLastCard}
                            className="text-[10px] text-accent underline underline-offset-2 cursor-pointer break-words"
                          >
                            {pickEmpireText(EMPIRE_COPY.cardTapHint, language)}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );
              }
              return null;
            }

            const copy = EMPIRE_TILE_COPY[tileIdx];
            const prop = state.properties[String(tileIdx)];
            const hasMe = myPos === tileIdx;
            const hasPartner = partnerPos === tileIdx;
            const isSelected = inspectedIndex === tileIdx;
            const isPending = state.pending_tile === tileIdx;
            const ownedByMe = prop?.owner === me.id;
            const ownedByPartner = prop?.owner === partner.id;

            const ownerCls = isPending
              ? 'empire-tile-pending'
              : ownedByMe
                ? 'empire-tile-owner-me'
                : ownedByPartner
                  ? 'empire-tile-owner-partner'
                  : '';

            return (
              <button
                key={tileIdx}
                type="button"
                onClick={() => setSelectedTile(tileIdx)}
                aria-label={pickEmpireText(EMPIRE_COPY.tileAria, language, {
                  name: pickEmpireText(copy.name, language),
                })}
                className={`empire-tile min-h-[60px] flex flex-col justify-between items-center text-center cursor-pointer ${ownerCls} ${
                  isSelected ? 'empire-tile-selected' : ''
                }`}
              >
                <div className={`empire-deed-bar ${districtBandClass(tileIdx)}`}>
                  {prop ? renderUpgradePips(prop.level) : null}
                </div>

                <div className="flex flex-col items-center justify-center gap-0.5 px-0.5 py-0.5">
                  {renderTileIcon(tileIdx, 'w-3.5 h-3.5 text-fg opacity-90')}
                  <span className="text-[9px] font-medium leading-tight text-fg break-words line-clamp-1">
                    {pickEmpireText(copy.short, language)}
                  </span>
                </div>

                <div className="flex items-center justify-center gap-0.5 pb-1 min-h-[16px]">
                  {hasMe && <span className="empire-token-me" aria-hidden="true" />}
                  {hasPartner && <span className="empire-token-partner" aria-hidden="true" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-muted px-1">
          <span className="empire-token-me shrink-0" aria-hidden="true" />
          <span className="empire-token-partner shrink-0" aria-hidden="true" />
          <span className="break-words text-center">
            {pickEmpireText(EMPIRE_COPY.legendLine, language, {
              me: myName,
              partner: partnerName,
            })}
          </span>
        </div>
      </div>

      {/* Selected Tile Deed Card (compact, no raw 1/16 code) */}
      <div className="games-table rounded-2xl p-3 flex items-stretch gap-3">
        <div className={`empire-deed-stripe ${districtBandClass(inspectedIndex)}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] text-muted break-words">
                {pickEmpireText(districtLabelEntry(inspectedIndex), language)}
              </p>
              <p className="text-sm font-semibold text-fg flex items-center gap-1.5 break-words">
                {renderTileIcon(inspectedIndex, 'w-4 h-4 text-accent shrink-0')}
                <span>{pickEmpireText(inspectedCopy.name, language)}</span>
              </p>
            </div>
            {inspectedSpec.kind === 'property' && inspectedSpec.price !== undefined && (
              <span className="text-xs font-medium text-accent shrink-0">
                {pickEmpireText(EMPIRE_COPY.tileBuyLine, language, { price: inspectedSpec.price })}
              </span>
            )}
          </div>

          {inspectedSpec.kind === 'property' && inspectedSpec.rents && (
            <>
              <p className="text-[11px] text-muted break-words">
                {pickEmpireText(EMPIRE_COPY.tileRentLine, language, {
                  r1: getEmpireRent(inspectedIndex, 1),
                  r2: getEmpireRent(inspectedIndex, 2),
                  r3: getEmpireRent(inspectedIndex, 3),
                })}
              </p>
              <div className="flex items-center justify-between gap-2 text-xs">
                <p className="text-fg break-words">
                  {inspectedProp
                    ? pickEmpireText(EMPIRE_COPY.tileOwnedBy, language, {
                        owner: labelFor(inspectedProp.owner),
                        level: inspectedProp.level,
                      })
                    : pickEmpireText(EMPIRE_COPY.tileUnowned, language)}
                </p>
                {inspectedProp ? renderUpgradePips(inspectedProp.level) : null}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Deeds Drawer */}
      <div className="games-table rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setDeedsOpen((prev) => !prev)}
          aria-expanded={deedsOpen}
          className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-fg cursor-pointer hover:bg-raised"
        >
          <span className="font-medium flex items-center gap-1.5 break-words">
            <ScrollText className="w-4 h-4 text-accent shrink-0" />
            <span>
              {pickEmpireText(EMPIRE_COPY.deedsDrawerTitle, language)} ({ownedDeeds.mine.length + ownedDeeds.theirs.length})
            </span>
          </span>
          {deedsOpen ? (
            <ChevronUp className="w-4 h-4 text-muted shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted shrink-0" />
          )}
        </button>

        {deedsOpen && (
          <div className="px-3.5 pb-3 pt-1 border-t border-line space-y-2">
            {ownedDeeds.mine.length === 0 && ownedDeeds.theirs.length === 0 ? (
              <p className="text-xs text-muted break-words">
                {pickEmpireText(EMPIRE_COPY.deedsEmpty, language)}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5">
                {[...ownedDeeds.mine.map((d) => ({ ...d, isMine: true })), ...ownedDeeds.theirs.map((d) => ({ ...d, isMine: false }))].map(
                  (deed) => (
                    <button
                      key={deed.tileIdx}
                      type="button"
                      onClick={() => setSelectedTile(deed.tileIdx)}
                      className="min-h-[44px] rounded-xl bg-raised border border-line px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:border-accent"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-1.5 h-6 rounded-full shrink-0 ${districtBandClass(deed.tileIdx)}`}
                          aria-hidden="true"
                        />
                        {renderTileIcon(deed.tileIdx, 'w-3.5 h-3.5 text-fg shrink-0')}
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-fg break-words">
                            {tileName(deed.tileIdx)}
                          </p>
                          <p className="text-[10px] text-muted flex items-center gap-1.5 break-words">
                            <span
                              className={deed.isMine ? 'empire-token-me' : 'empire-token-partner'}
                              aria-hidden="true"
                            />
                            <span>{deed.isMine ? myName : partnerName}</span>
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-0.5">
                        <p className="text-[11px] font-semibold text-accent">
                          {pickEmpireText(EMPIRE_COPY.currentRentLabel, language)}: {deed.rent}
                        </p>
                        <div className="flex justify-end">{renderUpgradePips(deed.level)}</div>
                      </div>
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Turn Log */}
      <div className="games-table rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setLogOpen((prev) => !prev)}
          aria-expanded={logOpen}
          className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-fg cursor-pointer hover:bg-raised"
        >
          <span className="font-medium break-words">
            {pickEmpireText(EMPIRE_COPY.logTitle, language)} ({state.log.length})
          </span>
          {logOpen ? (
            <ChevronUp className="w-4 h-4 text-muted shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted shrink-0" />
          )}
        </button>

        {logOpen && (
          <div className="px-3.5 pb-3 pt-1 border-t border-line">
            {recentLog.length === 0 ? (
              <p className="text-xs text-muted break-words">
                {pickEmpireText(EMPIRE_COPY.logEmpty, language)}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {recentLog.map((entry, idx) => (
                  <li
                    key={`${idx}-${entry.event}-${entry.tile ?? 'x'}`}
                    className="text-xs text-fg bg-raised border border-line rounded-lg px-2.5 py-1.5 break-words"
                  >
                    {renderLogEntry(entry, idx)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Cancel match */}
      {isActive && (
        <div className="pt-1">
          {!confirmCancel ? (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="w-full min-h-[44px] rounded-xl bg-surface border border-line text-xs text-muted hover:text-fg hover:border-accent cursor-pointer"
            >
              {t('games.cancelMatch')}
            </button>
          ) : (
            <div className="games-table rounded-2xl p-3.5 space-y-2.5">
              <p className="text-xs text-fg break-words">
                {pickEmpireText(EMPIRE_COPY.cancelConfirm, language)}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCancel()}
                  className="flex-1 min-h-[44px] rounded-xl bg-raised border border-accent text-xs text-fg font-medium cursor-pointer disabled:opacity-40"
                >
                  {t('games.cancelConfirmAction')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-surface border border-line text-xs text-muted cursor-pointer"
                >
                  {t('common.back')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Centered 3D FlipCard for Match / Surprise Card Draws */}
      {cardModalOpen && state.last_card && lastCardCopy && (
        <div
          className="games-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={pickEmpireText(lastCardCopy.title, language)}
        >
          <div className="w-full max-w-[320px]">
            <FlipCard
              flipped={cardFlipped}
              back={
                <div className="p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[220px]">
                  {state.last_card.deck === 'match' ? (
                    <Shuffle className="w-8 h-8 text-accent" aria-hidden="true" />
                  ) : (
                    <Star className="w-8 h-8 text-accent" aria-hidden="true" />
                  )}
                  <p className="font-display text-lg font-semibold text-fg break-words">
                    {pickEmpireText(EMPIRE_COPY.cardBackLabel, language)}
                  </p>
                </div>
              }
              front={
                <div className="bg-surface border border-accent rounded-2xl p-5 space-y-3 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-xs text-accent">
                    {state.last_card.deck === 'match' ? (
                      <Shuffle className="w-4 h-4 shrink-0" />
                    ) : (
                      <Star className="w-4 h-4 shrink-0" />
                    )}
                    <span className="font-medium break-words">
                      {pickEmpireText(
                        state.last_card.deck === 'match'
                          ? EMPIRE_COPY.matchDeckLabel
                          : EMPIRE_COPY.surpriseDeckLabel,
                        language
                      )}
                      {' · '}
                      {labelFor(state.last_card.actor_id)}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-fg break-words">
                    {pickEmpireText(lastCardCopy.title, language)}
                  </h3>
                  <p className="text-xs text-muted break-words">
                    {pickEmpireText(lastCardCopy.body, language)}
                  </p>
                  {(() => {
                    const bonusPrompt = pickEmpireBonusPrompt(
                      state.last_card.deck,
                      `${current.id}:${state.turns_taken}:${state.last_card.card_id}`,
                      promptOffset
                    );
                    return (
                      <div className="rounded-xl bg-raised border border-line p-3 text-left space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-accent break-words">
                            {pickEmpireText(EMPIRE_COPY.bonusPromptLabel, language)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPromptOffset((n) => n + 1);
                              playGameSound('step');
                            }}
                            className="min-h-[32px] px-2 py-1 rounded-lg bg-surface border border-line text-[11px] text-fg hover:border-accent flex items-center gap-1 cursor-pointer tactile-press shrink-0"
                          >
                            <Shuffle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{pickEmpireText(EMPIRE_COPY.shufflePrompt, language)}</span>
                          </button>
                        </div>
                        <p className="text-xs text-fg leading-relaxed break-words">
                          {pickEmpireText(bonusPrompt.text, language)}
                        </p>
                      </div>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setCardModalOpen(false)}
                    className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
                  >
                    {pickEmpireText(EMPIRE_COPY.closeCard, language)}
                  </button>
                </div>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
