import { useCallback, useEffect, useRef, useState } from 'react';

export const STICK_BOTTOM_THRESHOLD_PX = 160;

export function computeDistanceFromBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number
): number {
  return Math.max(0, scrollHeight - scrollTop - clientHeight);
}

export function nextUnreadWhileScrolled(
  prevCount: number,
  nextCount: number,
  prevUnread: number,
  isAtBottom: boolean
): number {
  if (isAtBottom) return 0;
  if (nextCount > prevCount) {
    return prevUnread + (nextCount - prevCount);
  }
  return prevUnread;
}

/**
 * Single lightweight bottom-anchored scroll controller for ephemeral chat threads.
 * Avoids stacking scroll libraries and works cleanly on iOS Safari.
 */
export function useStickToBottom(itemCount: number, loading: boolean) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  const didInitialScrollRef = useRef(false);
  const prevCountRef = useRef(itemCount);
  const isAtBottomRef = useRef(true);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isAtBottomRef.current = true;
    setIsAtBottom(true);
    setUnreadCount(0);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = computeDistanceFromBottom(el.scrollHeight, el.scrollTop, el.clientHeight);
    const atBottom = distance <= STICK_BOTTOM_THRESHOLD_PX;
    isAtBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
    if (atBottom) {
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    if (!didInitialScrollRef.current && !loading) {
      didInitialScrollRef.current = true;
      prevCountRef.current = itemCount;
      requestAnimationFrame(() => scrollToBottom('auto'));
      return;
    }

    const prevCount = prevCountRef.current;
    prevCountRef.current = itemCount;
    if (itemCount <= prevCount) return;

    const el = scrollRef.current;
    if (!el) return;
    const distance = computeDistanceFromBottom(el.scrollHeight, el.scrollTop, el.clientHeight);
    const shouldStick = distance <= STICK_BOTTOM_THRESHOLD_PX + 60 || isAtBottomRef.current;
    if (shouldStick) {
      requestAnimationFrame(() => scrollToBottom('smooth'));
    } else {
      setUnreadCount((prev) => nextUnreadWhileScrolled(prevCount, itemCount, prev, false));
    }
  }, [itemCount, loading, scrollToBottom]);

  return {
    scrollRef,
    isAtBottom,
    unreadCount,
    handleScroll,
    scrollToBottom,
  };
}
