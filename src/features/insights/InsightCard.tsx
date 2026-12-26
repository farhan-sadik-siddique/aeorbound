import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ModelKey } from '../../lib/events';
import { Card } from '../../ui';

export type InsightCardStatus = 'off' | 'waiting_partner' | 'insufficient_data' | 'ready' | 'error';

export interface InsightCardProps {
  modelKey: ModelKey;
  title: string;
  status: InsightCardStatus;
  consentEnabled: boolean;
  consentBusy?: boolean;
  onToggleConsent: (key: ModelKey, next: boolean) => void;
  statement?: string;
  uncertaintyRange?: string;
  caveat?: string;
  insufficientText?: string;
  waitingPartnerText?: string;
  errorText?: string;
  howItWorks: string;
  modelCardPath: string;
  badgeLabel?: string;
  children?: ReactNode;
}

const STATUS_BADGE: Record<InsightCardStatus, string> = {
  off: 'Off',
  waiting_partner: 'Waiting',
  insufficient_data: 'Not enough data yet',
  ready: 'Active',
  error: 'Error',
};

export function InsightCard({
  modelKey,
  title,
  status,
  consentEnabled,
  consentBusy = false,
  onToggleConsent,
  statement,
  uncertaintyRange,
  caveat,
  insufficientText,
  waitingPartnerText,
  errorText,
  howItWorks,
  modelCardPath,
  badgeLabel,
  children,
}: InsightCardProps) {
  const [showHow, setShowHow] = useState(false);

  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-2xl font-semibold text-fg leading-tight">
              {title}
            </h3>
            <span className="text-xs px-2 py-0.5 rounded-full border border-line text-muted">
              {badgeLabel ?? STATUS_BADGE[status]}
            </span>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={consentEnabled}
          aria-label={`Toggle ${title}`}
          disabled={consentBusy}
          onClick={() => onToggleConsent(modelKey, !consentEnabled)}
          className={`min-w-[60px] min-h-[44px] px-3 rounded-xl text-xs font-semibold border shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            consentEnabled
              ? 'bg-accent text-on-accent border-accent'
              : 'bg-raised text-muted border-line hover:text-fg hover:border-accent'
          }`}
        >
          {consentEnabled ? 'On' : 'Off'}
        </button>
      </div>

      {status === 'off' && (
        <p className="text-xs text-muted leading-relaxed">
          Switched off. Turn on to compute this estimate on your device.
        </p>
      )}

      {status === 'waiting_partner' && (
        <p className="text-xs text-muted leading-relaxed">
          {waitingPartnerText ?? 'This model needs both partners to switch consent on.'}
        </p>
      )}

      {status === 'insufficient_data' && (
        <p className="text-xs text-muted leading-relaxed">
          {insufficientText ?? 'Not enough data yet.'}
        </p>
      )}

      {status === 'error' && (
        <p role="alert" className="text-xs text-fg bg-raised border border-accent-alt rounded-xl px-3 py-2">
          {errorText ?? 'Could not compute this insight right now.'}
        </p>
      )}

      {status === 'ready' && (
        <div className="space-y-2">
          {statement && <p className="text-sm text-fg leading-relaxed">{statement}</p>}
          {uncertaintyRange && (
            <p className="text-xs text-accent tabular-nums">{uncertaintyRange}</p>
          )}
          {children}
          {caveat && (
            <p className="text-xs text-muted leading-relaxed pt-1 border-t border-line">
              {caveat}
            </p>
          )}
        </div>
      )}

      <div className="pt-1 border-t border-line">
        <button
          type="button"
          onClick={() => setShowHow((v) => !v)}
          aria-expanded={showHow}
          className="min-h-[44px] w-full flex items-center justify-between text-xs text-muted hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span>How this works</span>
          {showHow ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showHow && (
          <div className="pb-1 space-y-1.5 text-xs text-muted leading-relaxed">
            <p>{howItWorks}</p>
            <p className="text-accent">Model card: {modelCardPath}</p>
          </div>
        )}
      </div>
    </Card>
  );
}
