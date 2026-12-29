import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Reply } from 'lucide-react';
import { triggerHaptic } from '../../lib/device/haptics';
import {
  beginSwipeGesture,
  exceededLongPressMove,
  IDLE_SWIPE_STATE,
  LONG_PRESS_DURATION_MS,
  shouldTriggerReplyOnEnd,
  SWIPE_REPLY_THRESHOLD_PX,
  updateSwipeGesture,
  type SwipeGestureState,
} from './chatGestures';

interface SwipeableMessageBubbleProps {
  mine: boolean;
  onReply: () => void;
  onLongPress: () => void;
  children: ReactNode;
}

/**
 * Native Pointer Events wrapper adding swipe-to-reply (with vertical-scroll
 * cancellation and threshold haptic) and long-press action-menu trigger.
 * All actions also remain reachable via keyboard/tap buttons in ChatScreen.
 */
export function SwipeableMessageBubble({
  mine,
  onReply,
  onLongPress,
  children,
}: SwipeableMessageBubbleProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [crossed, setCrossed] = useState(false);
  const gestureRef = useRef<SwipeGestureState>(IDLE_SWIPE_STATE);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  const resetGesture = () => {
    clearLongPress();
    gestureRef.current = IDLE_SWIPE_STATE;
    setOffsetX(0);
    setCrossed(false);
  };

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    longPressTriggeredRef.current = false;
    gestureRef.current = beginSwipeGesture(e.pointerId, e.clientX, e.clientY);
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      if (gestureRef.current.pointerId === e.pointerId && !gestureRef.current.cancelled && gestureRef.current.axis === 'undecided') {
        longPressTriggeredRef.current = true;
        triggerHaptic('medium');
        onLongPress();
      }
    }, LONG_PRESS_DURATION_MS);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const current = gestureRef.current;
    if (current.pointerId !== e.pointerId) return;

    if (exceededLongPressMove(current.startX, current.startY, e.clientX, e.clientY)) {
      clearLongPress();
    }

    const { state, justCrossedThreshold } = updateSwipeGesture(
      current,
      e.clientX,
      e.clientY,
      mine
    );
    gestureRef.current = state;

    if (state.cancelled) {
      clearLongPress();
      setOffsetX(0);
      setCrossed(false);
      return;
    }

    if (state.axis === 'horizontal') {
      clearLongPress();
      setOffsetX(state.offsetX);
      setCrossed(state.crossedThreshold);
      if (justCrossedThreshold) {
        triggerHaptic('light');
      }
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const current = gestureRef.current;
    if (current.pointerId !== e.pointerId) return;
    const shouldReply = !longPressTriggeredRef.current && shouldTriggerReplyOnEnd(current);
    resetGesture();
    if (shouldReply) {
      onReply();
    }
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (gestureRef.current.pointerId !== e.pointerId) return;
    resetGesture();
  }

  const dragProgress = Math.min(1, Math.abs(offsetX) / SWIPE_REPLY_THRESHOLD_PX);

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onContextMenu={(e) => {
        if (longPressTriggeredRef.current) e.preventDefault();
      }}
      className={`chat-swipe-wrap relative flex items-center max-w-full ${
        mine ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {dragProgress > 0.1 && (
        <span
          aria-hidden="true"
          className="chat-swipe-indicator shrink-0 mx-1"
          style={{
            opacity: dragProgress,
            transform: `scale(${crossed ? 1.08 : 0.8 + dragProgress * 0.2})`,
          }}
        >
          <Reply className="w-3.5 h-3.5" />
        </span>
      )}
      <div
        className="max-w-full"
        style={{
          transform: offsetX !== 0 ? `translateX(${offsetX}px)` : undefined,
          transition: offsetX === 0 ? 'transform 180ms var(--motion-ease-slow)' : 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
}
