import { diffCalendarDays, getTodayIsoInTimezone } from '../../lib/dates';
import {
  ATTUNEMENT_CATEGORIES,
  type AttunementCategory,
  type AttunementQuestion,
} from '../../data/attunement';

/**
 * Baseline fixed-interval scheduler (`fixed_v1`).
 * Stage 2.4 compares adaptive spaced-repetition scheduling against this baseline.
 */
export const SCHEDULER_NAME = 'fixed_v1' as const;
export const FIXED_V1_INTERVAL_DAYS: ReadonlyArray<number> = [1, 3, 7, 14, 30];

export interface AttunementGuessHistoryItem {
  question_id: string;
  correct: boolean;
  guessed_at: string;
  round: number;
}

export function getFixedV1IntervalDays(consecutiveCorrect: number): number {
  if (consecutiveCorrect <= 0) return FIXED_V1_INTERVAL_DAYS[0];
  const idx = Math.min(FIXED_V1_INTERVAL_DAYS.length - 1, consecutiveCorrect - 1);
  return FIXED_V1_INTERVAL_DAYS[idx];
}

export function getConsecutiveCorrectStreak(
  guesses: ReadonlyArray<Pick<AttunementGuessHistoryItem, 'correct' | 'guessed_at' | 'round'>>
): number {
  const ordered = [...guesses].sort(
    (a, b) => a.guessed_at.localeCompare(b.guessed_at) || a.round - b.round
  );
  let streak = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i].correct) streak += 1;
    else break;
  }
  return streak;
}

export function isQuestionDueFixedV1(
  guessesForQuestion: ReadonlyArray<AttunementGuessHistoryItem>,
  todayIso: string,
  coupleTimezone: string
): boolean {
  if (guessesForQuestion.length === 0) return true;
  const ordered = [...guessesForQuestion].sort(
    (a, b) => a.guessed_at.localeCompare(b.guessed_at) || a.round - b.round
  );
  const latest = ordered[ordered.length - 1];
  const streak = getConsecutiveCorrectStreak(ordered);
  const intervalDays = getFixedV1IntervalDays(streak);
  const lastDateIso = getTodayIsoInTimezone(coupleTimezone, new Date(latest.guessed_at));
  const elapsed = diffCalendarDays(lastDateIso, todayIso);
  if (Number.isNaN(elapsed)) return true;
  return elapsed >= intervalDays;
}

export interface CategoryScore {
  category: AttunementCategory;
  label: string;
  total: number;
  matched: number;
  percentage: number | null;
}

export function computeCategoryScores(
  guesses: ReadonlyArray<Pick<AttunementGuessHistoryItem, 'question_id' | 'correct'>>,
  questions: ReadonlyArray<AttunementQuestion>
): CategoryScore[] {
  const questionCategory = new Map(questions.map((q) => [q.id, q.category]));
  const stats = new Map<AttunementCategory, { total: number; matched: number }>();
  for (const cat of ATTUNEMENT_CATEGORIES) {
    stats.set(cat.key, { total: 0, matched: 0 });
  }

  for (const guess of guesses) {
    const category = questionCategory.get(guess.question_id);
    if (!category) continue;
    const bucket = stats.get(category);
    if (!bucket) continue;
    bucket.total += 1;
    if (guess.correct) bucket.matched += 1;
  }

  return ATTUNEMENT_CATEGORIES.map((cat) => {
    const entry = stats.get(cat.key) ?? { total: 0, matched: 0 };
    return {
      category: cat.key,
      label: cat.label,
      total: entry.total,
      matched: entry.matched,
      percentage: entry.total > 0 ? Math.round((entry.matched / entry.total) * 100) : null,
    };
  });
}
