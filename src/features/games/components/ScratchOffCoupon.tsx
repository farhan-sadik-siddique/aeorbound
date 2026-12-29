import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Gift, Trophy } from 'lucide-react';
import { useI18n } from '../../../i18n';
import { playGameSound } from '../lib/soundEngine';

interface ScratchOffCouponProps {
  title: string;
  description?: string | null;
  claimed: boolean;
  canClaim: boolean;
  busy?: boolean;
  onClaim: () => void;
  /** Automatically fire a subtle confetti celebration when first mounted for a winner. */
  celebrateOnMount?: boolean;
}

export const SCRATCH_REVEAL_THRESHOLD = 0.5;

/**
 * Pure helper computing the fraction of cleared (transparent) pixels from RGBA canvas image data.
 * Strides by pixelStep pixels so large mobile canvases stay snappy.
 */
export function computeScratchFraction(
  rgbaData: ArrayLike<number>,
  alphaCutoff = 64,
  pixelStep = 4
): number {
  const step = Math.max(4, pixelStep * 4);
  let cleared = 0;
  let total = 0;
  for (let i = 3; i < rgbaData.length; i += step) {
    total += 1;
    if (rgbaData[i] < alphaCutoff) cleared += 1;
  }
  return total > 0 ? cleared / total : 0;
}

export function shouldAutoRevealScratch(fraction: number): boolean {
  return fraction >= SCRATCH_REVEAL_THRESHOLD;
}

async function fireThemeConfetti(sourceEl: HTMLElement | null): Promise<void> {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const confettiModule = await import('canvas-confetti');
    const confetti = confettiModule.default;
    const host = sourceEl ?? document.documentElement;
    const styles = window.getComputedStyle(host);
    const colors = [
      styles.getPropertyValue('--game-confetti-1').trim(),
      styles.getPropertyValue('--game-confetti-2').trim(),
      styles.getPropertyValue('--game-confetti-3').trim(),
      styles.getPropertyValue('--game-confetti-4').trim(),
      styles.getPropertyValue('--game-confetti-5').trim(),
    ].filter(Boolean);

    confetti({
      particleCount: 70,
      spread: 68,
      origin: { y: 0.62 },
      colors: colors.length > 0 ? colors : undefined,
      disableForReducedMotion: true,
    });
  } catch {
    // Ignore confetti loading errors silently.
  }
}

export function ScratchOffCoupon({
  title,
  description,
  claimed,
  canClaim,
  busy = false,
  onClaim,
  celebrateOnMount = false,
}: ScratchOffCouponProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const celebratedRef = useRef(false);
  const [revealed, setRevealed] = useState(claimed);

  const paintFoil = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = window.getComputedStyle(container);
    const stopA = styles.getPropertyValue('--game-foil-a').trim();
    const stopB = styles.getPropertyValue('--game-foil-b').trim();
    const stopC = styles.getPropertyValue('--game-foil-c').trim();
    const ink = styles.getPropertyValue('--game-foil-ink').trim();

    const grad = ctx.createLinearGradient(0, 0, rect.width, rect.height);
    grad.addColorStop(0, stopA || 'currentColor');
    grad.addColorStop(0.5, stopC || stopA || 'currentColor');
    grad.addColorStop(1, stopB || stopA || 'currentColor');

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = ink || 'currentColor';
    ctx.lineWidth = 1;
    for (let x = -rect.height; x < rect.width + rect.height; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + rect.height * 0.75, rect.height);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.92;
    ctx.fillStyle = ink || 'currentColor';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t('games.scratchHint'), rect.width / 2, rect.height / 2);
  }, [t]);

  useEffect(() => {
    if (claimed) {
      setRevealed(true);
      return;
    }
    paintFoil();
    const handleResize = () => {
      if (!revealed) paintFoil();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [claimed, paintFoil, revealed]);

  useEffect(() => {
    if (celebrateOnMount && !celebratedRef.current) {
      celebratedRef.current = true;
      playGameSound('win');
      void fireThemeConfetti(containerRef.current);
    }
  }, [celebrateOnMount]);

  const completeReveal = useCallback(() => {
    if (revealed) return;
    setRevealed(true);
    playGameSound('hit');
    void fireThemeConfetti(containerRef.current);
  }, [revealed]);

  const measureScratchedRatio = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    try {
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;
      return computeScratchFraction(data, 64, 4);
    } catch {
      return 0;
    }
  }, []);

  const scratchAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || revealed) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 34;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      const prev = lastPointRef.current;
      if (prev) {
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.arc(x, y, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      lastPointRef.current = { x, y };

      if (shouldAutoRevealScratch(measureScratchedRatio())) {
        completeReveal();
      }
    },
    [completeReveal, measureScratchedRatio, revealed]
  );

  return (
    <div className="space-y-2.5">
      <div
        ref={containerRef}
        className="scratch-coupon-shell select-none"
        aria-live="polite"
      >
        <div className="p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs text-accent">
            <Trophy className="w-4 h-4 shrink-0" />
            <span className="font-medium break-words">{t('games.couponTitleLabel')}</span>
          </div>
          <p className="font-display text-xl font-semibold text-fg break-words">
            {title}
          </p>
          {description && (
            <p className="text-xs text-muted break-words">{description}</p>
          )}
          <div className="scratch-coupon-perforation pt-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-muted break-words">{t('games.stakedRewardLabel')}</span>
            {claimed ? (
              <span className="text-accent font-medium flex items-center gap-1 break-words">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{t('games.rewardClaimed')}</span>
              </span>
            ) : null}
          </div>
        </div>

        {!claimed && (
          <canvas
            ref={canvasRef}
            className={`scratch-foil-canvas ${revealed ? 'is-revealed' : ''}`}
            aria-hidden="true"
            onPointerDown={(e) => {
              drawingRef.current = true;
              lastPointRef.current = null;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!drawingRef.current) return;
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              drawingRef.current = false;
              lastPointRef.current = null;
            }}
            onPointerCancel={() => {
              drawingRef.current = false;
              lastPointRef.current = null;
            }}
          />
        )}
      </div>

      {!claimed && !revealed && (
        <button
          type="button"
          onClick={completeReveal}
          className="w-full min-h-[44px] rounded-xl bg-raised border border-accent text-xs font-medium text-fg flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
        >
          <Gift className="w-4 h-4 text-accent shrink-0" />
          <span className="break-words">{t('games.scratchRevealButton')}</span>
        </button>
      )}

      {!claimed && revealed && canClaim && (
        <button
          type="button"
          disabled={busy}
          onClick={onClaim}
          className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          <Gift className="w-4 h-4 shrink-0" />
          <span className="break-words">{t('games.claimReward')}</span>
        </button>
      )}
    </div>
  );
}
