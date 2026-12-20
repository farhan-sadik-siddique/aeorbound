import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Profile } from '../../types';
import { DataQuality } from './DataQuality';

interface InsightsScreenProps {
  me: Profile;
  partner: Profile | null;
  coupleTimezone: string;
  onBack: () => void;
  consentSlot?: ReactNode;
}

export function InsightsScreen({
  me,
  partner,
  coupleTimezone,
  onBack,
  consentSlot,
}: InsightsScreenProps) {
  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Us"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line hover:border-accent flex items-center justify-center text-fg cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="font-display text-3xl font-semibold text-fg">Insights</h2>
          <p className="text-xs text-muted">
            Data health and model preferences. Forecasts arrive in Stage 2.4.
          </p>
        </div>
      </div>

      <DataQuality
        meId={me.id}
        myName={me.display_name}
        partnerId={partner?.id ?? null}
        partnerName={partner?.display_name ?? null}
        coupleTimezone={coupleTimezone}
      />

      {consentSlot}
    </div>
  );
}
