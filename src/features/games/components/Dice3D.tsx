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

function clampFace(value: number | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(6, Math.round(value)));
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
    if (rolling || rollKey === undefined || value === null) return;
    setSettling(true);
    const timer = window.setTimeout(() => setSettling(false), 480);
    return () => window.clearTimeout(timer);
  }, [rollKey, value, rolling]);

  const face = clampFace(value);
  const isAnimating = rolling || settling;
  const sizeClass =
    size === 'sm' ? 'dice3d-scene-sm' : size === 'lg' ? 'dice3d-scene-lg' : '';

  const cube = (
    <span className={`dice3d-scene ${sizeClass} relative`}>
      <span className="dice3d-shadow" aria-hidden="true" />
      <span
        className={`dice3d-cube ${
          isAnimating ? 'dice3d-rolling' : `dice3d-face-${face}`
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

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || rolling}
        aria-label={ariaLabel}
        className={`dice3d-btn min-w-[44px] min-h-[44px] ${
          !disabled && !rolling ? 'dice3d-btn-ready' : ''
        }`}
      >
        {cube}
      </button>
    );
  }

  return (
    <div
      className="inline-flex items-center justify-center p-1"
      role="img"
      aria-label={ariaLabel ?? String(face)}
    >
      {cube}
    </div>
  );
}
