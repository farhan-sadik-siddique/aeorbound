import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  Radio,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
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
  getMindSyncTarget,
  submitMindSyncClue,
  submitMindSyncGuess,
} from './gamesRepo';
import {
  buildWedgePath,
  clampDialValue,
  dialPoint,
  MIND_SYNC_MAX_CLUE_LENGTH,
  parseMindSyncPublicState,
  pointerToDialValue,
} from './mindSyncLogic';
import {
  MIND_SYNC_CARD_MAP,
  MIND_SYNC_CARDS,
  MIND_SYNC_COPY,
  pickMindSyncText,
} from './mindSyncData';

interface MindSyncGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

const DIAL_CX = 160;
const DIAL_CY = 148;
const DIAL_OUTER_R = 122;
const DIAL_INNER_R = 54;

function SpectrumDial({
  targetValue,
  guessValue,
  interactive,
  onChange,
  ariaLabel,
}: {
  targetValue: number | null;
  guessValue: number | null;
  interactive: boolean;
  onChange?: (next: number) => void;
  ariaLabel: string;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      if (!interactive || !onChange || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      onChange(pointerToDialValue(clientX, clientY, rect));
    },
    [interactive, onChange]
  );

  const needleVal = guessValue ?? 50;
  const needleTip = dialPoint(DIAL_CX, DIAL_CY, DIAL_OUTER_R - 4, needleVal);

  return (
    <div className="space-y-2.5">
      <svg
        ref={svgRef}
        viewBox="0 0 320 172"
        className={`mind-sync-dial w-full max-w-[340px] mx-auto block select-none ${
          interactive ? 'is-interactive' : ''
        }`}
        role={interactive ? 'slider' : 'img'}
        aria-label={ariaLabel}
        aria-valuemin={interactive ? 0 : undefined}
        aria-valuemax={interactive ? 100 : undefined}
        aria-valuenow={interactive ? needleVal : undefined}
        onPointerDown={(e) => {
          if (!interactive) return;
          draggingRef.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
          playGameSound('wheelTick');
        }}
        onPointerMove={(e) => {
          if (!interactive || !draggingRef.current) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        {/* Base track semicircle */}
        <path
          d={buildWedgePath(DIAL_CX, DIAL_CY, DIAL_OUTER_R, DIAL_INNER_R, 0, 100)}
          className="mind-sync-track"
        />

        {/* Target concentric scoring wedges (shown only to Clue Giver or after guess reveal) */}
        {targetValue !== null && (
          <g className="mind-sync-wedges">
            <path
              d={buildWedgePath(
                DIAL_CX,
                DIAL_CY,
                DIAL_OUTER_R,
                DIAL_INNER_R,
                targetValue - 22,
                targetValue + 22
              )}
              className="mind-sync-band-1"
            />
            <path
              d={buildWedgePath(
                DIAL_CX,
                DIAL_CY,
                DIAL_OUTER_R,
                DIAL_INNER_R,
                targetValue - 14,
                targetValue + 14
              )}
              className="mind-sync-band-2"
            />
            <path
              d={buildWedgePath(
                DIAL_CX,
                DIAL_CY,
                DIAL_OUTER_R,
                DIAL_INNER_R,
                targetValue - 8,
                targetValue + 8
              )}
              className="mind-sync-band-3"
            />
            <path
              d={buildWedgePath(
                DIAL_CX,
                DIAL_CY,
                DIAL_OUTER_R,
                DIAL_INNER_R,
                targetValue - 3,
                targetValue + 3
              )}
              className="mind-sync-band-4"
            />
          </g>
        )}

        {/* Scale tick marks */}
        {[0, 25, 50, 75, 100].map((tick) => {
          const outer = dialPoint(DIAL_CX, DIAL_CY, DIAL_OUTER_R + 5, tick);
          const inner = dialPoint(DIAL_CX, DIAL_CY, DIAL_OUTER_R - 4, tick);
          return (
            <line
              key={tick}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              className="mind-sync-tick"
            />
          );
        })}

        {/* Active guess needle */}
        {guessValue !== null && (
          <g className="mind-sync-needle-group">
            <line
              x1={DIAL_CX}
              y1={DIAL_CY}
              x2={needleTip.x}
              y2={needleTip.y}
              className="mind-sync-needle"
            />
            <circle cx={needleTip.x} cy={needleTip.y} r="7" className="mind-sync-knob" />
          </g>
        )}

        {/* Center hub */}
        <circle cx={DIAL_CX} cy={DIAL_CY} r="14" className="mind-sync-hub" />
        <circle cx={DIAL_CX} cy={DIAL_CY} r="5" className="mind-sync-hub-core" />
      </svg>

      {interactive && onChange && (
        <input
          type="range"
          min={0}
          max={100}
          value={needleVal}
          onChange={(e) => onChange(clampDialValue(Number(e.target.value)))}
          aria-label={ariaLabel}
          className="mind-sync-range w-full max-w-[340px] mx-auto block cursor-pointer"
        />
      )}
    </div>
  );
}

export function MindSyncGame({
  session: initialSession,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: MindSyncGameProps) {
  const { language, t } = useI18n();
  const [session, setSession] = useState<GameSessionRow>(initialSession);
  const [targetVal, setTargetVal] = useState<number | null>(null);
  const [loadingTarget, setLoadingTarget] = useState(false);
  const [clueDraft, setClueDraft] = useState('');
  const [dialValue, setDialValue] = useState(50);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const state = useMemo(
    () => parseMindSyncPublicState(session.public_state, session.player_a, session.player_b),
    [session.player_a, session.player_b, session.public_state]
  );

  const isClueGiver = state.clue_giver_id === me.id;
  const isGuesser = state.guesser_id === me.id;
  const activeCard = MIND_SYNC_CARD_MAP[state.card_id] ?? MIND_SYNC_CARDS[0];

  const syncSession = useCallback(async () => {
    const { data, error } = await getGameSession(session.id);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      setSession(data);
      onSessionUpdated(data);
    }
  }, [onSessionUpdated, session.id]);

  useEffect(() => {
    setSession(initialSession);
  }, [initialSession]);

  useEffect(() => {
    if (refreshTick > 0) {
      void syncSession();
    }
  }, [refreshTick, syncSession]);

  // Authorized fetch strictly when caller is the current round's Clue Giver.
  useEffect(() => {
    if (session.status !== 'active' || !isClueGiver || state.phase === 'completed') {
      setTargetVal(null);
      return;
    }
    let active = true;
    setLoadingTarget(true);
    void getMindSyncTarget(session.id).then(({ data, error }) => {
      if (!active) return;
      setLoadingTarget(false);
      if (error) {
        setErrorMsg(error);
        setTargetVal(null);
      } else if (data) {
        setTargetVal(data.target);
      }
    });
    return () => {
      active = false;
    };
  }, [isClueGiver, session.id, session.status, state.phase, state.round]);

  async function handleSubmitClue(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = clueDraft.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await submitMindSyncClue(session.id, cleaned);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data?.session) {
      playGameSound('cardFlip');
      setClueDraft('');
      setSession(data.session);
      onSessionUpdated(data.session);
    }
  }

  async function handleSubmitGuess() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await submitMindSyncGuess(session.id, dialValue);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data?.session) {
      const pts = data.reveal?.points ?? 0;
      if (pts >= 4) playGameSound('hit');
      else if (pts >= 2) playGameSound('pingHot');
      else if (pts === 1) playGameSound('pingWarm');
      else playGameSound('pingCold');
      setDialValue(50);
      setSession(data.session);
      onSessionUpdated(data.session);
    }
  }

  async function handleClaimReward() {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await claimGameReward(session.id);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data?.session) {
      playGameSound('win');
      setSession(data.session);
      onSessionUpdated(data.session);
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
      setSession(data);
      onSessionUpdated(data);
    }
  }

  function bandLabel(points: number): string {
    if (points >= 4) return pickMindSyncText(MIND_SYNC_COPY.bandBullseye, language);
    if (points === 3) return pickMindSyncText(MIND_SYNC_COPY.bandClose, language);
    if (points === 2) return pickMindSyncText(MIND_SYNC_COPY.bandWarm, language);
    if (points === 1) return pickMindSyncText(MIND_SYNC_COPY.bandDrift, language);
    return pickMindSyncText(MIND_SYNC_COPY.bandMiss, language);
  }

  const myScore = state.scores[me.id] ?? 0;
  const partnerScore = state.scores[partner.id] ?? 0;
  const iWon = session.status === 'completed' && session.winner_id === me.id;
  const partnerWon = session.status === 'completed' && session.winner_id === partner.id;
  const myTurn =
    session.status === 'active' &&
    ((state.phase === 'awaiting_clue' && isClueGiver) ||
      (state.phase === 'awaiting_guess' && isGuesser));

  const lastRevealCard = state.last_reveal
    ? MIND_SYNC_CARD_MAP[state.last_reveal.card_id] ?? MIND_SYNC_CARDS[0]
    : null;

  return (
    <div className="space-y-4 pb-8">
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
            onClick={() => void syncSession()}
            aria-label={t('games.refreshAria')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Header & Scoreboard */}
      <div className="games-table rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-2xl font-semibold text-fg flex items-center gap-2 break-words">
              <Radio className="w-5 h-5 text-accent shrink-0" />
              <span>{pickMindSyncText(MIND_SYNC_COPY.title, language)}</span>
            </h2>
            <p className="text-xs text-muted break-words">
              {pickMindSyncText(MIND_SYNC_COPY.roundLabel, language, {
                round: state.round,
                total: state.total_rounds,
              })}
            </p>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-accent shrink-0 tabular-nums">
            {pickMindSyncText(MIND_SYNC_COPY.teamSync, language, { score: state.team_score })}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-center">
          <div className="rounded-xl bg-raised border border-line px-3 py-2">
            <p className="text-xs text-muted break-words">
              {pickMindSyncText(MIND_SYNC_COPY.youLabel, language)}
            </p>
            <p className="font-display text-2xl font-semibold text-fg tabular-nums">{myScore}</p>
          </div>
          <div className="rounded-xl bg-raised border border-line px-3 py-2">
            <p className="text-xs text-muted break-words">{partner.display_name}</p>
            <p className="font-display text-2xl font-semibold text-fg tabular-nums">{partnerScore}</p>
          </div>
        </div>

        {session.status === 'active' && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 break-words ${
              myTurn ? 'games-turn-banner text-fg font-medium' : 'games-turn-banner-wait text-muted'
            }`}
          >
            {myTurn && <span className="games-turn-dot shrink-0" aria-hidden="true" />}
            <span>
              {state.phase === 'awaiting_clue'
                ? isClueGiver
                  ? pickMindSyncText(MIND_SYNC_COPY.roleClueGiver, language)
                  : pickMindSyncText(MIND_SYNC_COPY.waitClueGiver, language, {
                      partner: partner.display_name,
                    })
                : isGuesser
                  ? pickMindSyncText(MIND_SYNC_COPY.roleGuesser, language)
                  : pickMindSyncText(MIND_SYNC_COPY.waitGuesser, language, {
                      partner: partner.display_name,
                    })}
            </span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {/* Last round reveal banner */}
      {state.last_reveal && lastRevealCard && (
        <div className="games-table rounded-2xl p-4 space-y-2.5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-accent break-words">
              {pickMindSyncText(MIND_SYNC_COPY.revealTitle, language, {
                round: state.last_reveal.round,
              })}
            </p>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-raised border border-accent text-fg font-medium tabular-nums">
              {pickMindSyncText(MIND_SYNC_COPY.revealPoints, language, {
                points: state.last_reveal.points,
              })}
            </span>
          </div>
          <p className="text-xs text-fg break-words">
            {bandLabel(state.last_reveal.points)} · {lastRevealCard.left[language]} /{' '}
            {lastRevealCard.right[language]}
          </p>
          <SpectrumDial
            targetValue={state.last_reveal.target}
            guessValue={state.last_reveal.guess}
            interactive={false}
            ariaLabel={pickMindSyncText(MIND_SYNC_COPY.dialAria, language)}
          />
          <p className="text-xs text-muted text-center tabular-nums break-words">
            {pickMindSyncText(MIND_SYNC_COPY.revealTargetGuess, language, {
              target: state.last_reveal.target,
              guess: state.last_reveal.guess,
              diff: state.last_reveal.diff,
            })}
          </p>
        </div>
      )}

      {/* Active round board */}
      {session.status === 'active' && (
        <div className="games-table rounded-2xl p-4 space-y-4">
          {/* Spectrum card ends */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-raised border border-line px-3 py-2 text-left">
              <span className="text-muted block text-[11px]">0</span>
              <span className="text-fg font-semibold break-words">{activeCard.left[language]}</span>
            </div>
            <div className="rounded-xl bg-raised border border-line px-3 py-2 text-right">
              <span className="text-muted block text-[11px]">100</span>
              <span className="text-fg font-semibold break-words">{activeCard.right[language]}</span>
            </div>
          </div>

          {/* Clue display once submitted */}
          {state.clue && (
            <div className="rounded-xl bg-raised border border-accent px-3.5 py-2.5 text-center space-y-0.5">
              <p className="text-[11px] text-accent break-words">
                {isClueGiver
                  ? pickMindSyncText(MIND_SYNC_COPY.yourClueSent, language)
                  : pickMindSyncText(MIND_SYNC_COPY.clueFrom, language, {
                      partner: partner.display_name,
                    })}
              </p>
              <p className="font-display text-xl text-fg break-words">&ldquo;{state.clue}&rdquo;</p>
            </div>
          )}

          {/* Clue Giver view with hidden target wedge */}
          {isClueGiver ? (
            <div className="space-y-3">
              {loadingTarget ? (
                <p className="text-xs text-muted text-center py-6">
                  {pickMindSyncText(MIND_SYNC_COPY.loadingTarget, language)}
                </p>
              ) : (
                <>
                  <SpectrumDial
                    targetValue={targetVal}
                    guessValue={null}
                    interactive={false}
                    ariaLabel={pickMindSyncText(MIND_SYNC_COPY.dialAria, language)}
                  />
                  {targetVal !== null && (
                    <p className="text-xs text-center text-accent font-medium tabular-nums flex items-center justify-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {pickMindSyncText(MIND_SYNC_COPY.targetReadout, language, {
                          value: targetVal,
                        })}
                      </span>
                    </p>
                  )}
                </>
              )}

              {state.phase === 'awaiting_clue' && (
                <form onSubmit={(e) => void handleSubmitClue(e)} className="space-y-2.5">
                  <p className="text-xs text-muted break-words">
                    {pickMindSyncText(MIND_SYNC_COPY.targetHint, language)}
                  </p>
                  <label className="block text-xs text-accent">
                    {pickMindSyncText(MIND_SYNC_COPY.clueLabel, language)}
                  </label>
                  <input
                    type="text"
                    maxLength={MIND_SYNC_MAX_CLUE_LENGTH}
                    value={clueDraft}
                    onChange={(e) => setClueDraft(e.target.value)}
                    placeholder={pickMindSyncText(MIND_SYNC_COPY.cluePlaceholder, language)}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                  />
                  <button
                    type="submit"
                    disabled={busy || !clueDraft.trim()}
                    className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>{pickMindSyncText(MIND_SYNC_COPY.sendClue, language)}</span>
                  </button>
                </form>
              )}
            </div>
          ) : (
            /* Guesser view: target is strictly withheld until guess lock */
            <div className="space-y-3">
              <SpectrumDial
                targetValue={null}
                guessValue={dialValue}
                interactive={state.phase === 'awaiting_guess'}
                onChange={setDialValue}
                ariaLabel={pickMindSyncText(MIND_SYNC_COPY.dialAria, language)}
              />
              <p className="text-xs text-center text-fg font-medium tabular-nums flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>
                  {pickMindSyncText(MIND_SYNC_COPY.guessReadout, language, { value: dialValue })}
                </span>
              </p>

              {state.phase === 'awaiting_guess' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSubmitGuess()}
                  className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  {pickMindSyncText(MIND_SYNC_COPY.lockGuess, language, { value: dialValue })}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Completed / Winner coupon */}
      {session.status === 'completed' && (
        <div className="games-table rounded-2xl p-4 space-y-3">
          <p className="font-display text-2xl font-semibold text-fg text-center break-words">
            {iWon
              ? t('games.youWon')
              : partnerWon
                ? t('games.partnerWon', { partner: partner.display_name })
                : t('games.statusCompleted')}
          </p>

          {session.reward_title && (
            <ScratchOffCoupon
              title={session.reward_title}
              description={session.reward_description}
              claimed={Boolean(session.reward_coupon_id)}
              canClaim={iWon}
              busy={busy}
              celebrateOnMount={iWon}
              onClaim={() => void handleClaimReward()}
            />
          )}
          {!session.reward_title && iWon && (
            <p className="text-xs text-accent text-center break-words">
              {pickMindSyncText(MIND_SYNC_COPY.teamSync, language, { score: state.team_score })}
            </p>
          )}
          {session.reward_title && !iWon && !session.reward_coupon_id && (
            <p className="text-xs text-muted text-center break-words">
              {t('games.rewardPendingWinner', { partner: partner.display_name })}
            </p>
          )}
        </div>
      )}

      {session.status === 'cancelled' && (
        <div className="games-table rounded-2xl p-4 text-center space-y-1">
          <p className="text-sm font-semibold text-fg">{t('games.matchCancelled')}</p>
          <p className="text-xs text-muted">{t('games.cancelKeptHidden')}</p>
        </div>
      )}

      {/* Round history accordion */}
      <div className="games-table rounded-2xl p-3.5">
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="w-full min-h-[44px] flex items-center justify-between gap-2 text-xs font-medium text-accent cursor-pointer"
        >
          <span>{pickMindSyncText(MIND_SYNC_COPY.historyTitle, language)} ({state.rounds.length})</span>
          {historyOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {historyOpen && (
          <div className="pt-2.5 space-y-2">
            {state.rounds.length === 0 ? (
              <p className="text-xs text-muted">
                {pickMindSyncText(MIND_SYNC_COPY.historyEmpty, language)}
              </p>
            ) : (
              state.rounds.map((r) => {
                const c = MIND_SYNC_CARD_MAP[r.card_id] ?? MIND_SYNC_CARDS[0];
                return (
                  <div
                    key={r.round}
                    className="rounded-xl bg-raised border border-line px-3 py-2 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-fg font-medium break-words">
                        R{r.round}: {r.clue}
                      </span>
                      <span className="text-accent tabular-nums shrink-0">+{r.points}</span>
                    </div>
                    <p className="text-muted tabular-nums break-words">
                      {c.left[language]} / {c.right[language]} · {r.target} vs {r.guess}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Cancel control */}
      {session.status === 'active' && (
        <div className="pt-1">
          {!confirmCancel ? (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="w-full min-h-[44px] rounded-xl bg-surface border border-line text-xs text-muted hover:text-fg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{t('games.cancelMatch')}</span>
            </button>
          ) : (
            <div className="rounded-xl bg-raised border border-accent p-3 space-y-2.5">
              <p className="text-xs text-fg break-words">
                {pickMindSyncText(MIND_SYNC_COPY.cancelConfirm, language)}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="flex-1 min-h-[44px] rounded-xl btn-secondary text-xs cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCancel()}
                  className="flex-1 min-h-[44px] rounded-xl btn-primary text-xs font-semibold cursor-pointer"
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
