import { useState } from 'react';
import { MonthGrid, type MonthGridCellData } from '../../ui/calendar/MonthGrid';
import { Card } from '../../ui';
import type { CheckIn, CycleEvent, MilestoneItem, SymptomLog } from '../../types';
import { addDaysToIso, estimatePeriodWindow } from './analysis';

interface CareCalendarForecastRange {
  startIso: string;
  endIso: string;
  observedCycles: number;
}

interface CareCalendarViewProps {
  todayIso: string;
  irregular: boolean;
  cycleEvents: ReadonlyArray<CycleEvent>;
  checkins: ReadonlyArray<CheckIn>;
  symptoms: ReadonlyArray<SymptomLog>;
  milestones: ReadonlyArray<MilestoneItem>;
  forecastRange?: CareCalendarForecastRange | null;
}

export function CareCalendarView({
  todayIso,
  irregular,
  cycleEvents,
  checkins,
  symptoms,
  milestones,
  forecastRange = null,
}: CareCalendarViewProps) {
  const [monthIso, setMonthIso] = useState(todayIso.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const periodDays = new Set<string>();
  for (const ev of cycleEvents) {
    periodDays.add(ev.start_date);
    if (ev.end_date) {
      let cur = ev.start_date;
      for (let i = 0; i < 12 && cur <= ev.end_date; i++) {
        periodDays.add(cur);
        cur = addDaysToIso(cur, 1);
      }
    }
  }

  const activeForecast = !irregular ? forecastRange : null;
  const estimate = activeForecast ? null : estimatePeriodWindow(cycleEvents, irregular, todayIso);
  const windowStart = activeForecast ? activeForecast.startIso : estimate?.startIso ?? null;
  const windowEnd = activeForecast ? activeForecast.endIso : estimate?.endIso ?? null;
  const estimateDays = new Set<string>();
  if (windowStart && windowEnd) {
    let cur = windowStart;
    for (let i = 0; i < 45 && cur <= windowEnd; i++) {
      estimateDays.add(cur);
      cur = addDaysToIso(cur, 1);
    }
  }

  const checkinByDate = new Map<string, CheckIn>();
  for (const ci of checkins) checkinByDate.set(ci.checkin_date, ci);

  const symptomByDate = new Map<string, string[]>();
  for (const s of symptoms) {
    symptomByDate.set(s.log_date, [...(symptomByDate.get(s.log_date) ?? []), ...s.symptoms]);
  }

  const milestoneByDate = new Map<string, string[]>();
  const viewYear = monthIso.slice(0, 4);
  for (const m of milestones) {
    const key = m.recurring ? `${viewYear}-${m.milestone_date.slice(5)}` : m.milestone_date;
    milestoneByDate.set(key, [...(milestoneByDate.get(key) ?? []), m.title]);
  }

  const cellsByDate: Record<string, MonthGridCellData> = {};
  const [y, m] = monthIso.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthIso}-${String(d).padStart(2, '0')}`;
    const markers: string[] = [];
    const descParts: string[] = [iso];

    if (periodDays.has(iso)) {
      markers.push('P');
      descParts.push('Period logged');
    }
    if (!periodDays.has(iso) && estimateDays.has(iso)) {
      markers.push('E');
      descParts.push(activeForecast ? '80% forecast range' : 'Estimated window');
    }
    const symList = symptomByDate.get(iso) ?? [];
    if (symList.length > 0) {
      markers.push('S');
      descParts.push(`Symptoms: ${symList.join(', ')}`);
    }
    const msList = milestoneByDate.get(iso) ?? [];
    if (msList.length > 0) {
      markers.push('*');
      descParts.push(`Special day: ${msList.join(', ')}`);
    }

    const ci = checkinByDate.get(iso);
    const metricLabel = ci ? `M${ci.mood} E${ci.energy}` : undefined;
    if (ci) {
      descParts.push(`Mood ${ci.mood} of 10, Energy ${ci.energy} of 10`);
    }

    cellsByDate[iso] = {
      markers,
      metricLabel,
      ariaLabel: descParts.join('. '),
      highlighted: periodDays.has(iso),
      estimated: !periodDays.has(iso) && estimateDays.has(iso),
    };
  }

  const selectedCi = checkinByDate.get(selectedDate);
  const selectedSymptoms = symptomByDate.get(selectedDate) ?? [];
  const selectedMilestones = milestoneByDate.get(selectedDate) ?? [];

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <MonthGrid
          monthIso={monthIso}
          onChangeMonth={setMonthIso}
          selectedDateIso={selectedDate}
          onSelectDate={setSelectedDate}
          cellsByDate={cellsByDate}
          ariaLabel="Care monthly calendar"
        />

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted pt-1 border-t border-line">
          <span>P: Period</span>
          {!irregular && <span>E: Estimate</span>}
          <span>S: Symptoms</span>
          <span>*: Special day</span>
          <span>M/E: Mood/Energy (1-10)</span>
        </div>

        {irregular ? (
          <p className="text-xs text-muted">
            Irregular-cycle mode is on. No estimated window is drawn.
          </p>
        ) : activeForecast ? (
          <div className="space-y-1 text-xs text-muted tabular-nums">
            <p className="text-fg">
              Next period expected between {activeForecast.startIso} and {activeForecast.endIso}{' '}
              (80% range)
            </p>
            <p>
              Based on {activeForecast.observedCycles} cycles. This is an estimate. It is not
              contraception, fertility advice or a diagnosis.
            </p>
          </div>
        ) : (
          estimate && (
            <p className="text-xs text-muted tabular-nums">
              Estimate: next window {estimate.startIso} to {estimate.endIso} (not medical advice).
            </p>
          )
        )}
      </Card>

      <Card className="space-y-1.5 text-xs">
        <p className="text-accent tabular-nums">{selectedDate}</p>
        {periodDays.has(selectedDate) && <p className="text-fg">Period logged</p>}
        {!periodDays.has(selectedDate) && estimateDays.has(selectedDate) && (
          <p className="text-fg">
            {activeForecast ? 'Within 80% forecast range' : 'Within estimated window'}
          </p>
        )}
        {selectedCi && (
          <p className="text-fg tabular-nums">
            Mood {selectedCi.mood}/10, Energy {selectedCi.energy}/10, Battery{' '}
            {selectedCi.social_battery}/10
          </p>
        )}
        {selectedSymptoms.length > 0 && (
          <p className="text-muted">Symptoms: {selectedSymptoms.join(', ')}</p>
        )}
        {selectedMilestones.length > 0 && (
          <p className="text-muted">Special day: {selectedMilestones.join(', ')}</p>
        )}
        {!periodDays.has(selectedDate) &&
          !estimateDays.has(selectedDate) &&
          !selectedCi &&
          selectedSymptoms.length === 0 &&
          selectedMilestones.length === 0 && (
            <p className="text-muted">Nothing recorded on this date.</p>
          )}
      </Card>
    </div>
  );
}
