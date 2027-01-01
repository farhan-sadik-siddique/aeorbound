export const SWIPE_REPLY_MAX_PX = 72;
export const SWIPE_REPLY_THRESHOLD_PX = 48;
export const SWIPE_CANCEL_VERTICAL_PX = 10;
export const SWIPE_HORIZONTAL_LOCK_RATIO = 1.15;
export const LONG_PRESS_DURATION_MS = 480;
export const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

export type SwipeAxis = 'undecided' | 'horizontal' | 'vertical';

export interface SwipeGestureState {
  pointerId: number | null;
  startX: number;
  startY: number;
  axis: SwipeAxis;
  offsetX: number;
  crossedThreshold: boolean;
  cancelled: boolean;
}

export const IDLE_SWIPE_STATE: SwipeGestureState = {
  pointerId: null,
  startX: 0,
  startY: 0,
  axis: 'undecided',
  offsetX: 0,
  crossedThreshold: false,
  cancelled: false,
};

export function beginSwipeGesture(pointerId: number, x: number, y: number): SwipeGestureState {
  return {
    pointerId,
    startX: x,
    startY: y,
    axis: 'undecided',
    offsetX: 0,
    crossedThreshold: false,
    cancelled: false,
  };
}

/**
 * Pure update step for native Pointer Events swipe-to-reply.
 * - Cancels immediately when vertical scroll dominates so scrolling is never hijacked.
 * - Drags inward toward the center: incoming bubbles swipe right (+X), outgoing bubbles swipe left (-X).
 * - Clamps displacement to [0, SWIPE_REPLY_MAX_PX] magnitude.
 */
export function updateSwipeGesture(
  state: SwipeGestureState,
  x: number,
  y: number,
  mine: boolean
): { state: SwipeGestureState; justCrossedThreshold: boolean } {
  if (state.pointerId === null || state.cancelled) {
    return { state, justCrossedThreshold: false };
  }

  const dx = x - state.startX;
  const dy = y - state.startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  let axis = state.axis;
  if (axis === 'undecided') {
    if (absY >= SWIPE_CANCEL_VERTICAL_PX && absY >= absX * SWIPE_HORIZONTAL_LOCK_RATIO) {
      return {
        state: { ...state, axis: 'vertical', cancelled: true, offsetX: 0 },
        justCrossedThreshold: false,
      };
    }
    if (absX >= 8 && absX > absY * SWIPE_HORIZONTAL_LOCK_RATIO) {
      axis = 'horizontal';
    } else {
      return { state, justCrossedThreshold: false };
    }
  }

  if (axis !== 'horizontal') {
    return { state, justCrossedThreshold: false };
  }

  // Incoming bubbles drag right (+), outgoing bubbles drag left (-).
  const directional = mine ? -dx : dx;
  const clampedMag = Math.max(0, Math.min(SWIPE_REPLY_MAX_PX, directional));
  const offsetX = clampedMag === 0 ? 0 : mine ? -clampedMag : clampedMag;
  const crossed = clampedMag >= SWIPE_REPLY_THRESHOLD_PX;
  const justCrossedThreshold = crossed && !state.crossedThreshold;

  return {
    state: {
      ...state,
      axis,
      offsetX,
      crossedThreshold: crossed,
    },
    justCrossedThreshold,
  };
}

export function shouldTriggerReplyOnEnd(state: SwipeGestureState): boolean {
  return (
    state.pointerId !== null &&
    !state.cancelled &&
    state.axis === 'horizontal' &&
    Math.abs(state.offsetX) >= SWIPE_REPLY_THRESHOLD_PX
  );
}

export function exceededLongPressMove(
  startX: number,
  startY: number,
  x: number,
  y: number
): boolean {
  const dx = x - startX;
  const dy = y - startY;
  return Math.hypot(dx, dy) > LONG_PRESS_MOVE_TOLERANCE_PX;
}
