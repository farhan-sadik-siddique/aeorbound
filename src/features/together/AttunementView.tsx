import { useEffect, useState } from 'react';
import { AlertCircle, Check, ChevronRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { recordEvent } from '../../lib/events';
import {
  ATTUNEMENT_CATEGORIES,
  ATTUNEMENT_QUESTIONS,
  type AttunementCategory,
} from '../../data/attunement';
import type { AttunementGuessRow, Profile } from '../../types';
import { Button, Card, EmptyState, Tabs } from '../../ui';
import {
  computeCategoryScores,
  isQuestionDueFixedV1,
} from './attunementScheduler';

interface AttunementViewProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
  isQuestionDue?: (
    history: ReadonlyArray<AttunementGuessRow>,
    todayIso: string,
    coupleTimezone: string
  ) => boolean;
}

type Mode = 'answer' | 'guess' | 'scores';

const MODE_TABS: ReadonlyArray<{ key: Mode; label: string }> = [
  { key: 'answer', label: 'My answers' },
  { key: 'guess', label: 'Guess' },
  { key: 'scores', label: 'Scores' },
];

interface GuessReveal {
  questionId: string;
  correct: boolean;
  answerOption: number;
  guessedOption: number;
}

export function AttunementView({
  coupleId,
  coupleTimezone,
  todayIso,
  me,
  partner,
  isQuestionDue,
}: AttunementViewProps) {
  const [mode, setMode] = useState<Mode>('answer');
  const [categoryFilter, setCategoryFilter] = useState<AttunementCategory>('likes');
  const [myAnswers, setMyAnswers] = useState<Record<string, number>>({});
  const [readyQuestionIds, setReadyQuestionIds] = useState<string[]>([]);
  const [guesses, setGuesses] = useState<AttunementGuessRow[]>([]);
  const [guessIndex, setGuessIndex] = useState(0);
  const [lastReveal, setLastReveal] = useState<GuessReveal | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadData() {
      const [answersRes, readyRes, guessesRes] = await Promise.all([
        supabase
          .from('attunement_answers')
          .select('question_id, answer_option')
          .eq('subject_id', me.id)
          .eq('couple_id', coupleId),
        supabase.rpc('attunement_partner_ready_questions'),
        supabase
          .from('attunement_guesses')
          .select('*')
          .eq('couple_id', coupleId)
          .order('guessed_at', { ascending: false }),
      ]);

      if (!active) return;
      const firstErr = answersRes.error || readyRes.error || guessesRes.error;
      if (firstErr) {
        setError(firstErr.message);
        setLoading(false);
        return;
      }

      const answerMap: Record<string, number> = {};
      for (const row of answersRes.data ?? []) {
        answerMap[row.question_id] = row.answer_option;
      }
      setMyAnswers(answerMap);
      setReadyQuestionIds((readyRes.data ?? []).map((r) => r.question_id));
      setGuesses(guessesRes.data ?? []);
      setLoading(false);
    }

    void loadData();
    return () => {
      active = false;
    };
  }, [coupleId, me.id]);

  async function handleSaveAnswer(questionId: string, optionIndex: number) {
    setSaving(true);
    setError(null);
    const { error: upsertErr } = await supabase.from('attunement_answers').upsert(
      {
        couple_id: coupleId,
        subject_id: me.id,
        question_id: questionId,
        answer_option: optionIndex,
        answered_at: new Date().toISOString(),
      },
      { onConflict: 'subject_id,question_id' }
    );
    setSaving(false);
    if (upsertErr) {
      setError(upsertErr.message);
      return;
    }
    setMyAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
  }

  const myGuesses = guesses.filter((g) => g.guesser_id === me.id);
  const dueQuestions = ATTUNEMENT_QUESTIONS.filter((q) => {
    if (!readyQuestionIds.includes(q.id)) return false;
    const history = myGuesses.filter((g) => g.question_id === q.id);
    if (isQuestionDue) {
      return isQuestionDue(history, todayIso, coupleTimezone);
    }
    return isQuestionDueFixedV1(history, todayIso, coupleTimezone);
  });

  const activeGuessQuestion =
    dueQuestions.length > 0 ? dueQuestions[guessIndex % dueQuestions.length] : null;

  async function handleSubmitGuess(questionId: string, guessOption: number) {
    if (!partner) return;
    setSaving(true);
    setError(null);
    const { data, error: rpcErr } = await supabase.rpc('submit_attunement_guess', {
      p_subject: partner.id,
      p_question: questionId,
      p_guess: guessOption,
    });
    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    const payload = data as { correct?: boolean; answer_option?: number; round?: number } | null;
    const correct = Boolean(payload?.correct);
    const answerOption = typeof payload?.answer_option === 'number' ? payload.answer_option : guessOption;
    const round = typeof payload?.round === 'number' ? payload.round : 1;

    setLastReveal({ questionId, correct, answerOption, guessedOption: guessOption });
    void recordEvent('attunement_guessed', { question_id: questionId, correct });

    const newGuess: AttunementGuessRow = {
      id: `${questionId}-${round}-${Date.now()}`,
      couple_id: coupleId,
      guesser_id: me.id,
      subject_id: partner.id,
      question_id: questionId,
      round,
      guess_option: guessOption,
      correct,
      guessed_at: new Date().toISOString(),
    };
    setGuesses((prev) => [newGuess, ...prev]);
  }

  const categoryQuestions = ATTUNEMENT_QUESTIONS.filter((q) => q.category === categoryFilter);
  const myScores = computeCategoryScores(myGuesses, ATTUNEMENT_QUESTIONS);
  const partnerName = partner?.display_name || 'your partner';

  return (
    <div className="space-y-4">
      <Tabs
        items={MODE_TABS}
        value={mode}
        onChange={(nextMode) => {
          setMode(nextMode);
          setLastReveal(null);
          setError(null);
        }}
        ariaLabel="Attunement modes"
      />

      {error && (
        <Card className="border-accent-alt flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-xs text-fg">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card className="text-center py-8">
          <p className="text-xs text-muted">Loading Attunement...</p>
        </Card>
      ) : mode === 'answer' ? (
        <div className="space-y-4">
          <Tabs
            items={ATTUNEMENT_CATEGORIES}
            value={categoryFilter}
            onChange={setCategoryFilter}
            ariaLabel="Attunement categories"
          />

          <p className="text-xs text-muted px-1">
            Your answers stay private until {partnerName} guesses.
          </p>

          <div className="space-y-3">
            {categoryQuestions.map((q) => {
              const selected = myAnswers[q.id];
              return (
                <Card key={q.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-fg">{q.prompt}</p>
                    {selected !== undefined && (
                      <span className="text-xs text-accent inline-flex items-center gap-1 shrink-0">
                        <Check className="w-3.5 h-3.5" /> Saved
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {q.options.map((opt, idx) => {
                      const active = selected === idx;
                      return (
                        <Button
                          key={opt}
                          variant={active ? 'primary' : 'secondary'}
                          disabled={saving}
                          onClick={() => void handleSaveAnswer(q.id, idx)}
                          className="justify-start text-left text-xs px-3.5"
                        >
                          {opt}
                        </Button>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      ) : mode === 'guess' ? (
        lastReveal ? (
          <Card className="space-y-4">
            <p className="text-xs text-accent">
              {lastReveal.correct ? 'Matched' : 'Learned something new'}
            </p>
            <p className="font-display text-2xl text-fg">
              {ATTUNEMENT_QUESTIONS.find((q) => q.id === lastReveal.questionId)?.prompt}
            </p>
            <div className="rounded-xl bg-raised border border-line p-4 space-y-1.5 text-xs">
              <p className="text-muted">
                {partnerName}&apos;s answer:{' '}
                <span className="text-fg font-medium">
                  {ATTUNEMENT_QUESTIONS.find((q) => q.id === lastReveal.questionId)?.options[
                    lastReveal.answerOption
                  ]}
                </span>
              </p>
              {!lastReveal.correct && (
                <p className="text-muted">
                  Your guess:{' '}
                  <span className="text-fg">
                    {ATTUNEMENT_QUESTIONS.find((q) => q.id === lastReveal.questionId)?.options[
                      lastReveal.guessedOption
                    ]}
                  </span>
                </p>
              )}
            </div>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => {
                setLastReveal(null);
                setGuessIndex((prev) => prev + 1);
              }}
            >
              Next question <ChevronRight className="w-4 h-4" />
            </Button>
          </Card>
        ) : !activeGuessQuestion ? (
          <EmptyState
            title="Nothing due right now"
            description={`Once ${partnerName} answers questions, they appear here on a steady schedule (1, 3, 7, 14, 30 days).`}
          />
        ) : (
          <Card className="space-y-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span className="capitalize">{activeGuessQuestion.category}</span>
              <span className="tabular-nums">{dueQuestions.length} due</span>
            </div>
            <p className="font-display text-2xl text-fg">{activeGuessQuestion.prompt}</p>
            <p className="text-xs text-muted">What did {partnerName} choose?</p>
            <div className="grid grid-cols-1 gap-2">
              {activeGuessQuestion.options.map((opt, idx) => (
                <Button
                  key={opt}
                  variant="secondary"
                  disabled={saving}
                  onClick={() => void handleSubmitGuess(activeGuessQuestion.id, idx)}
                  className="justify-start text-left text-xs px-3.5"
                >
                  {opt}
                </Button>
              ))}
            </div>
          </Card>
        )
      ) : (
        <Card className="space-y-3">
          <p className="text-xs text-accent">Your guessing scores by category</p>
          <p className="text-xs text-muted">
            Every miss is simply something new learned about {partnerName}.
          </p>
          <div className="space-y-2.5 pt-1">
            {myScores.map((score) => (
              <div
                key={score.category}
                className="rounded-xl bg-raised border border-line px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm text-fg font-medium">{score.label}</p>
                  <p className="text-xs text-muted tabular-nums">
                    {score.total === 0
                      ? 'No guesses yet'
                      : `${score.matched} of ${score.total} matched`}
                  </p>
                </div>
                <span className="font-display text-2xl text-fg tabular-nums">
                  {score.percentage === null ? '--' : `${score.percentage}%`}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
