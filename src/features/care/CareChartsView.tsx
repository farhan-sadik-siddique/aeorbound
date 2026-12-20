import { useState } from 'react';
import {
  BarChart,
  LineChart,
  ScatterRangeChart,
  SmallMultiples,
} from '../../ui/charts/SvgCharts';
import { Card, EmptyState, Tabs } from '../../ui';
import type { CheckIn, CycleEvent, SymptomLog } from '../../types';
import {
  CARE_CHART_THRESHOLDS,
  binPulseByCycleDay,
  buildPulseTrendWindow,
  computeSymptomFrequencyPerWeek,
} from './analysis';

interface CareChartsViewProps {
  todayIso: string;
  checkins: ReadonlyArray<CheckIn>;
  cycleEvents: ReadonlyArray<CycleEvent>;
  symptoms: ReadonlyArray<SymptomLog>;
}

const WINDOW_TABS: ReadonlyArray<{ key: '30' | '90'; label: string }> = [
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
];

export function CareChartsView({
  todayIso,
  checkins,
  cycleEvents,
  symptoms,
}: CareChartsViewProps) {
  const [trendWindow, setTrendWindow] = useState<'30' | '90'>('30');
  const windowDays: 30 | 90 = trendWindow === '90' ? 90 : 30;

  const cycleDayResult = binPulseByCycleDay(checkins, cycleEvents);
  const symptomFreq = computeSymptomFrequencyPerWeek(symptoms, todayIso, 4);
  const trendResult = buildPulseTrendWindow(checkins, todayIso, windowDays);

  const latestPoint = trendResult.points[trendResult.points.length - 1] ?? null;

  return (
    <div className="space-y-4">
      {!cycleDayResult.enoughData ? (
        <EmptyState
          title="Mood and energy by cycle day"
          description={`Not enough data yet. Needs at least ${CARE_CHART_THRESHOLDS.minCyclesForCycleDayChart} logged cycles (currently ${cycleDayResult.cycleCount}).`}
        />
      ) : (
        <div className="space-y-3">
          <ScatterRangeChart
            title="Mood by cycle day"
            subtitle="Median and min-max spread across logged cycles."
            xLabel="Cycle day"
            points={cycleDayResult.bins.map((b) => ({
              x: b.cycleDay,
              median: b.moodMedian,
              low: b.moodMin,
              high: b.moodMax,
              n: b.count,
            }))}
          />
          <ScatterRangeChart
            title="Energy by cycle day"
            subtitle="Median and min-max spread across logged cycles."
            xLabel="Cycle day"
            points={cycleDayResult.bins.map((b) => ({
              x: b.cycleDay,
              median: b.energyMedian,
              low: b.energyMin,
              high: b.energyMax,
              n: b.count,
            }))}
          />
        </div>
      )}

      {symptomFreq.length === 0 ? (
        <EmptyState
          title="Symptom frequency per week"
          description="Not enough data yet. Log symptoms in Care to see weekly averages."
        />
      ) : (
        <BarChart
          title="Symptoms per week"
          subtitle="Average weekly count over the past 4 weeks."
          data={symptomFreq}
        />
      )}

      <Card className="space-y-3">
        <p className="text-xs text-accent">Pulse trend window</p>
        <Tabs
          items={WINDOW_TABS}
          value={trendWindow}
          onChange={setTrendWindow}
          ariaLabel="Pulse trend range"
        />
      </Card>

      {!trendResult.enoughData ? (
        <EmptyState
          title={`Pulse trend (${windowDays} days)`}
          description={`Not enough data yet. Needs at least ${CARE_CHART_THRESHOLDS.minPulseDaysForTrend} logged pulse days (currently ${trendResult.points.length}).`}
        />
      ) : (
        <div className="space-y-3">
          <LineChart
            title={`Pulse trend (${windowDays} days)`}
            subtitle="Daily check-in scores on the 1 to 10 scale."
            yMin={1}
            yMax={10}
            series={[
              {
                label: 'Mood',
                strokeVar: 'var(--accent)',
                points: trendResult.points.map((p) => ({ xLabel: p.date.slice(5), y: p.mood })),
              },
              {
                label: 'Energy',
                strokeVar: 'var(--fg)',
                dashed: true,
                points: trendResult.points.map((p) => ({ xLabel: p.date.slice(5), y: p.energy })),
              },
            ]}
          />
          <SmallMultiples
            title="Pulse summary"
            subtitle={`Latest readings over ${windowDays} days.`}
            panels={[
              {
                label: 'Mood',
                latest: latestPoint?.mood ?? null,
                points: trendResult.points.map((p) => ({ xLabel: p.date, y: p.mood })),
              },
              {
                label: 'Energy',
                latest: latestPoint?.energy ?? null,
                points: trendResult.points.map((p) => ({ xLabel: p.date, y: p.energy })),
              },
              {
                label: 'Battery',
                latest: latestPoint?.battery ?? null,
                points: trendResult.points.map((p) => ({ xLabel: p.date, y: p.battery })),
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
