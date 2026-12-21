import type { EventRow } from '../../../types';
import type { FeatureTables } from '../features';
import type { HypothesisDatasetInput } from './patternFindings';

function addOneDayIso(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(
    dt.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function isWeekendSatSun(dateIso: string): boolean {
  const [y, m, d] = dateIso.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

export interface BuildPatternDatasetsParams {
  meId: string;
  partnerId: string | null;
  irregularCycleMode: boolean;
  ownerConsent: boolean;
  bothConsent: boolean;
  features: FeatureTables;
  events: ReadonlyArray<Pick<EventRow, 'event_type' | 'local_date'>>;
}

/**
 * Builds the 8 pre-registered hypothesis inputs from feature tables and signal_sent events.
 * Respects owner vs both consent and hides h4/h5 in Irregular-Cycle Mode.
 * Never reads Repair data.
 */
export function buildPatternDatasets(
  params: BuildPatternDatasetsParams
): Record<string, HypothesisDatasetInput> {
  const { meId, partnerId, irregularCycleMode, ownerConsent, bothConsent, features, events } =
    params;

  const myPulse = features.daily_pulse.filter((r) => r.person === meId);
  const partnerPulse = partnerId ? features.daily_pulse.filter((r) => r.person === partnerId) : [];
  const myCompletedCycles = features.cycles.filter(
    (r) => r.person === meId && typeof r.length === 'number' && r.length >= 10 && r.length <= 90
  ).length;

  const myByDate = new Map(myPulse.map((r) => [r.date, r]));
  const partnerByDate = new Map(partnerPulse.map((r) => [r.date, r]));

  const signalDates = new Set(
    events.filter((e) => e.event_type === 'signal_sent').map((e) => e.local_date)
  );

  // h3: Sat/Sun vs Mon-Fri
  const h3Vals: number[] = [];
  const h3Mask: boolean[] = [];
  for (const r of myPulse) {
    h3Vals.push(r.energy);
    h3Mask.push(isWeekendSatSun(r.date));
  }

  // h4, h5: cycle days 1..7 vs 8..21
  const h4Vals: number[] = [];
  const h5Vals: number[] = [];
  const h4Mask: boolean[] = [];
  for (const r of myPulse) {
    if (r.cycle_day === null) continue;
    if (r.cycle_day >= 1 && r.cycle_day <= 7) {
      h4Vals.push(r.mood);
      h5Vals.push(r.energy);
      h4Mask.push(true);
    } else if (r.cycle_day >= 8 && r.cycle_day <= 21) {
      h4Vals.push(r.mood);
      h5Vals.push(r.energy);
      h4Mask.push(false);
    }
  }

  // h6, h7: paired same-day partner series
  const sharedDates = [...myByDate.keys()].filter((d) => partnerByDate.has(d)).sort();
  const h6X = sharedDates.map((d) => myByDate.get(d)!.mood);
  const h6Y = sharedDates.map((d) => partnerByDate.get(d)!.mood);
  const h7X = sharedDates.map((d) => myByDate.get(d)!.energy);
  const h7Y = sharedDates.map((d) => partnerByDate.get(d)!.energy);

  // h8: own mood on local_date t+1 vs whether any couple signal_sent occurred on local_date t
  const myDatesSorted = myPulse.map((r) => r.date).sort();
  const h8Vals: number[] = [];
  const h8Mask: boolean[] = [];
  for (const d of myDatesSorted) {
    const nextDay = addOneDayIso(d);
    const nextPulse = myByDate.get(nextDay);
    if (!nextPulse) continue;
    h8Vals.push(nextPulse.mood);
    h8Mask.push(signalDates.has(d));
  }

  return {
    h1_mood_energy_same_day: {
      allowed: ownerConsent,
      x: myPulse.map((r) => r.mood),
      y: myPulse.map((r) => r.energy),
    },
    h2_mood_battery_same_day: {
      allowed: ownerConsent,
      x: myPulse.map((r) => r.mood),
      y: myPulse.map((r) => r.battery),
    },
    h3_weekend_vs_weekday_energy: {
      allowed: ownerConsent,
      values: h3Vals,
      mask_a: h3Mask,
    },
    h4_cycle_phase_mood: {
      allowed: ownerConsent && !irregularCycleMode,
      values: h4Vals,
      mask_a: h4Mask,
      completed_cycles: myCompletedCycles,
    },
    h5_cycle_phase_energy: {
      allowed: ownerConsent && !irregularCycleMode,
      values: h5Vals,
      mask_a: h4Mask,
      completed_cycles: myCompletedCycles,
    },
    h6_partner_mood_same_day: {
      allowed: bothConsent && Boolean(partnerId),
      x: h6X,
      y: h6Y,
    },
    h7_partner_energy_same_day: {
      allowed: bothConsent && Boolean(partnerId),
      x: h7X,
      y: h7Y,
    },
    h8_signal_days_vs_mood_next_day: {
      allowed: bothConsent && Boolean(partnerId),
      values: h8Vals,
      mask_a: h8Mask,
    },
  };
}
