import { diffCalendarDays } from '../../lib/dates';
import type { DemoFixture, DemoInsightsSummary } from '../../lib/demoTypes';
import type { FeatureTables } from './features';
import {
  CYCLE_FORECAST_DISCLAIMER,
  fitCycleForecast,
} from './models/cycleForecast';
import {
  CARD_PICKER_WARMUP,
  explainCardChoice,
  fitLaplaceLogistic,
} from './models/cardPicker';
import { fitBradleyTerry } from './models/preferenceRanking';
import { fitHalfLifePosterior } from './models/attunementSchedule';
import { bocpdDetect } from './models/changeDetection';
import { buildPatternDatasets } from './models/patternDatasets';
import { runPatternFindings } from './models/patternFindings';

const CARD_FEATURE_LENGTH = 7;

function computeDemoCycleLengths(starts: ReadonlyArray<string>): number[] {
  const sorted = [...starts].sort();
  const lengths: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = diffCalendarDays(sorted[i - 1], sorted[i]);
    if (gap >= 15 && gap <= 60) lengths.push(gap);
  }
  return lengths;
}

function buildDemoCardMatrix(cards: DemoFixture['cards']): { X: number[][]; y: number[] } {
  const X: number[][] = [];
  const y: number[] = [];
  for (const row of cards) {
    const dt = new Date(`${row.date}T00:00:00Z`);
    const day = dt.getUTCDay();
    const isWeekend = day === 0 || day === 6 ? 1 : 0;
    const isDeep = row.card_id.startsWith('d') ? 1 : 0;
    const isPlay = row.card_id.startsWith('p') ? 1 : 0;
    const isCare = row.card_id.startsWith('c') ? 1 : 0;
    const vec = [
      1,
      isWeekend,
      isDeep,
      isPlay,
      isCare,
      0.5,
      row.liked ? 0.6 : 0.4,
    ].slice(0, CARD_FEATURE_LENGTH);
    X.push(vec);
    y.push(row.liked ? 1 : 0);
  }
  return { X, y };
}

/**
 * Runs all six Stage 2.4 Bayesian/statistical models live in the browser
 * on the synthetic #demo fixture and records measured execution time.
 */
export function runDemoInsights(
  fixture: DemoFixture,
  activePartnerIndex: 0 | 1
): DemoInsightsSummary {
  const startMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const me = fixture.partners[activePartnerIndex];
  const partner = fixture.partners[activePartnerIndex === 0 ? 1 : 0];

  // 1. Cycle forecast
  const lengths = computeDemoCycleLengths(fixture.cycle_starts);
  const lastStart =
    fixture.cycle_starts.length > 0
      ? fixture.cycle_starts[fixture.cycle_starts.length - 1]
      : null;
  const cycleOut = fitCycleForecast(lengths, lastStart);

  // 2. Card picker (Laplace logistic Thompson sampling)
  const { X, y } = buildDemoCardMatrix(fixture.cards);
  const cardPost = fitLaplaceLogistic(X, y);
  const topReasons = explainCardChoice(cardPost).slice(0, 2);

  // 3. Preference ranking (Bradley-Terry)
  const btOut = fitBradleyTerry(
    fixture.choices.map((ch) => ({ offered: ch.options, chosen: ch.chosen }))
  );
  const topItem = btOut.items[0] ?? null;
  const btStatus = topItem?.label ?? 'too close to call';

  // 4. Attunement schedule (half-life forgetting curve)
  const attOut = fitHalfLifePosterior(
    fixture.attunement.map((a) => ({
      elapsedDays: a.elapsed_days,
      correct: a.correct,
    })),
    { targetRetention: 0.8 }
  );

  // 5. Pattern findings (block permutation + circular shift + BH q = 0.10)
  const features: FeatureTables = {
    daily_pulse: [
      ...me.pulses.map((p) => ({
        person: me.id,
        date: p.date,
        mood: p.mood,
        energy: p.energy,
        battery: p.battery,
        cycle_day: null,
      })),
      ...partner.pulses.map((p) => ({
        person: partner.id,
        date: p.date,
        mood: p.mood,
        energy: p.energy,
        battery: p.battery,
        cycle_day: null,
      })),
    ],
    cycles: fixture.cycle_starts.map((start, idx) => ({
      person: me.id,
      start,
      length: idx < lengths.length ? lengths[idx] : null,
    })),
    question_log: [],
    choices: [],
  };

  const datasets = buildPatternDatasets({
    meId: me.id,
    partnerId: partner.id,
    irregularCycleMode: false,
    ownerConsent: true,
    bothConsent: true,
    features,
    events: fixture.signal_dates.map((local_date) => ({
      event_type: 'signal_sent',
      local_date,
    })),
  });
  const findings = runPatternFindings(datasets, {
    seed: fixture.source_seed,
    permutations: 200,
    bootstrapResamples: 200,
  });

  // 6. Change detection (BOCPD Normal-Inverse-Gamma)
  const moodSeries = me.pulses.map((p) => p.mood);
  const cpOut = bocpdDetect(moodSeries, { metricLabel: 'mood' });

  const endMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  return {
    elapsedMs: Math.max(0, Math.round(endMs - startMs)),
    cycleForecast: {
      enoughData: cycleOut.enoughData,
      cyclesCount: cycleOut.observedCycles,
      lowIso: cycleOut.nextStartLowIso,
      highIso: cycleOut.nextStartHighIso,
      disclaimer: CYCLE_FORECAST_DISCLAIMER,
    },
    cardPicker: {
      observations: fixture.cards.length,
      topReasons,
      activePolicy: fixture.cards.length >= CARD_PICKER_WARMUP ? 'thompson' : 'random',
    },
    preferenceRanking: {
      totalChoices: btOut.nChoices,
      leader: topItem ? topItem.itemId : null,
      status: btStatus,
      ranked: btOut.items.slice(0, 4).map((r) => ({
        id: r.itemId,
        score: Number(r.score.toFixed(2)),
      })),
    },
    attunementSchedule: {
      observations: fixture.attunement.length,
      posteriorMeanDays: Number(attOut.posteriorMeanH.toFixed(1)),
      nextIntervalDays: attOut.nextIntervalDays,
    },
    patternFindings: findings.slice(0, 6).map((f) => ({
      id: f.hypothesisId,
      label: f.title,
      status: f.status,
      effectText: f.statement,
    })),
    changeDetection: {
      observations: moodSeries.length,
      latestRunLength: cpOut.latestWindowDays,
      flaggedCount: cpOut.detectedIndices.length,
      summary: cpOut.statement,
    },
  };
}
