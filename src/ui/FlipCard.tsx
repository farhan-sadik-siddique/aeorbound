import type { ReactNode } from 'react';
import './flipCard.css';

interface FlipCardProps {
  flipped: boolean;
  back: ReactNode;
  front: ReactNode;
  className?: string;
}

/**
 * Shared CSS 3D Y-axis card flip used across games and Together decks.
 * Falls back to a clean crossfade under prefers-reduced-motion.
 */
export function FlipCard({ flipped, back, front, className = '' }: FlipCardProps) {
  return (
    <div className={`flipcard-perspective ${className}`}>
      <div className={`flipcard-inner ${flipped ? 'is-flipped' : ''}`}>
        <div
          className="flipcard-face flipcard-back flipcard-back-pattern"
          aria-hidden={flipped}
        >
          {back}
        </div>
        <div
          className="flipcard-face flipcard-front"
          aria-hidden={!flipped}
        >
          {front}
        </div>
      </div>
    </div>
  );
}
