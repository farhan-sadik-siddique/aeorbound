import { ArrowLeft } from 'lucide-react';
import {
  CYCLE_FORECAST_DISCLAIMER,
  CYCLE_FORECAST_MIN_CYCLES,
  fitCycleForecast,
} from './models/cycleForecast';
import { CARD_PICKER_WARMUP } from './models/cardPicker';
import {
  PREFERENCE_RANKING_MIN_CHOICES,
  fitBradleyTerry,
} from './models/preferenceRanking';
import {
  ATTUNEMENT_SCHEDULE_MIN_GUESSES,
  fitHalfLifePosterior,
} from './models/attunementSchedule';
import { DataQuality } from './DataQuality';
import { InsightCard, type InsightCardStatus } from './InsightCard';
import { useInsightData } from './useInsightData';
import type { Profile } from '../../types';
import type { ReactNode } from 'react';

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
  const data = useInsightData(me.id, partner?.id ?? null);

  // 1. Cycle forecast (owner only)
  const myCycles = data.features.cycles.filter((c) => c.person === me.id);
  const myCompletedLengths = myCycles
    .map((c) => c.length)
    .filter((len): len is number => typeof len === 'number' && len >= 10 && len <= 90);
  const latestStartIso = myCycles.length > 0 ? myCycles[myCycles.length - 1].start : null;
  const cycleForecast = fitCycleForecast(myCompletedLengths, latestStartIso);
  const cycleStatus: InsightCardStatus = !data.myConsent.cycle_forecast
    ? 'off'
    : me.irregular_cycle_mode
      ? 'insufficient_data'
      : cycleForecast.enoughData
        ? 'ready'
        : 'insufficient_data';

  // 2. Card and question picker (both partners required)
  const cardObsCount = data.events.filter(
    (e) => e.event_type === 'recommendation_chosen' || e.event_type === 'daily_question_answered'
  ).length;
  const cardBothConsent = data.myConsent.card_picker && data.partnerConsent.card_picker;
  const cardStatus: InsightCardStatus = !data.myConsent.card_picker
    ? 'off'
    : !data.partnerConsent.card_picker
      ? 'waiting_partner'
      : cardObsCount >= CARD_PICKER_WARMUP
        ? 'ready'
        : 'insufficient_data';

  // 3. Preference ranking (both partners required)
  const prefBothConsent =
    data.myConsent.preference_ranking && data.partnerConsent.preference_ranking;
  const choiceList = data.features.choices.map((c) => ({
    offered: c.offered_ids,
    chosen: c.chosen_id,
  }));
  const prefRanking = fitBradleyTerry(choiceList);
  const prefStatus: InsightCardStatus = !data.myConsent.preference_ranking
    ? 'off'
    : !data.partnerConsent.preference_ranking
      ? 'waiting_partner'
      : choiceList.length >= PREFERENCE_RANKING_MIN_CHOICES && prefRanking.items.length >= 2
        ? 'ready'
        : 'insufficient_data';

  // 4. Attunement scheduling (guessing partner only)
  const myGuesses = data.attunementGuesses.filter((g) => g.guesser_id === me.id);
  const sampleObs = myGuesses.map((g, idx) => ({
    elapsedDays: idx === 0 ? 1 : 3,
    correct: g.correct,
  }));
  const attunementRes = fitHalfLifePosterior(sampleObs);
  const attunementStatus: InsightCardStatus = !data.myConsent.attunement_schedule
    ? 'off'
    : myGuesses.length >= ATTUNEMENT_SCHEDULE_MIN_GUESSES
      ? 'ready'
      : 'insufficient_data';

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Us"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line hover:border-accent flex items-center justify-center text-fg cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="font-display text-3xl font-semibold text-fg">Insights</h2>
          <p className="text-xs text-muted">
            On-device estimates with explicit uncertainty and consent controls.
          </p>
        </div>
      </div>

      {data.error && (
        <p
          role="alert"
          className="text-xs text-fg bg-raised border border-accent-alt rounded-xl px-3.5 py-2.5"
        >
          {data.error}
        </p>
      )}

      {data.loading ? (
        <div className="surface-card rounded-2xl p-5 text-xs text-muted">
          Loading on-device insights.
        </div>
      ) : (
        <div className="space-y-4">
          <InsightCard
            modelKey="cycle_forecast"
            title="Cycle forecast"
            status={cycleStatus}
            consentEnabled={data.myConsent.cycle_forecast}
            consentBusy={data.savingKey === 'cycle_forecast'}
            onToggleConsent={(k, next) => void data.toggleConsent(k, next)}
            statement={
              cycleForecast.nextStartLowIso && cycleForecast.nextStartHighIso
                ? `Next period expected between ${cycleForecast.nextStartLowIso} and ${cycleForecast.nextStartHighIso} (80% range)`
                : `Estimated cycle length around ${Math.round(cycleForecast.medianDays)} days`
            }
            uncertaintyRange={`Based on ${cycleForecast.observedCycles} cycles (80% range: ${cycleForecast.low80Days.toFixed(1)} to ${cycleForecast.high80Days.toFixed(1)} days)`}
            caveat={CYCLE_FORECAST_DISCLAIMER}
            insufficientText={
              me.irregular_cycle_mode
                ? 'Irregular-cycle mode is on. Estimates are hidden by design.'
                : `Not enough data yet. Needs at least ${CYCLE_FORECAST_MIN_CYCLES} completed cycles (currently ${cycleForecast.observedCycles}).`
            }
            howItWorks="Fits a heavy-tailed Student-t grid posterior on your phone using published priors from Bull et al. (2019), Table 2. Skipped logs pull the estimate less than a plain average."
            modelCardPath="docs/model-cards/cycle_forecast.md"
          />

          <InsightCard
            modelKey="card_picker"
            title="Conversation picker"
            status={cardStatus}
            consentEnabled={data.myConsent.card_picker}
            consentBusy={data.savingKey === 'card_picker'}
            onToggleConsent={(k, next) => void data.toggleConsent(k, next)}
            waitingPartnerText="Waiting for both partners to turn on Conversation picker consent."
            insufficientText={`Random selection stays active until ${CARD_PICKER_WARMUP} observations are recorded (currently ${cardObsCount}).`}
            statement={
              cardBothConsent
                ? 'Adaptive selection is ready from your recorded card and prompt choices.'
                : undefined
            }
            uncertaintyRange={`${cardObsCount} observations recorded`}
            howItWorks="Uses Bayesian logistic regression with a Gaussian prior and Thompson sampling from the Laplace posterior. You can always draw a random card."
            modelCardPath="docs/model-cards/card_picker.md"
          />

          <InsightCard
            modelKey="preference_ranking"
            title="Preference ranking"
            status={prefStatus}
            consentEnabled={data.myConsent.preference_ranking}
            consentBusy={data.savingKey === 'preference_ranking'}
            onToggleConsent={(k, next) => void data.toggleConsent(k, next)}
            waitingPartnerText="Waiting for both partners to turn on Preference ranking consent."
            insufficientText={`Not enough data yet. Needs at least ${PREFERENCE_RANKING_MIN_CHOICES} choices (currently ${choiceList.length}).`}
            statement={
              prefBothConsent && prefRanking.items.length > 0
                ? `Top option: ${prefRanking.items[0].itemId} (${prefRanking.items[0].label ?? 'too close to call'}).`
                : undefined
            }
            uncertaintyRange={`${choiceList.length} recorded choices across ${prefRanking.nPairs} pairwise comparisons`}
            howItWorks="Bradley-Terry model fitted with a Gaussian prior on log-strengths. Shows clear lead only when the ordering probability exceeds 0.8."
            modelCardPath="docs/model-cards/preference_ranking.md"
          >
            {prefRanking.items.length > 0 && (
              <ul className="space-y-1.5 text-xs pt-1">
                {prefRanking.items.slice(0, 5).map((item, idx) => (
                  <li
                    key={item.itemId}
                    className="flex items-center justify-between gap-2 rounded-xl bg-raised border border-line px-3 py-2"
                  >
                    <span className="text-fg truncate">
                      {idx + 1}. {item.itemId}
                    </span>
                    <span className="text-muted shrink-0 tabular-nums">
                      {item.label ?? 'baseline'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </InsightCard>

          <InsightCard
            modelKey="attunement_schedule"
            title="Quiz scheduling"
            status={attunementStatus}
            consentEnabled={data.myConsent.attunement_schedule}
            consentBusy={data.savingKey === 'attunement_schedule'}
            onToggleConsent={(k, next) => void data.toggleConsent(k, next)}
            insufficientText={`Not enough data yet. Needs at least ${ATTUNEMENT_SCHEDULE_MIN_GUESSES} guesses (currently ${myGuesses.length}).`}
            statement={`Suggested next review interval: ${attunementRes.nextIntervalDays} day${attunementRes.nextIntervalDays === 1 ? '' : 's'} at 80% target retention.`}
            uncertaintyRange={`Estimated median half-life: ${attunementRes.posteriorMedianH.toFixed(1)} days`}
            howItWorks="Updates a grid posterior over memory half-life while accounting for 1-in-4 lucky guesses and a 5% slip rate. The half-life prior is a design choice."
            modelCardPath="docs/model-cards/attunement_schedule.md"
          />
        </div>
      )}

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
