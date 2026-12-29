import { useEffect, useState } from 'react';

interface Dice3DProps {
  /** Exact server-returned die value (1..6), or null before first roll. */
  value: number | null;
  /** True while waiting for the roll RPC response. */
  rolling?: boolean;
  /** Incrementing trigger so landing on the same value still tumbles cleanly. */
  rollKey?: string | number;
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

const PIP_LAYOUTS: Readonly<Record<number, ReadonlyArray<readonly [number, number]>>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

/** Pure helper mapping any server roll input deterministically onto die faces 1..6. */
export function diceFaceForValue(value: number | null | undefined): 1 | 2 | 3 | 4 | 5 | 6 {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  const clamped = Math.max(1, Math.min(6, Math.round(value)));
  return clamped as 1 | 2 | 3 | 4 | 5 | 6;
}

export function diceFaceClass(value: number | null | undefined): string {
  return `dice3d-face-${diceFaceForValue(value)}`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function FacePips({ face }: { face: number }) {
  const coords = PIP_LAYOUTS[face] ?? PIP_LAYOUTS[1];
  const radius = face === 1 ? 11.5 : 8.5;
  const pipClass = face === 1 || face === 6 ? 'dice3d-pip-accent' : 'dice3d-pip';

  return (
    <svg viewBox="0 0 100 100" className="w-[82%] h-[82%]" aria-hidden="true">
      {coords.map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r={radius} className={pipClass} />
      ))}
    </svg>
  );
}

export function Dice3D({
  value,
  rolling = false,
  rollKey,
  size = 'md',
  interactive = false,
  disabled = false,
  onClick,
  ariaLabel,
}: Dice3DProps) {
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    if (rolling || rollKey === undefined || value === null || prefersReducedMotion()) return;
    setSettling(true);
    const timer = window.setTimeout(() => setSettling(false), 480);
    return () => window.clearTimeout(timer);
  }, [rollKey, value, rolling]);

  const face = diceFaceForValue(value);
  const isAnimating = (rolling || settling) && !prefersReducedMotion();
  const sizeClass =
    size === 'sm' ? 'dice3d-scene-sm' : size === 'lg' ? 'dice3d-scene-lg' : '';

  const cube = (
    <span className={`dice3d-scene ${sizeClass} relative`}>
      <span className="dice3d-shadow" aria-hidden="true" />
      <span
        className={`dice3d-cube ${
          isAnimating ? 'dice3d-rolling' : diceFaceClass(face)
        }`}
      >
        <span className="dice3d-face dice3d-f1">
          <FacePips face={1} />
        </span>
        <span className="dice3d-face dice3d-f2">
          <FacePips face={2} />
        </span>
        <span className="dice3d-face dice3d-f3">
          <FacePips face={3} />
        </span>
        <span className="dice3d-face dice3d-f4">
          <FacePips face={4} />
        </span>
        <span className="dice3d-face dice3d-f5">
          <FacePips face={5} />
        </span>
        <span className="dice3d-face dice3d-f6">
          <FacePips face={6} />
        </span>
      </span>
    </span>
  );

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || rolling}
        aria-label={ariaLabel ?? String(face)}
        className={`dice3d-btn ${!disabled && !rolling ? 'dice3d-btn-ready' : ''}`}
      >
        {cube}
      </button>
    );
  }

  return (
    <span role="img" aria-label={ariaLabel ?? String(face)} className="inline-flex">
      {cube}
    </span>
  );
}
