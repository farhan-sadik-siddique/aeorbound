import type { ReactNode } from 'react';

interface FlipCardProps {
  flipped: boolean;
  back: ReactNode;
  front: ReactNode;
  className?: string;
}

/**
 * Smooth 3D Y-axis card flip used for Empire Match/Surprise draws
 * and Ransom Ludo dare reveals.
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
