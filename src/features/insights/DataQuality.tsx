import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import thresholdsJson from '../../../shared/thresholds.json';
import { supabase } from '../../lib/supabase';
import type { DataQualityReport } from '../../lib/events';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumberRecord(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      result[k] = v;
    }
  }
  return result;
}

function parseDataQualityReport(raw: unknown): DataQualityReport | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.window_days !== 'number' || typeof raw.total_events !== 'number') {
    return null;
  }
  return {
    window_days: raw.window_days,
    start_date: typeof raw.start_date === 'string' ? raw.start_date : '',
    end_date: typeof raw.end_date === 'string' ? raw.end_date : '',
    total_events: raw.total_events,
    counts_by_type: toNumberRecord(raw.counts_by_type),
    active_days_by_partner: toNumberRecord(raw.active_days_by_partner),
    pulse_days_by_partner: toNumberRecord(raw.pulse_days_by_partner),
    pulse_days_share: typeof raw.pulse_days_share === 'number' ? raw.pulse_days_share : 0,
    longest_gap_days: typeof raw.longest_gap_days === 'number' ? raw.longest_gap_days : 0,
    last_event_at: typeof raw.last_event_at === 'string' ? raw.last_event_at : null,
  };
}

interface DataQualityProps {
  meId: string;
  myName: string;
  partnerId: string | null;
  partnerName: string | null;
  coupleTimezone: string;
  days?: number;
}

export function DataQuality({
  meId,
  myName,
  partnerId,
  partnerName,
  coupleTimezone,
  days = 30,
}: DataQualityProps) {
  const [report, setReport] = useState<DataQualityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      const { data, error: rpcErr } = await supabase.rpc('data_quality_report', {
        p_days: days,
      });
      if (!active) return;
      if (rpcErr) {
        setError(rpcErr.message);
        setLoading(false);
        return;
      }
      const parsed = parseDataQualityReport(data);
      if (!parsed) {
        setError('Could not read data quality summary.');
      } else {
        setReport(parsed);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [days]);

  const minPulseDays = thresholdsJson.pattern_findings.min_pulse_days;

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      <div>
        <h3 className="font-display text-2xl font-semibold text-fg flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-accent" /> Data quality
        </h3>
        <p className="text-xs text-muted mt-1">
          Summary of logged events over the last {days} days.
        </p>
      </div>

      {loading && (
        <p className="text-xs text-muted py-2">Loading data summary...</p>
      )}

      {error && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {error}
        </p>
      )}

      {!loading && !error && report && report.total_events === 0 && (
        <div className="rounded-xl bg-raised border border-line p-4 text-xs text-muted">
          No events recorded in the last {report.window_days} days yet. Log a pulse or send a signal to begin building history.
        </div>
      )}

      {!loading && !error && report && report.total_events > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-raised border border-line p-3.5">
              <p className="text-[11px] text-muted">Total events</p>
              <p className="font-display text-3xl text-fg font-semibold tabular-nums">
                {report.total_events}
              </p>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3.5">
              <p className="text-[11px] text-muted">Days with a pulse</p>
              <p className="font-display text-3xl text-fg font-semibold tabular-nums">
                {Math.round(report.pulse_days_share * 100)}%
              </p>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3.5">
              <p className="text-[11px] text-muted">Longest gap</p>
              <p className="font-display text-3xl text-fg font-semibold tabular-nums">
                {report.longest_gap_days}d
              </p>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3.5">
              <p className="text-[11px] text-muted">Last event</p>
              <p className="text-xs text-fg font-medium mt-2 tabular-nums">
                {report.last_event_at
                  ? new Date(report.last_event_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: coupleTimezone,
                    })
                  : 'None'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-raised border border-line p-3.5 space-y-1.5 text-xs">
            <p className="text-accent font-medium">Active days per partner</p>
            <div className="flex items-center justify-between">
              <span className="text-fg">{myName} (you)</span>
              <span className="text-muted tabular-nums">
                {report.active_days_by_partner[meId] ?? 0} days
              </span>
            </div>
            {partnerId && (
              <div className="flex items-center justify-between">
                <span className="text-fg">{partnerName || 'Partner'}</span>
                <span className="text-muted tabular-nums">
                  {report.active_days_by_partner[partnerId] ?? 0} days
                </span>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-raised border border-line p-3.5 space-y-1.5 text-xs">
            <p className="text-accent font-medium">Counts by event type</p>
            {Object.entries(report.counts_by_type).map(([eventType, count]) => (
              <div key={eventType} className="flex items-center justify-between gap-2">
                <span className="text-fg truncate">{eventType}</span>
                <span className="text-muted tabular-nums shrink-0">{count}</span>
              </div>
            ))}
          </div>

          <p className="text-xs text-muted">
            Pattern checks need at least {minPulseDays} days with a pulse per person.
          </p>
        </div>
      )}
    </section>
  );
}
