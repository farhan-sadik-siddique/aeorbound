import { useEffect, useRef, useState } from 'react';
import { Plus, RotateCw, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  isGamesMuted,
  playGameSound,
  subscribeGamesMuted,
  toggleGamesMuted,
} from '../../lib/soundEngine';
import {
  SPINNER_COPY,
  SPINNER_PRESET_PACKS,
  pickSpinnerText,
  type SpinnerPackId,
} from './dateSpinnerData';
import './dateSpinner.css';

interface DateSpinnerModalProps {
  onClose: () => void;
  initialPack?: SpinnerPackId;
}

const MAX_SLICES = 12;
const SPIN_DURATION_MS = 4000;
const WHEEL_SLICE_COLORS = [
  'var(--wheel-s1)',
  'var(--wheel-s2)',
  'var(--wheel-s3)',
  'var(--wheel-s4)',
  'var(--wheel-s5)',
  'var(--wheel-s6)',
] as const;

function randomUnit(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

/**
 * Lightweight, self-contained SVG Date-Night & Tie-Breaker spinner wheel.
 * Lazy-loaded with zero external wheel libraries; uses CSS cubic-bezier easing,
 * synchronized pointer bounce ticks, and optional Web Audio feedback.
 */
export function DateSpinnerModal({ onClose, initialPack = 'dinner' }: DateSpinnerModalProps) {
  const { language } = useI18n();
  const [packId, setPackId] = useState<SpinnerPackId>(initialPack);
  const [slices, setSlices] = useState<string[]>(() => {
    const pack = SPINNER_PRESET_PACKS.find((p) => p.id === initialPack) ?? SPINNER_PRESET_PACKS[0];
    return pack.items.map((item) => pickSpinnerText(item, language));
  });
  const [customInput, setCustomInput] = useState('');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [pointerTick, setPointerTick] = useState(0);
  const [muted, setMuted] = useState<boolean>(() => isGamesMuted());

  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const lastSliceCrossedRef = useRef<number>(-1);

  useEffect(() => subscribeGamesMuted(setMuted), []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, [onClose]);

  function selectPack(nextPackId: SpinnerPackId) {
    if (spinning) return;
    const pack = SPINNER_PRESET_PACKS.find((p) => p.id === nextPackId);
    if (!pack) return;
    setPackId(nextPackId);
    setSlices(pack.items.map((item) => pickSpinnerText(item, language)));
    setWinner(null);
    playGameSound('step');
  }

  function handleAddSlice(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = customInput.trim();
    if (!cleaned || slices.length >= MAX_SLICES || spinning) return;
    setSlices((prev) => [...prev, cleaned.slice(0, 32)]);
    setCustomInput('');
    setWinner(null);
    playGameSound('step');
  }

  function handleRemoveSlice(index: number) {
    if (spinning || slices.length <= 2) return;
    setSlices((prev) => prev.filter((_, idx) => idx !== index));
    setWinner(null);
  }

  function startTickLoop(startAngle: number, targetAngle: number, sliceCount: number) {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    const sliceAngle = 360 / sliceCount;
    const totalDelta = targetAngle - startAngle;
    const startMs = performance.now();
    lastSliceCrossedRef.current = Math.floor(startAngle / sliceAngle);

    // Approximate ease-out curve closely aligned with cubic-bezier(0.14, 0.86, 0.18, 1)
    const tick = (nowMs: number) => {
      const t = Math.min(1, (nowMs - startMs) / SPIN_DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3.6);
      const currentDeg = startAngle + totalDelta * eased;
      const crossed = Math.floor(currentDeg / sliceAngle);
      if (crossed > lastSliceCrossedRef.current) {
        lastSliceCrossedRef.current = crossed;
        setPointerTick((n) => n + 1);
        playGameSound('wheelTick');
      }
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  function spinWheel(pool: string[] = slices) {
    if (spinning || pool.length < 2) return;
    setSpinning(true);
    setWinner(null);

    const sliceAngle = 360 / pool.length;
    const chosenIndex = Math.floor(randomUnit() * pool.length);
    const jitter = (randomUnit() - 0.5) * (sliceAngle * 0.58);
    const targetSliceCenter = chosenIndex * sliceAngle + sliceAngle / 2 + jitter;
    const currentMod = ((rotation % 360) + 360) % 360;
    const extraSpins = (5 + Math.floor(randomUnit() * 2)) * 360;
    const alignDelta = (360 - currentMod + (360 - targetSliceCenter)) % 360;
    const nextRotation = rotation + extraSpins + alignDelta;

    startTickLoop(rotation, nextRotation, pool.length);
    setRotation(nextRotation);

    if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setSpinning(false);
      setWinner(pool[chosenIndex]);
      playGameSound('win');
    }, SPIN_DURATION_MS + 60);
  }

  function handleRemoveWinnerAndRespin() {
    if (!winner || slices.length <= 2 || spinning) return;
    const idx = slices.indexOf(winner);
    const nextPool = idx >= 0 ? slices.filter((_, i) => i !== idx) : slices;
    if (nextPool.length < 2) return;
    setSlices(nextPool);
    setWinner(null);
    window.setTimeout(() => spinWheel(nextPool), 60);
  }

  const sliceAngle = 360 / Math.max(1, slices.length);
  const cx = 140;
  const cy = 140;
  const r = 132;

  return (
    <div
      className="spinner-backdrop spinner-theme"
      role="dialog"
      aria-modal="true"
      aria-label={pickSpinnerText(SPINNER_COPY.title, language)}
      onClick={(e) => {
        if (e.target === e.currentTarget && !spinning) onClose();
      }}
    >
      <div className="spinner-sheet p-4 sm:p-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-2xl font-semibold text-fg break-words">
              {pickSpinnerText(SPINNER_COPY.title, language)}
            </h2>
            <p className="text-xs text-muted break-words">
              {pickSpinnerText(SPINNER_COPY.subtitle, language)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMuted(toggleGamesMuted())}
              aria-pressed={muted}
              aria-label={pickSpinnerText(
                muted ? SPINNER_COPY.soundUnmuteAria : SPINNER_COPY.soundMuteAria,
                language
              )}
              className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer tactile-press ${
                muted
                  ? 'bg-raised border-line text-muted hover:text-fg'
                  : 'bg-raised border-accent text-accent'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={pickSpinnerText(SPINNER_COPY.closeAria, language)}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-raised border border-line text-muted hover:text-fg flex items-center justify-center cursor-pointer tactile-press"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preset Packs */}
        <div className="flex flex-wrap gap-1.5">
          {SPINNER_PRESET_PACKS.map((pack) => {
            const active = pack.id === packId;
            return (
              <button
                key={pack.id}
                type="button"
                disabled={spinning}
                onClick={() => selectPack(pack.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer tactile-press disabled:opacity-50 ${
                  active
                    ? 'bg-accent text-on-accent border-accent'
                    : 'bg-raised text-muted border-line hover:text-fg hover:border-accent'
                }`}
              >
                {pickSpinnerText(pack.label, language)}
              </button>
            );
          })}
        </div>

        {/* Wheel Stage */}
        <div className="spinner-stage">
          <div
            key={pointerTick}
            className={`spinner-pointer-wrap ${pointerTick > 0 ? 'spinner-pointer-tick' : ''}`}
            aria-hidden="true"
          >
            <svg width="30" height="32" viewBox="0 0 30 32" fill="none">
              <path
                d="M15 30L3 7.5C2.1 5.8 3.3 3.8 5.2 3.8H24.8C26.7 3.8 27.9 5.8 27 7.5L15 30Z"
                fill="var(--wheel-pointer)"
                stroke="var(--page)"
                strokeWidth="2"
              />
              <circle cx="15" cy="9.5" r="3" fill="var(--page)" />
            </svg>
          </div>

          <div className="spinner-wheel-frame">
            <svg
              viewBox="0 0 280 280"
              className="spinner-wheel-svg"
              aria-label={pickSpinnerText(SPINNER_COPY.title, language)}
            >
              <g
                className={`spinner-rotor ${spinning ? 'spinner-rotor-spinning' : ''}`}
                style={{ transform: `rotate(${rotation}deg)` }}
              >
                {slices.map((label, i) => {
                  const startRad = ((i * sliceAngle - 90) * Math.PI) / 180;
                  const endRad = (((i + 1) * sliceAngle - 90) * Math.PI) / 180;
                  const x1 = cx + r * Math.cos(startRad);
                  const y1 = cy + r * Math.sin(startRad);
                  const x2 = cx + r * Math.cos(endRad);
                  const y2 = cy + r * Math.sin(endRad);
                  const largeArc = sliceAngle > 180 ? 1 : 0;
                  const midAngle = i * sliceAngle + sliceAngle / 2 - 90;
                  const textRad = (midAngle * Math.PI) / 180;
                  const tx = cx + r * 0.62 * Math.cos(textRad);
                  const ty = cy + r * 0.62 * Math.sin(textRad);
                  const shortLabel = label.length > 15 ? `${label.slice(0, 14)}...` : label;

                  return (
                    <g key={`${label}-${i}`}>
                      <path
                        d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
                        fill={WHEEL_SLICE_COLORS[i % WHEEL_SLICE_COLORS.length]}
                        stroke="var(--wheel-rim)"
                        strokeOpacity="0.45"
                        strokeWidth="1.25"
                      />
                      <text
                        x={tx}
                        y={ty}
                        fill="var(--wheel-ink)"
                        fontSize={slices.length > 8 ? '8.5' : '9.5'}
                        fontWeight="600"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${midAngle + 90}, ${tx}, ${ty})`}
                      >
                        {shortLabel}
                      </text>
                    </g>
                  );
                })}
                {/* Rim pegs */}
                {slices.map((_, i) => {
                  const pegRad = ((i * sliceAngle - 90) * Math.PI) / 180;
                  const px = cx + (r - 4) * Math.cos(pegRad);
                  const py = cy + (r - 4) * Math.sin(pegRad);
                  return (
                    <circle
                      key={`peg-${i}`}
                      cx={px}
                      cy={py}
                      r="2.4"
                      fill="var(--wheel-rim)"
                      opacity="0.9"
                    />
                  );
                })}
                <circle
                  cx={cx}
                  cy={cy}
                  r="20"
                  fill="var(--page)"
                  stroke="var(--wheel-rim)"
                  strokeWidth="2.5"
                />
                <circle cx={cx} cy={cy} r="6" fill="var(--wheel-pointer)" />
              </g>
            </svg>
          </div>
        </div>

        {/* Result Reveal Card */}
        {winner ? (
          <div className="spinner-result-card rounded-2xl p-4 text-center space-y-3" role="status">
            <div className="space-y-0.5">
              <p className="text-[11px] uppercase tracking-[0.16em] text-accent">
                {pickSpinnerText(SPINNER_COPY.resultLabel, language)}
              </p>
              <p className="font-display text-2xl font-semibold text-fg break-words">
                {winner}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 justify-center">
              <button
                type="button"
                onClick={() => spinWheel()}
                className="min-h-[42px] px-4 py-2 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{pickSpinnerText(SPINNER_COPY.spinAgain, language)}</span>
              </button>
              {slices.length > 2 && (
                <button
                  type="button"
                  onClick={handleRemoveWinnerAndRespin}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl btn-secondary text-xs font-medium cursor-pointer"
                >
                  {pickSpinnerText(SPINNER_COPY.removeWinner, language)}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-surface border border-line text-xs text-muted hover:text-fg cursor-pointer tactile-press"
              >
                {pickSpinnerText(SPINNER_COPY.done, language)}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={spinning || slices.length < 2}
            onClick={() => spinWheel()}
            className="w-full min-h-[46px] btn-primary rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
          >
            <RotateCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>
              {pickSpinnerText(
                spinning ? SPINNER_COPY.spinning : SPINNER_COPY.spinButton,
                language
              )}
            </span>
          </button>
        )}

        {/* Custom Slice Editor */}
        <div className="pt-2 border-t border-line space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
            <span>
              {pickSpinnerText(SPINNER_COPY.sliceCountHint, language, {
                count: slices.length,
                max: MAX_SLICES,
              })}
            </span>
            {slices.length <= 2 && (
              <span className="text-accent">
                {pickSpinnerText(SPINNER_COPY.minSlicesHint, language)}
              </span>
            )}
          </div>

          <form onSubmit={handleAddSlice} className="flex gap-2">
            <input
              type="text"
              maxLength={32}
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              disabled={spinning || slices.length >= MAX_SLICES}
              placeholder={pickSpinnerText(SPINNER_COPY.addPlaceholder, language)}
              className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={spinning || slices.length >= MAX_SLICES || !customInput.trim()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl btn-secondary text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{pickSpinnerText(SPINNER_COPY.addButton, language)}</span>
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {slices.map((label, idx) => (
              <span
                key={`${label}-${idx}`}
                className="spinner-slice-chip inline-flex items-center gap-1 text-xs pl-2.5 pr-1 min-h-[34px] rounded-full"
              >
                <span className="break-words">{label}</span>
                <button
                  type="button"
                  disabled={spinning || slices.length <= 2}
                  onClick={() => handleRemoveSlice(idx)}
                  aria-label={pickSpinnerText(SPINNER_COPY.removeSliceAria, language, { label })}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-muted hover:text-fg disabled:opacity-35 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
