import { useState } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { CycleStatus } from '../../lib/cycle';
import { getTodayIsoInTimezone } from '../../lib/dates';
import { recordEvent } from '../../lib/events';
import { DEFAULT_PHASE_PLAYBOOKS } from '../../data/prompts';
import type { CycleEvent, Profile } from '../../types';

interface CycleStatusBannerProps {
  coupleTimezone: string;
  me: Profile;
  isIrregular: boolean;
  status: CycleStatus | null;
  onProfileUpdated: (p: Profile) => void;
  onCycleEventAdded: (event: CycleEvent) => void;
}

export function CycleStatusBanner({
  coupleTimezone,
  me,
  isIrregular,
  status,
  onProfileUpdated,
  onCycleEventAdded,
}: CycleStatusBannerProps) {
  const [showLogForm, setShowLogForm] = useState(false);
  const [periodStart, setPeriodStart] = useState(() => getTodayIsoInTimezone(coupleTimezone));
  const [periodFlow, setPeriodFlow] = useState<'light' | 'medium' | 'heavy' | 'spotting'>('medium');
  const [periodNotes, setPeriodNotes] = useState('');

  async function handleToggleIrregular() {
    const next = !me.irregular_cycle_mode;
    const { data, error } = await supabase
      .from('profiles')
      .update({ irregular_cycle_mode: next, cycle_module_enabled: true })
      .eq('id', me.id)
      .select()
      .single();
    if (!error && data) onProfileUpdated(data as Profile);
  }

  async function handleAddPeriod(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase
      .from('cycle_events')
      .insert({
        owner_id: me.id,
        start_date: periodStart,
        flow: periodFlow,
        notes: periodNotes.trim() || null,
      })
      .select()
      .single();
    if (!error && data) {
      void recordEvent('cycle_event_logged', { kind: periodFlow, event_date: periodStart });
      onCycleEventAdded(data as CycleEvent);
      setPeriodNotes('');
      setShowLogForm(false);
    }
  }

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs font-medium text-accent">
            Current rhythm
          </p>
          {status ? (
            <>
              <h3 className="font-display text-2xl sm:text-3xl text-fg font-semibold break-words">
                {isIrregular
                  ? `Day ${status.cycleDay}`
                  : DEFAULT_PHASE_PLAYBOOKS[status.activePhase].label}
              </h3>
              <p className="text-xs text-muted mt-0.5 tabular-nums break-words">
                {isIrregular
                  ? 'Irregular-cycle mode on: relying on logged signals instead of fixed dates.'
                  : `Cycle day ${status.cycleDay} · Rolling average ${status.avgLength} days${
                      status.nextEstimateDays !== null && status.nextEstimateDays > 0
                        ? ` · Next estimate in about ${status.nextEstimateDays} days`
                        : ''
                    }`}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted mt-1 break-words">
              Log a period start date to start adaptive 4-phase tracking.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            if (!showLogForm) setPeriodStart(getTodayIsoInTimezone(coupleTimezone));
            setShowLogForm((v) => !v);
          }}
          className="min-h-[44px] btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Log period
        </button>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-muted min-h-[44px] cursor-pointer">
        <input
          type="checkbox"
          checked={me.irregular_cycle_mode}
          onChange={handleToggleIrregular}
          className="accent-accent w-4 h-4"
        />
        Irregular-cycle mode (useful for varying cycles)
      </label>

      {showLogForm && (
        <form
          onSubmit={handleAddPeriod}
          className="mt-4 pt-4 border-t border-line space-y-3 animate-fade-in"
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs text-muted mb-1">
                Start date
              </label>
              <input
                type="date"
                required
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">
                Flow
              </label>
              <select
                value={periodFlow}
                onChange={(e) =>
                  setPeriodFlow(e.target.value as 'light' | 'medium' | 'heavy' | 'spotting')
                }
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              >
                <option value="spotting">Spotting</option>
                <option value="light">Light</option>
                <option value="medium">Medium</option>
                <option value="heavy">Heavy</option>
              </select>
            </div>
          </div>
          <input
            type="text"
            value={periodNotes}
            onChange={(e) => setPeriodNotes(e.target.value)}
            placeholder="Optional note"
            className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] btn-primary py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
          >
            Save entry
          </button>
        </form>
      )}
    </div>
  );
}
