import { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw, Unlock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n';
import type { Profile } from '../../types';
import {
  getSealedDailyPromptForDate,
  pickSealedDailyText,
  SEALED_DAILY_COPY,
} from './sealedDailyData';
import './sealedDaily.css';

interface SealedDailyQuestionCardProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
}

interface SealedDailyState {
  question_date: string;
  prompt_id: string | null;
  my_answer: string | null;
  my_answered_at: string | null;
  partner_answered: boolean;
  revealed: boolean;
  partner_answer: string | null;
  partner_answered_at: string | null;
}

const MAX_ANSWER_LEN = 600;

function parseState(raw: unknown, fallbackDate: string): SealedDailyState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const revealed = Boolean(obj.revealed);
  return {
    question_date: typeof obj.question_date === 'string' ? obj.question_date : fallbackDate,
    prompt_id: typeof obj.prompt_id === 'string' ? obj.prompt_id : null,
    my_answer: typeof obj.my_answer === 'string' ? obj.my_answer : null,
    my_answered_at: typeof obj.my_answered_at === 'string' ? obj.my_answered_at : null,
    partner_answered: Boolean(obj.partner_answered),
    revealed,
    // Defense-in-depth mirror of server rule: never hold partner text unless revealed.
    partner_answer: revealed && typeof obj.partner_answer === 'string' ? obj.partner_answer : null,
    partner_answered_at:
      revealed && typeof obj.partner_answered_at === 'string' ? obj.partner_answered_at : null,
  };
}

export function SealedDailyQuestionCard({
  coupleId,
  todayIso,
  me: _me,
  partner,
}: SealedDailyQuestionCardProps) {
  const { language } = useI18n();
  const prompt = getSealedDailyPromptForDate(todayIso);

  const [state, setState] = useState<SealedDailyState>({
    question_date: todayIso,
    prompt_id: prompt.id,
    my_answer: null,
    my_answered_at: null,
    partner_answered: false,
    revealed: false,
    partner_answer: null,
    partner_answered_at: null,
  });
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    if (!partner) {
      setLoading(false);
      return;
    }
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('get_sealed_daily_question', {
      p_question_date: todayIso,
    });
    setLoading(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    const parsed = parseState(data, todayIso);
    setState(parsed);
    if (parsed.my_answer && !editing) {
      setDraft(parsed.my_answer);
    }
  }, [editing, partner, todayIso]);

  useEffect(() => {
    setEditing(false);
    void loadState();
  }, [coupleId, loadState, todayIso]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || saving || !partner) return;
    setSaving(true);
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('submit_sealed_daily_answer', {
      p_question_date: todayIso,
      p_prompt_id: prompt.id,
      p_answer: cleaned,
    });
    setSaving(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    const parsed = parseState(data, todayIso);
    setState(parsed);
    setDraft(parsed.my_answer ?? cleaned);
    setEditing(false);
  }

  const showForm = !state.my_answer || (editing && !state.revealed);

  return (
    <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <p className="text-xs font-medium text-accent break-words">
            {pickSealedDailyText(SEALED_DAILY_COPY.cardTitle, language)}
          </p>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-raised border border-line flex items-center gap-1 text-muted">
            {state.revealed ? (
              <>
                <Unlock className="w-3 h-3 text-accent shrink-0" />
                <span>{pickSealedDailyText(SEALED_DAILY_COPY.badgeRevealed, language)}</span>
              </>
            ) : (
              <>
                <Lock className="w-3 h-3 text-accent shrink-0" />
                <span>{pickSealedDailyText(SEALED_DAILY_COPY.badgeLocked, language)}</span>
              </>
            )}
          </span>
        </div>

        {partner && (
          <button
            type="button"
            onClick={() => void loadState()}
            aria-label={pickSealedDailyText(SEALED_DAILY_COPY.refreshAria, language)}
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-xl text-muted hover:text-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        )}
      </div>

      <p className="font-display text-xl sm:text-2xl leading-snug text-fg break-words">
        &ldquo;{prompt[language]}&rdquo;
      </p>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg break-words">
          {errorMsg}
        </div>
      )}

      {!partner ? (
        <p className="text-xs text-muted break-words">
          {pickSealedDailyText(SEALED_DAILY_COPY.needPartner, language)}
        </p>
      ) : loading ? (
        <p className="text-xs text-muted">...</p>
      ) : showForm ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {state.partner_answered && (
            <div className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg flex items-center gap-2 break-words">
              <Lock className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>
                {pickSealedDailyText(SEALED_DAILY_COPY.partnerReady, language, {
                  partner: partner.display_name,
                })}
              </span>
            </div>
          )}
          <textarea
            rows={3}
            maxLength={MAX_ANSWER_LEN}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={pickSealedDailyText(SEALED_DAILY_COPY.placeholder, language)}
            className="w-full rounded-xl bg-page border border-line p-3.5 text-base text-fg placeholder:text-muted focus:border-accent"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted tabular-nums">
              {pickSealedDailyText(SEALED_DAILY_COPY.charLimit, language, { count: draft.length })}
            </span>
            <button
              type="submit"
              disabled={saving || !draft.trim()}
              className="min-h-[44px] btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              {saving
                ? pickSealedDailyText(SEALED_DAILY_COPY.saving, language)
                : pickSealedDailyText(SEALED_DAILY_COPY.submit, language)}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl bg-raised border border-line p-3.5 space-y-1">
            <p className="text-xs text-accent">
              {pickSealedDailyText(SEALED_DAILY_COPY.youLabel, language)}
            </p>
            <p className="text-sm text-fg whitespace-pre-wrap break-words">{state.my_answer}</p>
          </div>

          {state.revealed && state.partner_answer !== null ? (
            <div className="sealed-daily-unlocked-box sealed-daily-reveal rounded-xl p-3.5 space-y-1">
              <p className="text-xs text-accent flex items-center gap-1.5">
                <Unlock className="w-3.5 h-3.5 shrink-0" />
                <span>{partner.display_name}</span>
              </p>
              <p className="text-sm text-fg whitespace-pre-wrap break-words">
                {state.partner_answer}
              </p>
            </div>
          ) : (
            <div className="sealed-daily-locked-box rounded-xl p-4 text-center space-y-2.5">
              <Lock className="w-4 h-4 text-accent mx-auto" />
              <p className="text-xs text-muted break-words">
                {pickSealedDailyText(SEALED_DAILY_COPY.waiting, language, {
                  partner: partner.display_name,
                })}
              </p>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl btn-secondary text-xs cursor-pointer"
              >
                {pickSealedDailyText(SEALED_DAILY_COPY.updateBeforeReveal, language)}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
