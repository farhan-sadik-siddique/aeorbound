import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  PULSE_SCALE_MAX,
  PULSE_SCALE_MIN,
  PULSE_SCALE_VALUES,
  getPulseLabel,
  type PulseScore,
} from '../lib/pulseScale';

interface ScaleTenControlProps {
  label: string;
  icon?: ReactNode;
  value: PulseScore;
  onChange: (value: PulseScore) => void;
}

export function ScaleTenControl({
  label,
  icon,
  value,
  onChange,
}: ScaleTenControlProps) {
  const labelId = useId();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const wordLabel = getPulseLabel(value);

  function selectAndFocus(nextValue: PulseScore) {
    onChange(nextValue);
    buttonRefs.current[nextValue - 1]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: PulseScore) {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp': {
        event.preventDefault();
        const next = current >= PULSE_SCALE_MAX ? PULSE_SCALE_MIN : ((current + 1) as PulseScore);
        selectAndFocus(next);
        break;
      }
      case 'ArrowLeft':
      case 'ArrowDown': {
        event.preventDefault();
        const prev = current <= PULSE_SCALE_MIN ? PULSE_SCALE_MAX : ((current - 1) as PulseScore);
        selectAndFocus(prev);
        break;
      }
      case 'Home': {
        event.preventDefault();
        selectAndFocus(PULSE_SCALE_MIN);
        break;
      }
      case 'End': {
        event.preventDefault();
        selectAndFocus(PULSE_SCALE_MAX);
        break;
      }
      default:
        break;
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span
          id={labelId}
          className="text-xs text-muted flex items-center gap-1.5"
        >
          {icon}
          {label}
        </span>
        <div className="flex items-baseline gap-2">
          <span className="text-xs text-muted">{wordLabel}</span>
          <span className="font-display text-3xl leading-none font-semibold text-fg tabular-nums">
            {value}
          </span>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="grid grid-cols-10 gap-0.5 sm:gap-1"
      >
        {PULSE_SCALE_VALUES.map((step, index) => {
          const selected = step === value;
          return (
            <button
              key={step}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${label} ${step} of 10, ${getPulseLabel(step)}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(step)}
              onKeyDown={(event) => handleKeyDown(event, step)}
              className={`min-w-[28px] min-h-[44px] w-full rounded-lg border text-xs font-semibold tabular-nums flex items-center justify-center transition duration-[var(--duration-fast)] ease-slow cursor-pointer ${
                selected
                  ? 'bg-accent text-on-accent border-accent'
                  : 'bg-raised text-fg border-line hover:border-accent'
              }`}
            >
              {step}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted">
        <span>Low</span>
        <span>High</span>
      </div>
    </div>
  );
}
