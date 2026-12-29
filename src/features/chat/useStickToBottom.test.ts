import { describe, expect, it } from 'vitest';
import {
  computeDistanceFromBottom,
  nextUnreadWhileScrolled,
  STICK_BOTTOM_THRESHOLD_PX,
} from './useStickToBottom';

describe('useStickToBottom pure helpers', () => {
  it('computes clamped distance from bottom', () => {
    expect(computeDistanceFromBottom(1000, 600, 400)).toBe(0);
    expect(computeDistanceFromBottom(1000, 200, 400)).toBe(400);
    expect(computeDistanceFromBottom(1000, 900, 400)).toBe(0);
    expect(STICK_BOTTOM_THRESHOLD_PX).toBeGreaterThan(0);
  });

  it('tracks unread count only while scrolled away from bottom', () => {
    expect(nextUnreadWhileScrolled(3, 5, 0, true)).toBe(0);
    expect(nextUnreadWhileScrolled(3, 5, 0, false)).toBe(2);
    expect(nextUnreadWhileScrolled(5, 6, 2, false)).toBe(3);
    expect(nextUnreadWhileScrolled(6, 4, 3, false)).toBe(3);
  });
});
