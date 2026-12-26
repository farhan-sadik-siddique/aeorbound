import { X } from 'lucide-react';
import { SIGNAL_PRESETS } from '../data/prompts';
import { SignalIcon } from '../ui/SignalIcon';
import type { SparkEvent } from '../types';

interface SignalTakeoverOverlayProps {
  spark: SparkEvent;
  partnerName: string;
  careTips: string[];
  onDismiss: () => void;
}

export function SignalTakeoverOverlay({
  spark,
  partnerName,
  careTips,
  onDismiss,
}: SignalTakeoverOverlayProps) {
  const preset = SIGNAL_PRESETS.find((p) => p.key === spark.spark_key);

  return (
    <div className="fixed inset-0 z-50 bg-page/95 flex items-center justify-center p-6 animate-fade-in">
      <div className="w-full max-w-md surface-card rounded-2xl p-7 text-center relative border-accent">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close"
          className="absolute top-3 right-3 min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-muted hover:text-fg cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mx-auto w-24 h-24 rounded-full emblem-ring flex items-center justify-center mb-4 animate-signal-pulse text-accent">
          <SignalIcon name={preset?.icon} className="w-9 h-9" />
        </div>

        <p className="text-[11px] uppercase tracking-[0.22em] text-accent mb-1">
          Signal from {partnerName}
        </p>
        <h2 className="font-display text-4xl text-fg font-semibold">
          {spark.title}
        </h2>

        {spark.message && (
          <p className="mt-3 text-sm text-fg bg-raised border border-line rounded-xl p-3.5 italic">
            &ldquo;{spark.message}&rdquo;
          </p>
        )}

        {careTips.length > 0 && (
          <div className="mt-5 text-left rounded-xl bg-raised border border-line p-4 space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.18em] text-accent">
              From {partnerName}&apos;s care notes
            </p>
            {careTips.slice(0, 4).map((tip, i) => (
              <p key={i} className="text-xs text-fg">
                &bull; {tip}
              </p>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onDismiss}
          className="mt-6 w-full min-h-[44px] btn-primary rounded-xl py-3 text-sm font-semibold cursor-pointer"
        >
          I&apos;m here
        </button>
      </div>
    </div>
  );
}
