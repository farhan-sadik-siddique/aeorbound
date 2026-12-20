import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../Button';

export interface MonthGridCellData {
  /** Short non-colour marker codes rendered as text (e.g., "P", "E", "S", "*"). */
  markers?: ReadonlyArray<string>;
  /** Optional concise metric text (e.g., "M7 E6"). */
  metricLabel?: string;
  /** Accessible full description announced by screen readers. */
  ariaLabel: string;
  /** Optional visual emphasis (never carries meaning alone). */
  highlighted?: boolean;
  /** Optional subtle dashed border for estimates. */
  estimated?: boolean;
}

export interface MonthGridProps {
  /** Currently viewed month in YYYY-MM format. */
  monthIso: string;
  onChangeMonth: (nextMonthIso: string) => void;
  /** Currently selected date in YYYY-MM-DD format. */
  selectedDateIso: string;
  onSelectDate: (dateIso: string) => void;
  cellsByDate: Record<string, MonthGridCellData>;
  ariaLabel: string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseYearMonth(monthIso: string): { year: number; month: number } {
  const [y, m] = monthIso.split('-').map(Number);
  return {
    year: Number.isFinite(y) ? y : 2026,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1,
  };
}

function shiftMonth(monthIso: string, delta: number): string {
  const { year, month } = parseYearMonth(monthIso);
  const total = year * 12 + (month - 1) + delta;
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12 + 1;
  return `${String(nextY).padStart(4, '0')}-${String(nextM).padStart(2, '0')}`;
}

function toIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function MonthGrid({
  monthIso,
  onChangeMonth,
  selectedDateIso,
  onSelectDate,
  cellsByDate,
  ariaLabel,
}: MonthGridProps) {
  const { year, month } = parseYearMonth(monthIso);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  const [focusedDay, setFocusedDay] = useState<number>(() => {
    if (selectedDateIso.startsWith(monthIso)) {
      return Number(selectedDateIso.slice(8, 10)) || 1;
    }
    return 1;
  });

  const buttonRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());

  const clampedFocus = Math.max(1, Math.min(daysInMonth, focusedDay));

  function moveFocus(nextDay: number) {
    const clamped = Math.max(1, Math.min(daysInMonth, nextDay));
    setFocusedDay(clamped);
    buttonRefs.current.get(clamped)?.focus();
  }

  function handleKeyDown(day: number, e: React.KeyboardEvent<HTMLButtonElement>) {
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        moveFocus(day - 1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        moveFocus(day + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveFocus(day - 7);
        break;
      case 'ArrowDown':
        e.preventDefault();
        moveFocus(day + 7);
        break;
      case 'Home': {
        e.preventDefault();
        const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
        moveFocus(day - dow);
        break;
      }
      case 'End': {
        e.preventDefault();
        const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
        moveFocus(day + (6 - dow));
        break;
      }
      default:
        break;
    }
  }

  const weeks: Array<Array<number | null>> = [];
  let currentWeek: Array<number | null> = Array.from({ length: firstDow }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    currentWeek.push(d);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) currentWeek.push(null);
    weeks.push(currentWeek);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          aria-label="Previous month"
          onClick={() => onChangeMonth(shiftMonth(monthIso, -1))}
          className="min-w-[44px] px-2"
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <p className="font-display text-xl text-fg tabular-nums">
          {MONTH_NAMES[month - 1]} {year}
        </p>
        <Button
          variant="ghost"
          aria-label="Next month"
          onClick={() => onChangeMonth(shiftMonth(monthIso, 1))}
          className="min-w-[44px] px-2"
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      <table role="grid" aria-label={ariaLabel} className="w-full border-collapse table-fixed">
        <thead>
          <tr role="row">
            {WEEKDAYS.map((wd) => (
              <th
                key={wd}
                scope="col"
                className="text-[11px] font-medium text-muted py-1.5 text-center"
              >
                {wd}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, wIdx) => (
            <tr key={wIdx} role="row">
              {week.map((day, dIdx) => {
                if (day === null) {
                  return <td key={`empty-${dIdx}`} role="gridcell" className="p-0.5" />;
                }
                const iso = toIso(year, month, day);
                const cell = cellsByDate[iso];
                const isSelected = iso === selectedDateIso;
                const markers = cell?.markers ?? [];
                const borderClass = isSelected
                  ? 'border-accent bg-accent text-on-accent'
                  : cell?.estimated
                    ? 'border-dashed border-accent bg-raised text-fg'
                    : cell?.highlighted
                      ? 'border-accent-alt bg-raised text-fg'
                      : 'border-line bg-surface text-fg hover:border-accent';

                return (
                  <td key={iso} role="gridcell" className="p-0.5">
                    <button
                      ref={(el) => {
                        buttonRefs.current.set(day, el);
                      }}
                      type="button"
                      tabIndex={day === clampedFocus ? 0 : -1}
                      aria-selected={isSelected}
                      aria-label={cell?.ariaLabel ?? iso}
                      onClick={() => {
                        setFocusedDay(day);
                        onSelectDate(iso);
                      }}
                      onKeyDown={(e) => handleKeyDown(day, e)}
                      className={`w-full min-h-[44px] rounded-lg border px-0.5 py-1 flex flex-col items-center justify-center gap-0.5 transition duration-[var(--duration-fast)] ease-slow focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer ${borderClass}`}
                    >
                      <span className="text-[11px] font-semibold leading-none tabular-nums">
                        {day}
                      </span>
                      {markers.length > 0 && (
                        <span
                          className={`text-[9px] leading-none tracking-tight ${
                            isSelected ? 'text-on-accent' : 'text-accent'
                          }`}
                        >
                          {markers.slice(0, 3).join('')}
                        </span>
                      )}
                      {cell?.metricLabel && (
                        <span
                          className={`text-[9px] leading-none tabular-nums ${
                            isSelected ? 'text-on-accent' : 'text-muted'
                          }`}
                        >
                          {cell.metricLabel}
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
