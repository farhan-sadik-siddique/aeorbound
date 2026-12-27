import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Coins,
  Dices,
  Flag,
  Gift,
  RefreshCw,
  Shuffle,
  Star,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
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
  EMPIRE_BOARD_SIZE,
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
  pickEmpireText,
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rewardClaimedMsg, setRewardClaimedMsg] = useState(false);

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

  const isPlayerA = me.id === current.player_a;
  const isActive = current.status === 'active';
  const isCompleted = current.status === 'completed';
  const isCancelled = current.status === 'cancelled';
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
    action: () => Promise<{ data: { session: GameSessionRow } | null; error: string | null }>
  ) => {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await action();
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      void refreshSession();
      return;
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
      setCurrent(data.session);
      setRewardClaimedMsg(true);
      onSessionUpdated(data.session);
    }
  };

  const inspectedIndex = selectedTile ?? state.pending_tile ?? myPos;
  const inspectedSpec = getEmpireTileSpec(inspectedIndex);
  const inspectedCopy = EMPIRE_TILE_COPY[inspectedIndex];
  const inspectedProp = state.properties[String(inspectedIndex)] ?? null;

  const lastCardCopy = state.last_card ? EMPIRE_CARD_COPY[state.last_card.card_id] : null;
  const recentLog = [...state.log].reverse().slice(0, 8);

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
    <div className="space-y-4 pb-8">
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

        <button
          type="button"
          onClick={() => void refreshSession()}
          aria-label={t('games.refreshAria')}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-1">
        <h2 className="font-display text-2xl font-semibold text-fg break-words">
          {t('games.empireTitle')}
        </h2>
        <p className="text-xs text-muted break-words">
          {t('games.opponentLine', { partner: partnerName })}
        </p>
        <p className="text-xs text-accent break-words">
          {pickEmpireText(EMPIRE_COPY.goalLine, language, {
            goal: config.target_net_worth,
            turn: state.turns_taken,
            cap: config.turn_cap,
          })}
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Staked reward */}
      {current.reward_title && (
        <div className="surface-card rounded-2xl p-3 flex items-start gap-2.5">
          <Gift className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-accent break-words">{t('games.stakedRewardLabel')}</p>
            <p className="text-sm font-medium text-fg break-words">{current.reward_title}</p>
            {current.reward_description && (
              <p className="text-xs text-muted break-words">{current.reward_description}</p>
            )}
          </div>
        </div>
      )}

      {/* Completed / cancelled banners */}
      {isCompleted && (
        <div className="surface-card rounded-2xl p-4 space-y-3 border border-accent">
          <div className="flex items-start gap-2">
            <Flag className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold text-fg break-words">
                {current.winner_id === me.id
                  ? t('games.youWon')
                  : t('games.partnerWon', { partner: partnerName })}
              </p>
              {winReasonText && <p className="text-xs text-muted break-words">{winReasonText}</p>}
            </div>
          </div>

          {current.reward_title && !current.reward_coupon_id && current.winner_id === me.id && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleClaimReward()}
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              {t('games.claimReward')}
            </button>
          )}
          {current.reward_title && !current.reward_coupon_id && current.winner_id !== me.id && (
            <p className="text-xs text-muted break-words">
              {t('games.rewardPendingWinner', { partner: partnerName })}
            </p>
          )}
          {(current.reward_coupon_id || rewardClaimedMsg) && (
            <p className="text-xs text-accent break-words">{t('games.rewardClaimed')}</p>
          )}
        </div>
      )}

      {isCancelled && (
        <div className="surface-card rounded-2xl p-4 flex items-center gap-2 text-xs text-muted">
          <XCircle className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('games.matchCancelled')}</span>
        </div>
      )}

      {/* Player standings */}
      <div className="grid grid-cols-2 gap-2.5">
        <div
          className={`surface-card rounded-2xl p-3 space-y-1 ${
            isMyTurn ? 'border border-accent' : ''
          }`}
        >
          <p className="text-xs text-accent font-medium break-words">
            {myName} ({isPlayerA ? 'A' : 'B'})
          </p>
          <p className="text-sm font-semibold text-fg flex items-center gap-1 break-words">
            <Coins className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>{myCash}</span>
          </p>
          <p className="text-xs text-muted break-words">
            {pickEmpireText(EMPIRE_COPY.netWorthLabel, language)}: {myNetWorth}
          </p>
          <p className="text-xs text-muted break-words">
            {pickEmpireText(EMPIRE_COPY.propsLabel, language)}: {myPropsCount}
          </p>
        </div>

        <div
          className={`surface-card rounded-2xl p-3 space-y-1 ${
            isActive && !isMyTurn ? 'border border-accent' : ''
          }`}
        >
          <p className="text-xs text-fg font-medium break-words">
            {partnerName} ({isPlayerA ? 'B' : 'A'})
          </p>
          <p className="text-sm font-semibold text-fg flex items-center gap-1 break-words">
            <Coins className="w-3.5 h-3.5 text-muted shrink-0" />
            <span>{partnerCash}</span>
          </p>
          <p className="text-xs text-muted break-words">
            {pickEmpireText(EMPIRE_COPY.netWorthLabel, language)}: {partnerNetWorth}
          </p>
          <p className="text-xs text-muted break-words">
            {pickEmpireText(EMPIRE_COPY.propsLabel, language)}: {partnerPropsCount}
          </p>
        </div>
      </div>

      {/* 5x5 Perimeter Board (16 tiles) */}
      <div className="surface-card rounded-2xl p-2.5 space-y-2">
        <div className="grid grid-cols-5 gap-1">
          {GRID_CELLS.map(({ row, col }) => {
            const tileIdx = gridToEmpireTile(row, col);

            if (tileIdx === null) {
              // Center 3x3 panel rendered once at (1, 1)
              if (row === 1 && col === 1) {
                return (
                  <div
                    key="center"
                    className="col-span-3 row-span-3 rounded-xl bg-page border border-line p-2 flex flex-col items-center justify-center text-center gap-1.5 min-w-0"
                  >
                    <p className="text-xs text-accent font-medium break-words">
                      {isCompleted
                        ? t('games.statusCompleted')
                        : isCancelled
                          ? t('games.statusCancelled')
                          : isMyTurn
                            ? t('games.yourTurn')
                            : t('games.partnerTurn', { partner: partnerName })}
                    </p>
                    {state.last_roll && (
                      <div className="space-y-0.5">
                        <p className="text-lg font-display font-semibold text-fg leading-none">
                          {state.last_roll.die}
                        </p>
                        <p className="text-[11px] text-muted break-words">
                          {pickEmpireText(EMPIRE_COPY.lastRollLine, language, {
                            actor: labelFor(state.last_roll.actor_id),
                            die: state.last_roll.die,
                            tile: tileName(state.last_roll.to_tile),
                          })}
                        </p>
                        {state.last_roll.passed_start && (
                          <p className="text-[11px] text-accent break-words">
                            {pickEmpireText(EMPIRE_COPY.passedStartNote, language)}
                          </p>
                        )}
                      </div>
                    )}
                    {isActive && state.phase === 'awaiting_roll' && isMyTurn && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction(() => rollEmpireTurn(current.id))}
                        className="min-h-[44px] px-3 py-1.5 btn-primary rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <Dices className="w-4 h-4 shrink-0" />
                        <span>
                          {busy
                            ? pickEmpireText(EMPIRE_COPY.rolling, language)
                            : pickEmpireText(EMPIRE_COPY.rollButton, language)}
                        </span>
                      </button>
                    )}
                    {isActive &&
                      state.phase === 'awaiting_decision' &&
                      !isMyTurn &&
                      state.pending_tile !== null && (
                        <p className="text-[11px] text-muted break-words">
                          {pickEmpireText(EMPIRE_COPY.waitingPartnerDecision, language, {
                            partner: partnerName,
                            tile: tileName(state.pending_tile),
                          })}
                        </p>
                      )}
                  </div>
                );
              }
              return null;
            }

            const spec = getEmpireTileSpec(tileIdx);
            const copy = EMPIRE_TILE_COPY[tileIdx];
            const prop = state.properties[String(tileIdx)];
            const hasMe = myPos === tileIdx;
            const hasPartner = partnerPos === tileIdx;
            const isSelected = inspectedIndex === tileIdx;
            const isPending = state.pending_tile === tileIdx;
            const ownedByMe = prop?.owner === me.id;
            const ownedByPartner = prop?.owner === partner.id;

            let badge = '';
            if (spec.kind === 'match') badge = 'M';
            else if (spec.kind === 'surprise') badge = 'S';
            else if (spec.kind === 'rest') badge = 'R';
            else if (spec.kind === 'start') badge = '+';
            else if (prop) badge = `L${prop.level}`;

            return (
              <button
                key={tileIdx}
                type="button"
                onClick={() => setSelectedTile(tileIdx)}
                aria-label={pickEmpireText(EMPIRE_COPY.tileAria, language, {
                  num: tileIdx + 1,
                  name: pickEmpireText(copy.name, language),
                })}
                className={`min-h-[54px] rounded-lg border p-1 flex flex-col justify-between items-center text-center cursor-pointer transition-colors ${
                  isPending || isSelected
                    ? 'border-accent bg-raised'
                    : ownedByMe
                      ? 'border-accent bg-surface'
                      : ownedByPartner
                        ? 'border-line bg-accent-alt/25'
                        : 'border-line bg-page hover:border-accent'
                }`}
              >
                <div className="w-full flex items-center justify-between gap-0.5 text-[10px] leading-none">
                  <span className="text-muted">{tileIdx}</span>
                  {badge && (
                    <span
                      className={`font-semibold ${
                        ownedByMe || spec.kind === 'start' || spec.kind === 'match'
                          ? 'text-accent'
                          : 'text-fg'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </div>

                <span className="text-[10px] leading-tight text-fg break-words line-clamp-1">
                  {pickEmpireText(copy.short, language)}
                </span>

                <div className="flex items-center gap-0.5 min-h-[14px]">
                  {hasMe && (
                    <span className="w-3.5 h-3.5 rounded-full bg-accent text-on-accent text-[9px] font-bold flex items-center justify-center">
                      {isPlayerA ? 'A' : 'B'}
                    </span>
                  )}
                  {hasPartner && (
                    <span className="w-3.5 h-3.5 rounded-full bg-raised border border-fg text-fg text-[9px] font-bold flex items-center justify-center">
                      {isPlayerA ? 'B' : 'A'}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-muted text-center break-words">
          {pickEmpireText(EMPIRE_COPY.legendLine, language, {
            me: isPlayerA ? myName : partnerName,
            partner: isPlayerA ? partnerName : myName,
          })}
        </p>
      </div>

      {/* Pending decision action card */}
      {isActive && isMyTurn && state.phase === 'awaiting_decision' && state.pending_tile !== null && (
        <div className="surface-card rounded-2xl p-4 space-y-3 border border-accent">
          <p className="text-sm font-medium text-fg break-words">
            {state.pending_action === 'buy'
              ? pickEmpireText(EMPIRE_COPY.decisionBuyHint, language, {
                  tile: tileName(state.pending_tile),
                })
              : pickEmpireText(EMPIRE_COPY.decisionUpgradeHint, language, {
                  tile: tileName(state.pending_tile),
                })}
          </p>

          <div className="flex flex-wrap gap-2">
            {state.pending_action === 'buy' && pendingTileSpec?.price !== undefined && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction(() => buyEmpireProperty(current.id))}
                className="flex-1 min-h-[44px] px-3 py-2 btn-primary rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {pickEmpireText(EMPIRE_COPY.buyButton, language, {
                  amount: pendingTileSpec.price,
                })}
              </button>
            )}
            {state.pending_action === 'upgrade' && pendingProp && pendingUpgradeCost !== null && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction(() => upgradeEmpireProperty(current.id))}
                className="flex-1 min-h-[44px] px-3 py-2 btn-primary rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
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
              onClick={() => void runAction(() => skipEmpireAction(current.id))}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-raised border border-line text-xs text-fg cursor-pointer hover:border-accent disabled:opacity-40"
            >
              {pickEmpireText(EMPIRE_COPY.skipButton, language)}
            </button>
          </div>
        </div>
      )}

      {/* Last card revealed */}
      {state.last_card && lastCardCopy && (
        <div className="surface-card rounded-2xl p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-accent">
            {state.last_card.deck === 'match' ? (
              <Shuffle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Star className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="break-words">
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
          <p className="text-sm font-medium text-fg break-words">
            {pickEmpireText(lastCardCopy.title, language)}
          </p>
          <p className="text-xs text-muted break-words">
            {pickEmpireText(lastCardCopy.body, language)}
          </p>
        </div>
      )}

      {/* Inspected tile details */}
      <div className="surface-card rounded-2xl p-3.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-fg flex items-center gap-1.5 break-words">
            <Building2 className="w-4 h-4 text-accent shrink-0" />
            <span>
              {inspectedIndex + 1}/{EMPIRE_BOARD_SIZE} {pickEmpireText(inspectedCopy.name, language)}
            </span>
          </p>
          {inspectedSpec.kind === 'property' && inspectedSpec.price !== undefined && (
            <span className="text-xs text-accent shrink-0">
              {pickEmpireText(EMPIRE_COPY.tileBuyLine, language, { price: inspectedSpec.price })}
            </span>
          )}
        </div>

        {inspectedSpec.kind === 'property' && inspectedSpec.rents && (
          <>
            <p className="text-xs text-muted break-words">
              {pickEmpireText(EMPIRE_COPY.tileRentLine, language, {
                r1: getEmpireRent(inspectedIndex, 1),
                r2: getEmpireRent(inspectedIndex, 2),
                r3: getEmpireRent(inspectedIndex, 3),
              })}
            </p>
            <p className="text-xs text-fg break-words">
              {inspectedProp
                ? pickEmpireText(EMPIRE_COPY.tileOwnedBy, language, {
                    owner: labelFor(inspectedProp.owner),
                    level: inspectedProp.level,
                  })
                : pickEmpireText(EMPIRE_COPY.tileUnowned, language)}
            </p>
          </>
        )}
      </div>

      {/* Turn log */}
      <div className="surface-card rounded-2xl p-3.5 space-y-2">
        <p className="text-xs text-accent break-words">{pickEmpireText(EMPIRE_COPY.logTitle, language)}</p>
        {recentLog.length === 0 ? (
          <p className="text-xs text-muted break-words">{pickEmpireText(EMPIRE_COPY.logEmpty, language)}</p>
        ) : (
          <ul className="space-y-1">
            {recentLog.map((entry, idx) => (
              <li key={`${idx}-${entry.event}-${entry.tile ?? 'x'}`} className="text-xs text-fg break-words">
                {renderLogEntry(entry, idx)}
              </li>
            ))}
          </ul>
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
            <div className="surface-card rounded-2xl p-3.5 space-y-2.5">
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
    </div>
  );
}
