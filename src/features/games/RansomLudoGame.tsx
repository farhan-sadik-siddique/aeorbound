import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Dices,
  Flag,
  Gift,
  Lock,
  RefreshCw,
  Shield,
  Star,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import type { GameSessionRow } from './gameTypes';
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
  LUDO_RANSOM_PRESET_KEYS,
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

export function RansomLudoGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: RansomLudoGameProps) {
  const { t } = useI18n();
  const [current, setCurrent] = useState<GameSessionRow>(session);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ransomInput, setRansomInput] = useState('');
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
  const myTokens = state.tokens[me.id] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const partnerTokens = state.tokens[partner.id] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const aTokens = state.tokens[current.player_a] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const bTokens = state.tokens[current.player_b] ?? [LUDO_YARD_POS, LUDO_YARD_POS, LUDO_YARD_POS];
  const startA = config.start_squares[current.player_a] ?? LUDO_START_A;
  const startB = config.start_squares[current.player_b] ?? LUDO_START_B;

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
    setErrorMsg(null);
    const { data, error } = await rollLudoDie(current.id);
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
    return t('games.ludoTokenOnSquare', { step: String(pos) });
  }

  function renderTokenChip(tok: PlacedToken, compact: boolean) {
    const label = `${tok.tokenIndex + 1}`;
    const isA = tok.side === 'a';
    const baseColor = isA
      ? 'bg-accent text-on-accent border border-page'
      : 'bg-accent-alt text-fg border border-fg/40';
    const sizeCls = compact ? 'w-5 h-5 text-[10px]' : 'w-6 h-6 text-xs';
    const ringCls = tok.isLegal
      ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface cursor-pointer'
      : 'cursor-default';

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
          className={`${sizeCls} ${baseColor} ${ringCls} rounded-full font-semibold flex items-center justify-center shrink-0 transition-transform active:scale-95`}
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
        className={`${sizeCls} ${baseColor} rounded-full font-semibold flex items-center justify-center shrink-0`}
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
          <span className="break-words">{t('games.backToHub')}</span>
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

      {/* Match Title & Score */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-fg break-words">
            {t('games.ransomLudoTitle')}
          </h2>
          <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-muted shrink-0">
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
      </div>

      {/* Staked reward */}
      {current.reward_title && (
        <div className="rounded-xl bg-raised border border-line p-3 flex items-start gap-2">
          <Gift className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-accent break-words">{t('games.stakedRewardLabel')}</p>
            <p className="text-sm text-fg break-words">{current.reward_title}</p>
            {current.reward_description && (
              <p className="text-xs text-muted break-words">{current.reward_description}</p>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Completed Banner */}
      {current.status === 'completed' && (
        <div className="surface-card rounded-2xl p-4 space-y-3 border border-accent">
          <p className="font-display text-xl text-fg break-words">
            {current.winner_id === me.id
              ? t('games.youWon')
              : t('games.partnerWon', { partner: partner.display_name })}
          </p>

          {current.reward_title && (
            current.reward_coupon_id || rewardClaimedMsg ? (
              <p className="text-xs text-accent break-words">{t('games.rewardClaimed')}</p>
            ) : current.winner_id === me.id ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleClaimReward()}
                className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Gift className="w-4 h-4" />
                <span>{t('games.claimReward')}</span>
              </button>
            ) : (
              <p className="text-xs text-muted break-words">
                {t('games.rewardPendingWinner', { partner: partner.display_name })}
              </p>
            )
          )}
        </div>
      )}

      {/* Cancelled Banner */}
      {current.status === 'cancelled' && (
        <div className="surface-card rounded-2xl p-4 flex items-center gap-2 text-xs text-muted">
          <XCircle className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('games.matchCancelled')}</span>
        </div>
      )}

      {/* Turn Controls & Die Panel */}
      {current.status === 'active' && (
        <div className="surface-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium text-fg break-words">
                {isMyTurn
                  ? t('games.yourTurn')
                  : t('games.partnerTurn', { partner: partner.display_name })}
              </p>
              <p className="text-xs text-muted break-words">{t('games.ludoBonusTurnNote')}</p>
            </div>
            <div className="min-w-[56px] min-h-[44px] px-3 rounded-xl bg-raised border border-line flex items-center justify-center gap-1.5 shrink-0">
              <Dices className="w-4 h-4 text-accent" />
              <span className="text-base font-semibold text-fg">
                {state.pending_die ?? lastRoll?.die ?? '-'}
              </span>
            </div>
          </div>

          {lastRoll && (
            <div className="text-xs text-muted space-y-0.5 break-words">
              <p>
                {t('games.ludoLastRoll', {
                  actor: lastRollActor,
                  die: String(lastRoll.die),
                })}
              </p>
              {lastRoll.forfeited && (
                <p className="text-accent">{t('games.ludoThreeSixes')}</p>
              )}
              {!lastRoll.forfeited && lastRoll.auto_passed && (
                <p className="text-accent">{t('games.ludoNoLegalMove')}</p>
              )}
            </div>
          )}

          {isMyTurn && state.phase === 'awaiting_roll' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRoll()}
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <Dices className="w-4 h-4" />
              <span>{busy ? t('games.ludoRolling') : t('games.ludoRollDie')}</span>
            </button>
          )}

          {isMyTurn && state.phase === 'awaiting_move' && state.pending_die !== null && (
            <p className="text-xs text-accent break-words">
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

      {/* Ransom Prompt Entry (Capturer after capture) */}
      {current.status === 'active' && isMyTurn && state.phase === 'awaiting_ransom_prompt' && (
        <form onSubmit={handleSetRansom} className="surface-card rounded-2xl p-4 space-y-3 border border-accent">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-semibold text-fg flex items-center gap-1.5 break-words">
              <Lock className="w-4 h-4 text-accent shrink-0" />
              <span>{t('games.ludoRansomCaptureTitle')}</span>
            </h3>
            <p className="text-xs text-muted break-words">{t('games.ludoRansomCaptureHint')}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {LUDO_RANSOM_PRESET_KEYS.map((key) => {
              const presetText = t(key);
              const selected = ransomInput === presetText;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRansomInput(presetText)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs border cursor-pointer text-left break-words ${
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
      )}

      {/* My Held Tokens Banner (accept ransom OR roll 6) */}
      {current.status === 'active' && myHeldEntries.length > 0 && (
        <div className="surface-card rounded-2xl p-4 space-y-2.5 border border-accent-alt">
          {myHeldEntries.map(({ idx, info }) => (
            <div key={idx} className="space-y-2">
              <p className="text-xs text-fg break-words">
                {t('games.ludoHeldTokenNotice', {
                  num: String(idx + 1),
                  prompt: info.prompt ?? '',
                })}
              </p>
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

      {/* 8x8 Responsive 360px Ludo Board */}
      <div className="surface-card rounded-2xl p-2 space-y-2">
        <div
          className="grid grid-cols-8 grid-rows-8 gap-0.5 aspect-square w-full max-w-[360px] mx-auto bg-page rounded-xl p-1 border border-line"
          role="grid"
          aria-label={t('games.ransomLudoTitle')}
        >
          {/* Outer 28-square ring */}
          {borderCells.map(({ row, col, trackIdx }) => {
            const safe = isSafeTrackSquare(trackIdx);
            const isStartA = trackIdx === startA;
            const isStartB = trackIdx === startB;
            const cellTokens = tokensByTrack.get(trackIdx) ?? [];
            const borderCls = isStartA
              ? 'border-accent bg-accent/15'
              : isStartB
                ? 'border-accent-alt bg-accent-alt/20'
                : safe
                  ? 'border-accent/50 bg-raised'
                  : 'border-line bg-surface';

            return (
              <div
                key={`t-${trackIdx}`}
                style={{ gridRow: row + 1, gridColumn: col + 1 }}
                className={`relative rounded border ${borderCls} flex flex-wrap items-center justify-center gap-0.5 p-0.5 min-w-0 min-h-0 overflow-hidden`}
              >
                {safe && cellTokens.length === 0 && (
                  <Star className="w-3 h-3 text-accent/70" aria-hidden="true" />
                )}
                {!safe && cellTokens.length === 0 && (
                  <span className="text-[9px] text-muted/50 leading-none">{trackIdx}</span>
                )}
                {cellTokens.map((tok) => renderTokenChip(tok, cellTokens.length > 1))}
              </div>
            );
          })}

          {/* Home stretches (4 squares each) */}
          {homeCells.map(({ row, col, side, relPos }) => {
            const key = `${side}:${relPos}`;
            const cellTokens = tokensByHome.get(key) ?? [];
            const isFinal = relPos === 31;
            const cls =
              side === 'a'
                ? 'border-accent/50 bg-accent/15'
                : 'border-accent-alt/60 bg-accent-alt/20';

            return (
              <div
                key={key}
                style={{ gridRow: row + 1, gridColumn: col + 1 }}
                className={`relative rounded border ${cls} flex flex-wrap items-center justify-center gap-0.5 p-0.5 min-w-0 min-h-0`}
              >
                {cellTokens.length === 0 && isFinal && (
                  <Flag className="w-3 h-3 text-fg/60" aria-hidden="true" />
                )}
                {cellTokens.map((tok) => renderTokenChip(tok, cellTokens.length > 1))}
              </div>
            );
          })}

          {/* A Ransom Hold (rows 2..3, cols 2..3 -> 1-indexed) */}
          <div
            style={{ gridRow: '2 / span 2', gridColumn: '2 / span 2' }}
            className="rounded-lg bg-raised/70 border border-dashed border-accent/40 p-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] text-muted text-center leading-tight break-words">
              {t('games.ludoHoldLabel')}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {aHold.map((tok) => renderTokenChip(tok, true))}
            </div>
          </div>

          {/* A Yard (rows 2..3, cols 6..7 -> 1-indexed) */}
          <div
            style={{ gridRow: '2 / span 2', gridColumn: '6 / span 2' }}
            className="rounded-lg bg-accent/10 border border-accent/50 p-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] text-accent text-center leading-tight break-words">
              {aLabel}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {aYard.map((tok) => renderTokenChip(tok, true))}
            </div>
          </div>

          {/* B Yard (rows 6..7, cols 2..3 -> 1-indexed) */}
          <div
            style={{ gridRow: '6 / span 2', gridColumn: '2 / span 2' }}
            className="rounded-lg bg-accent-alt/15 border border-accent-alt/60 p-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] text-fg text-center leading-tight break-words">
              {bLabel}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {bYard.map((tok) => renderTokenChip(tok, true))}
            </div>
          </div>

          {/* B Ransom Hold (rows 6..7, cols 6..7 -> 1-indexed) */}
          <div
            style={{ gridRow: '6 / span 2', gridColumn: '6 / span 2' }}
            className="rounded-lg bg-raised/70 border border-dashed border-accent-alt/50 p-1 flex flex-col items-center justify-center gap-1 min-w-0 min-h-0"
          >
            <span className="text-[9px] text-muted text-center leading-tight break-words">
              {t('games.ludoHoldLabel')}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {bHold.map((tok) => renderTokenChip(tok, true))}
            </div>
          </div>

          {/* Home counters inside middle bands */}
          <div
            style={{ gridRow: '4 / span 2', gridColumn: '2 / span 2' }}
            className="rounded-lg bg-surface border border-line p-1 flex flex-col items-center justify-center text-center min-w-0 min-h-0"
          >
            <span className="text-[9px] text-accent leading-tight break-words">{aLabel}</span>
            <span className="text-xs font-semibold text-fg">
              {aHomeCount}/{LUDO_TOKENS_PER_PLAYER}
            </span>
          </div>

          <div
            style={{ gridRow: '4 / span 2', gridColumn: '6 / span 2' }}
            className="rounded-lg bg-surface border border-line p-1 flex flex-col items-center justify-center text-center min-w-0 min-h-0"
          >
            <span className="text-[9px] text-fg leading-tight break-words">{bLabel}</span>
            <span className="text-xs font-semibold text-fg">
              {bHomeCount}/{LUDO_TOKENS_PER_PLAYER}
            </span>
          </div>
        </div>

        <p className="text-[11px] text-muted text-center break-words flex items-center justify-center gap-1 px-1">
          <Shield className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
          <span>{t('games.ludoLegendLine', { me: aLabel, partner: bLabel })}</span>
        </p>
      </div>

      {/* Accessible 44px Token Selector Tray */}
      <div className="surface-card rounded-2xl p-4 space-y-2.5">
        <p className="text-xs text-accent break-words">{t('games.ludoYourTokensLabel')}</p>
        <div className="grid grid-cols-3 gap-2">
          {myTokens.map((pos, idx) => {
            const isLegal = legalSet.has(idx);
            const stateDesc = describeTokenState(pos);
            return (
              <button
                key={idx}
                type="button"
                disabled={!isLegal || busy}
                onClick={() => void handleMoveToken(idx)}
                className={`min-h-[44px] rounded-xl px-2 py-2 border text-center space-y-0.5 ${
                  isLegal
                    ? 'bg-accent text-on-accent border-accent cursor-pointer font-semibold'
                    : 'bg-raised text-fg border-line opacity-80 cursor-default'
                }`}
              >
                <span className="block text-xs">#{idx + 1}</span>
                <span className="block text-[10px] leading-tight break-words">{stateDesc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ransom Log */}
      {state.ransom_log.length > 0 && (
        <div className="surface-card rounded-2xl p-4 space-y-2">
          <h3 className="text-xs text-accent break-words">{t('games.ludoRansomLogTitle')}</h3>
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
            <div className="surface-card rounded-2xl p-3 space-y-2 border border-accent">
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
    </div>
  );
}
