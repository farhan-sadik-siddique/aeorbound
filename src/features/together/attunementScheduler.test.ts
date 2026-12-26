import { describe, expect, it } from 'vitest';
import { ATTUNEMENT_QUESTIONS } from '../../data/attunement';
import {
  FIXED_V1_INTERVAL_DAYS,
  SCHEDULER_NAME,
  computeCategoryScores,
  getFixedV1IntervalDays,
  isQuestionDueFixedV1,
} from './attunementScheduler';

describe('fixed_v1 Attunement scheduler', () => {
  it('uses the exact 1, 3, 7, 14, 30 day baseline intervals', () => {
    expect(SCHEDULER_NAME).toBe('fixed_v1');
    expect(FIXED_V1_INTERVAL_DAYS).toEqual([1, 3, 7, 14, 30]);
    expect(getFixedV1IntervalDays(0)).toBe(1);
    expect(getFixedV1IntervalDays(1)).toBe(1);
    expect(getFixedV1IntervalDays(2)).toBe(3);
    expect(getFixedV1IntervalDays(3)).toBe(7);
    expect(getFixedV1IntervalDays(4)).toBe(14);
    expect(getFixedV1IntervalDays(5)).toBe(30);
    expect(getFixedV1IntervalDays(8)).toBe(30);
  });

  it('determines due status from couple-timezone calendar days', () => {
    expect(isQuestionDueFixedV1([], '2026-12-20', 'Asia/Dhaka')).toBe(true);

    // 2 consecutive correct -> 3-day interval
    const guesses = [
      { question_id: 'aq_01', correct: true, guessed_at: '2026-12-16T10:00:00Z', round: 1 },
      { question_id: 'aq_01', correct: true, guessed_at: '2026-12-18T10:00:00Z', round: 2 },
    ];
    expect(isQuestionDueFixedV1(guesses, '2026-12-20', 'Asia/Dhaka')).toBe(false); // 2 days elapsed
    expect(isQuestionDueFixedV1(guesses, '2026-12-21', 'Asia/Dhaka')).toBe(true); // 3 days elapsed

    // Miss resets streak back to 1-day interval
    const missed = [
      ...guesses,
      { question_id: 'aq_01', correct: false, guessed_at: '2026-12-19T10:00:00Z', round: 3 },
    ];
    expect(isQuestionDueFixedV1(missed, '2026-12-20', 'Asia/Dhaka')).toBe(true);
  });

  it('computes plain percentages per category', () => {
    const scores = computeCategoryScores(
      [
        { question_id: 'aq_01', correct: true },
        { question_id: 'aq_02', correct: false },
        { question_id: 'aq_16', correct: true },
      ],
      ATTUNEMENT_QUESTIONS
    );

    const likes = scores.find((s) => s.category === 'likes');
    const habits = scores.find((s) => s.category === 'habits');
    const comfort = scores.find((s) => s.category === 'comfort');
    expect(likes?.percentage).toBe(50);
    expect(habits?.percentage).toBe(100);
    expect(comfort?.percentage).toBeNull();
  });
});
