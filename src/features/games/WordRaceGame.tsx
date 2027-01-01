import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Circle,
  Delete,
  RefreshCw,
  Type,
  X,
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
  submitWordRaceGuess,
} from './gamesRepo';
import {
  aggregateKeyboardStatuses,
  isValidWordRaceGuess,
  KEYBOARD_ROWS,
  normalizeWordRaceGuess,
  parseWordRacePublicState,
  WORD_RACE_LENGTH,
  type LetterStatus,
} from './wordRaceLogic';

interface WordRaceGameProps {
  session: GameSessionRow;
  me: Profile;
  partner: Profile;
  refreshTick: number;
  onSessionUpdated: (next: GameSessionRow) => void;
  onBack: () => void;
}

function statusClass(status: LetterStatus | undefined): string {
  switch (status) {
    case 'exact':
      return 'word-race-exact';
    case 'present':
      return 'word-race-present';
    case 'absent':
      return 'word-race-absent';
    default:
      return '';
  }
}

function StatusGlyph({ status }: { status: LetterStatus }) {
  if (status === 'exact') {
    return <Check className="w-3 h-3 absolute top-0.5 right-0.5 text-fg" aria-hidden="true" />;
  }
  if (status === 'present') {
    return <Circle className="w-2.5 h-2.5 absolute top-1 right-1 text-fg" aria-hidden="true" />;
  }
  return <X className="w-3 h-3 absolute top-0.5 right-0.5 text-muted" aria-hidden="true" />;
}

export function WordRaceGame({
  session,
  me,
  partner,
  refreshTick,
  onSessionUpdated,
  onBack,
}: WordRaceGameProps) {
  const { t } = useI18n();
  const state = useMemo(() => parseWordRacePublicState(session.public_state), [session.public_state]);
  const keyStatuses = useMemo(() => aggregateKeyboardStatuses(state.guesses), [state.guesses]);

  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const isMyTurn = session.status === 'active' && session.current_turn_user_id === me.id;
  const isWinner = session.status === 'completed' && session.winner_id === me.id;
  const isDraw = session.status === 'completed' && session.winner_id === null;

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

  const handleSubmit = useCallback(async () => {
    if (!isMyTurn || busy) return;
    const guess = normalizeWordRaceGuess(draft);
    if (!isValidWordRaceGuess(guess)) {
      setErrorMsg(t('games.wordRaceNeedFive'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    playGameSound('step');
    const { data, error } = await submitWordRaceGuess(session.id, guess);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    if (data) {
      setDraft('');
      if (data.session.status === 'completed' && data.session.winner_id === me.id) {
        playGameSound('win');
      } else {
        playGameSound('cardFlip');
      }
      onSessionUpdated(data.session);
    }
  }, [busy, draft, isMyTurn, me.id, onSessionUpdated, session.id, t]);

  const handleKeyInput = useCallback(
    (ch: string) => {
      if (!isMyTurn || busy) return;
      setErrorMsg(null);
      if (ch === 'BACK') {
        setDraft((prev) => prev.slice(0, -1));
        return;
      }
      if (ch === 'ENTER') {
        void handleSubmit();
        return;
      }
      setDraft((prev) =>
        prev.length < WORD_RACE_LENGTH ? normalizeWordRaceGuess(`${prev}${ch}`) : prev
      );
    },
    [busy, handleSubmit, isMyTurn]
  );

  useEffect(() => {
    if (!isMyTurn) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleKeyInput('BACK');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleKeyInput('ENTER');
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        handleKeyInput(e.key.toLowerCase());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleKeyInput, isMyTurn]);

  async function handleClaimReward() {
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await claimGameReward(session.id);
    setBusy(false);
    if (error) {
      setErrorMsg(error);
    } else if (data) {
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
    if (error) {
      setErrorMsg(error);
    } else if (data) {
      onSessionUpdated(data);
    }
  }

  const rows = Array.from({ length: state.max_guesses }, (_, r) => r);
  const statusLabelFor = (s: LetterStatus) =>
    s === 'exact'
      ? t('games.wordRaceExact')
      : s === 'present'
        ? t('games.wordRacePresent')
        : t('games.wordRaceAbsent');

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
          <Type className="w-5 h-5 text-accent shrink-0" />
          <span>{t('games.wordRaceTitle')}</span>
        </h2>
        <p className="text-xs text-muted break-words">{t('games.wordRaceHint')}</p>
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
                    ? t('games.wordRaceDraw')
                    : t('games.partnerWon', { partner: partner.display_name })
                : session.status === 'cancelled'
                  ? t('games.matchCancelled')
                  : isMyTurn
                    ? t('games.yourTurn')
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

      {/* 6 x 5 letter grid */}
      <div className="games-table rounded-2xl p-3.5 space-y-3">
        <div className="grid gap-1.5 max-w-[300px] mx-auto" role="grid" aria-label={t('games.wordRaceTitle')}>
          {rows.map((rowIdx) => {
            const guess = state.guesses[rowIdx];
            const isDraftRow = session.status === 'active' && isMyTurn && rowIdx === state.guesses.length;
            return (
              <div key={rowIdx} className="grid grid-cols-5 gap-1.5" role="row">
                {Array.from({ length: WORD_RACE_LENGTH }, (_, colIdx) => {
                  const letter = guess
                    ? guess.word[colIdx]
                    : isDraftRow
                      ? draft[colIdx] ?? ''
                      : '';
                  const st = guess?.statuses[colIdx];
                  const cellLabel = guess && st
                    ? `${letter.toUpperCase()} ${statusLabelFor(st)}`
                    : letter
                      ? letter.toUpperCase()
                      : t('games.wordRaceEmptyCell');
                  return (
                    <div
                      key={colIdx}
                      role="gridcell"
                      aria-label={cellLabel}
                      className={`word-race-cell relative aspect-square min-h-[44px] flex items-center justify-center text-lg ${
                        guess
                          ? statusClass(st)
                          : isDraftRow && letter
                            ? 'word-race-cell-active'
                            : ''
                      }`}
                    >
                      <span>{letter.toUpperCase()}</span>
                      {guess && st ? <StatusGlyph status={st} /> : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Accessible legend */}
        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Check className="w-3.5 h-3.5 text-fg" aria-hidden="true" />
            <span>{t('games.wordRaceExact')}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Circle className="w-3 h-3 text-fg" aria-hidden="true" />
            <span>{t('games.wordRacePresent')}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <X className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
            <span>{t('games.wordRaceAbsent')}</span>
          </span>
        </div>

        {/* Post-round word reveal */}
        {session.status === 'completed' && state.revealed_word && (
          <div className="rounded-xl bg-raised border border-accent p-3 text-center space-y-1">
            <p className="text-xs text-muted">{t('games.wordRaceRevealLabel')}</p>
            <p className="font-display text-2xl font-semibold text-fg uppercase tracking-widest">
              {state.revealed_word}
            </p>
          </div>
        )}
      </div>

      {/* On-screen keyboard */}
      {session.status === 'active' && isMyTurn && (
        <div className="games-table rounded-2xl p-2.5 space-y-1.5">
          {KEYBOARD_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="flex items-center justify-center gap-1">
              {rowIdx === 2 && (
                <button
                  type="button"
                  disabled={busy || draft.length !== WORD_RACE_LENGTH}
                  onClick={() => handleKeyInput('ENTER')}
                  className="word-race-key px-2.5 text-[11px] cursor-pointer disabled:opacity-40"
                >
                  {t('games.wordRaceSubmit')}
                </button>
              )}
              {row.map((key) => {
                const st = keyStatuses[key];
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={busy}
                    onClick={() => handleKeyInput(key)}
                    aria-label={st ? `${key.toUpperCase()} ${statusLabelFor(st)}` : key.toUpperCase()}
                    className={`word-race-key flex-1 min-w-[26px] max-w-[38px] text-xs cursor-pointer ${statusClass(st)}`}
                  >
                    {key}
                  </button>
                );
              })}
              {rowIdx === 2 && (
                <button
                  type="button"
                  disabled={busy || draft.length === 0}
                  onClick={() => handleKeyInput('BACK')}
                  aria-label={t('games.wordRaceDelete')}
                  className="word-race-key px-2.5 cursor-pointer disabled:opacity-40 flex items-center justify-center"
                >
                  <Delete className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Reward coupon */}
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
