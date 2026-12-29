import { describe, expect, it } from 'vitest';
import {
  beginSwipeGesture,
  exceededLongPressMove,
  LONG_PRESS_MOVE_TOLERANCE_PX,
  shouldTriggerReplyOnEnd,
  SWIPE_REPLY_MAX_PX,
  SWIPE_REPLY_THRESHOLD_PX,
  updateSwipeGesture,
} from './chatGestures';

describe('native Pointer Events swipe-to-reply & long-press math', () => {
  it('cancels cleanly when vertical scroll dominates so scrolling is never hijacked', () => {
    const start = beginSwipeGesture(1, 100, 200);
    const res = updateSwipeGesture(start, 104, 224, false);
    expect(res.state.cancelled).toBe(true);
    expect(res.state.axis).toBe('vertical');
    expect(res.state.offsetX).toBe(0);
    expect(shouldTriggerReplyOnEnd(res.state)).toBe(false);
  });

  it('clamps drag distance and fires threshold transition exactly once for incoming bubbles', () => {
    let state = beginSwipeGesture(1, 40, 100);
    let step = updateSwipeGesture(state, 65, 102, false);
    expect(step.state.axis).toBe('horizontal');
    expect(step.state.offsetX).toBe(25);
    expect(step.justCrossedThreshold).toBe(false);
    expect(shouldTriggerReplyOnEnd(step.state)).toBe(false);

    step = updateSwipeGesture(step.state, 40 + SWIPE_REPLY_THRESHOLD_PX + 2, 102, false);
    expect(step.justCrossedThreshold).toBe(true);
    expect(shouldTriggerReplyOnEnd(step.state)).toBe(true);

    // Continued drag stays clamped and does not re-fire threshold haptic.
    step = updateSwipeGesture(step.state, 200, 102, false);
    expect(step.state.offsetX).toBe(SWIPE_REPLY_MAX_PX);
    expect(step.justCrossedThreshold).toBe(false);
  });

  it('drags outgoing bubbles leftward (negative offset) and ignores wrong-direction drags', () => {
    const start = beginSwipeGesture(2, 200, 100);
    const wrong = updateSwipeGesture(start, 240, 100, true);
    expect(wrong.state.offsetX).toBe(0);
    expect(shouldTriggerReplyOnEnd(wrong.state)).toBe(false);

    const right = updateSwipeGesture(start, 200 - 60, 100, true);
    expect(right.state.offsetX).toBe(-60);
    expect(shouldTriggerReplyOnEnd(right.state)).toBe(true);
  });

  it('detects long-press movement cancellation tolerance', () => {
    expect(exceededLongPressMove(10, 10, 14, 13)).toBe(false);
    expect(exceededLongPressMove(10, 10, 10 + LONG_PRESS_MOVE_TOLERANCE_PX + 2, 10)).toBe(true);
  });
});
