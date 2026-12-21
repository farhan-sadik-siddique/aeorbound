import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { diffCalendarDays, getTodayIsoInTimezone } from '../../lib/dates';
import type { Profile } from '../../types';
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
import {
  PATTERN_FINDINGS_MIN_DAYS,
  type FindingResult,
} from './models/patternFindings';
import { buildPatternDatasets } from './models/patternDatasets';
import {
  CHANGE_DETECTION_MIN_DAYS,
  bocpdDetect,
} from './models/changeDetection';
import {
  DEFAULT_TARGET_RETENTION,
  TARGET_RETENTION_OPTIONS,
  readStoredTargetRetention,
  writeStoredTargetRetention,
  type TargetRetentionOption,
} from './liveAdapters';
import { runInsightJob } from './worker/workerClient';
import { DataQuality } from './DataQuality';
import { InsightCard, type InsightCardStatus } from './InsightCard';
import { ToneCard } from './ToneCard';
import { useInsightData } from './useInsightData';

interface InsightsScreenProps {
  me: Profile;
  partner: Profile | null;
  coupleTimezone: string;
  onBack: () => void;
  targetRetention?: TargetRetentionOption;
  onChangeTargetRetention?: (next: TargetRetentionOption) => void;
  consentSlot?: ReactNode;
}

const PATTERN_STATUS_TEXT: Record<FindingResult['status'], string> = {
  'clear pattern': 'clear pattern',
  'possible, not conclusive': 'possible, not conclusive',
  'no pattern found': 'no pattern found',
  'not enough data': 'not enough data',
};

export function InsightsScreen({
  me,
  partner,
  coupleTimezone,
  onBack,
  targetRetention: controlledRetention,
  onChangeTargetRetention,
  consentSlot,
}: InsightsScreenProps) {
  const data = useInsightData(me.id, partner?.id ?? null);
  const [localRetention, setLocalRetention] = useState<TargetRetentionOption>(() =>
    readStoredTargetRetention()
  );
  const targetRetention = controlledRetention ?? localRetention;

  function handleSelectRetention(next: TargetRetentionOption) {
    setLocalRetention(next);
    writeStoredTargetRetention(next);
    onChangeTargetRetention?.(next);
  }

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
    (e) => e.event_type === 'recommendation_shown' || e.event_type === 'daily_question_answered'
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
  const myGuesses = [...data.attunementGuesses]
    .filter((g) => g.guesser_id === me.id)
    .sort((a, b) => a.guessed_at.localeCompare(b.guessed_at) || a.round - b.round);
  const guessObs = myGuesses.map((g, idx) => {
    const curDate = getTodayIsoInTimezone(coupleTimezone, new Date(g.guessed_at));
    if (idx === 0) return { elapsedDays: 1, correct: g.correct };
    const prevDate = getTodayIsoInTimezone(coupleTimezone, new Date(myGuesses[idx - 1].guessed_at));
    return { elapsedDays: Math.max(1, diffCalendarDays(prevDate, curDate)), correct: g.correct };
  });
  const attunementRes = fitHalfLifePosterior(guessObs, { targetRetention });
  const attunementStatus: InsightCardStatus = !data.myConsent.attunement_schedule
    ? 'off'
    : myGuesses.length >= ATTUNEMENT_SCHEDULE_MIN_GUESSES
      ? 'ready'
      : 'insufficient_data';

  // 5. Pattern findings (Web Worker; owner scope for h1-h5, both scope for h6-h8)
  const myPulse = useMemo(
    () =>
      [...data.features.daily_pulse]
        .filter((r) => r.person === me.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data.features.daily_pulse, me.id]
  );
  const patternOwnerConsent = data.myConsent.pattern_findings;
  const patternBothConsent =
    data.myConsent.pattern_findings && data.partnerConsent.pattern_findings;

  const [patternResults, setPatternResults] = useState<FindingResult[] | null>(null);
  const [patternLoading, setPatternLoading] = useState(false);
  const [patternError, setPatternError] = useState<string | null>(null);

  const patternEligible = !data.loading && patternOwnerConsent && myPulse.length >= PATTERN_FINDINGS_MIN_DAYS;

  const patternDatasets = useMemo(
    () =>
      buildPatternDatasets({
        meId: me.id,
        partnerId: partner?.id ?? null,
        irregularCycleMode: Boolean(me.irregular_cycle_mode),
        ownerConsent: patternOwnerConsent,
        bothConsent: patternBothConsent,
        features: data.features,
        events: data.events,
      }),
    [
      me.id,
      me.irregular_cycle_mode,
      partner?.id,
      patternOwnerConsent,
      patternBothConsent,
      data.features,
      data.events,
    ]
  );

  useEffect(() => {
    if (!patternEligible) return;

    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setPatternLoading(true);
      setPatternError(null);
      return runInsightJob<FindingResult[]>(
        {
          task: 'pattern_findings',
          payload: { datasets: patternDatasets, seed: 202601 },
        },
        { preferWorker: true }
      )
        .then((results) => {
          if (!active) return;
          setPatternResults(results);
          setPatternLoading(false);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setPatternError(err instanceof Error ? err.message : 'Pattern analysis failed.');
          setPatternLoading(false);
        });
    });

    return () => {
      active = false;
    };
  }, [patternEligible, patternDatasets]);

  const activePatternResults = patternEligible ? patternResults : null;
  const activePatternError = patternEligible ? patternError : null;
  const activePatternLoading = patternEligible ? patternLoading : false;

  const patternStatus: InsightCardStatus = !patternOwnerConsent
    ? 'off'
    : activePatternError
      ? 'error'
      : myPulse.length < PATTERN_FINDINGS_MIN_DAYS
        ? 'insufficient_data'
        : 'ready';

  const testablePatternCount = activePatternResults
    ? activePatternResults.filter((r) => r.status !== 'not enough data').length
    : 0;

  // 6. Change detection (experimental, owner consent only, neutral wording)
  const moodChange = bocpdDetect(
    myPulse.map((r) => r.mood),
    { metricLabel: 'mood', hazardLambda: 120, cpProbThreshold: 0.3 }
  );
  const energyChange = bocpdDetect(
    myPulse.map((r) => r.energy),
    { metricLabel: 'energy', hazardLambda: 120, cpProbThreshold: 0.3 }
  );
  const changeStatus: InsightCardStatus = !data.myConsent.change_detection
    ? 'off'
    : myPulse.length < CHANGE_DETECTION_MIN_DAYS
      ? 'insufficient_data'
      : 'ready';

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
                ? 'Adaptive selection is active from your recorded card and prompt choices.'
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
            statement={`Suggested next review interval: ${attunementRes.nextIntervalDays} day${attunementRes.nextIntervalDays === 1 ? '' : 's'} at ${Math.round(targetRetention * 100)}% target retention.`}
            uncertaintyRange={`Estimated median half-life: ${attunementRes.posteriorMedianH.toFixed(1)} days`}
            howItWorks="Updates a grid posterior over memory half-life while accounting for 1-in-4 lucky guesses and a 5% slip rate. The half-life prior is a design choice."
            modelCardPath="docs/model-cards/attunement_schedule.md"
          >
            <div className="space-y-2 pt-2 border-t border-line">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-fg font-medium">Target retention</span>
                <span className="text-muted tabular-nums">
                  Default {Math.round(DEFAULT_TARGET_RETENTION * 100)}%
                </span>
              </div>
              <div
                className="grid grid-cols-4 gap-1.5"
                role="group"
                aria-label="Target retention"
              >
                {TARGET_RETENTION_OPTIONS.map((opt) => {
                  const selected = targetRetention === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSelectRetention(opt)}
                      className={`min-h-[44px] rounded-xl text-xs font-medium tabular-nums border cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        selected
                          ? 'bg-accent text-on-accent border-accent'
                          : 'bg-raised text-muted border-line hover:text-fg hover:border-accent'
                      }`}
                    >
                      {Math.round(opt * 100)}%
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Higher target retention keeps recall higher by scheduling more frequent reviews.
                Lower targets ask fewer times at the cost of lower recall per check-in.
              </p>
            </div>
          </InsightCard>

          <InsightCard
            modelKey="pattern_findings"
            title="Pattern findings"
            status={patternStatus}
            consentEnabled={data.myConsent.pattern_findings}
            consentBusy={data.savingKey === 'pattern_findings'}
            onToggleConsent={(k, next) => void data.toggleConsent(k, next)}
            insufficientText={`Not enough data yet. Needs at least ${PATTERN_FINDINGS_MIN_DAYS} logged pulse days (currently ${myPulse.length}).`}
            errorText={activePatternError ?? undefined}
            statement={
              activePatternLoading
                ? 'Running permutation tests off the main thread.'
                : `${testablePatternCount} of 8 pre-registered checks had enough data to run.`
            }
            uncertaintyRange={
              patternBothConsent
                ? 'Owner and partner-comparison checks enabled (BH FDR q = 0.10).'
                : 'Owner checks enabled. Partner-comparison checks need both partners to opt in.'
            }
            caveat="Patterns describe things that tend to go along with each other in logged days, not cause and effect."
            howItWorks="Tests 8 pre-registered hypotheses on your device in a background worker using block permutation or circular shift tests, 2,000 bootstrap resamples, and Benjamini-Hochberg adjustment at q = 0.10."
            modelCardPath="docs/model-cards/pattern_findings.md"
          >
            {activePatternResults && (
              <ul className="space-y-2 text-xs pt-1">
                {activePatternResults.map((finding) => (
                  <li
                    key={finding.hypothesisId}
                    className="rounded-xl bg-raised border border-line px-3 py-2.5 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-fg font-medium">{finding.title}</span>
                      <span className="text-accent shrink-0">
                        {PATTERN_STATUS_TEXT[finding.status]}
                      </span>
                    </div>
                    <p className="text-muted leading-relaxed">{finding.statement}</p>
                    {finding.effect !== null &&
                      finding.ciLow !== null &&
                      finding.ciHigh !== null && (
                        <p className="text-muted tabular-nums">
                          Effect {finding.effect.toFixed(2)} (95% CI {finding.ciLow.toFixed(2)} to{' '}
                          {finding.ciHigh.toFixed(2)}), n = {finding.nObs}
                        </p>
                      )}
                  </li>
                ))}
              </ul>
            )}
          </InsightCard>

          <InsightCard
            modelKey="change_detection"
            title="Change detection"
            badgeLabel={changeStatus === 'ready' ? 'Experimental' : undefined}
            status={changeStatus}
            consentEnabled={data.myConsent.change_detection}
            consentBusy={data.savingKey === 'change_detection'}
            onToggleConsent={(k, next) => void data.toggleConsent(k, next)}
            insufficientText={`Not enough data yet. Needs at least ${CHANGE_DETECTION_MIN_DAYS} logged pulse days (currently ${myPulse.length}).`}
            statement={moodChange.statement}
            uncertaintyRange={energyChange.statement}
            caveat="Experimental summary of recent logged numbers only. It is not a medical check, diagnosis or recommendation."
            howItWorks="Runs online Bayesian changepoint detection (Normal-Inverse-Gamma prior, Student-t predictions) over your own daily mood and energy logs. Tuned on validation seeds and evaluated on held-out synthetic seeds."
            modelCardPath="docs/model-cards/change_detection.md"
          />

          <ToneCard
            myUserId={me.id}
            consentEnabled={data.myConsent.bangla_sentiment}
            consentBusy={data.savingKey === 'bangla_sentiment'}
            onToggleConsent={(next) => void data.toggleConsent('bangla_sentiment', next)}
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
