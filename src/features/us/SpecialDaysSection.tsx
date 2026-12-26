import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  countdownTo,
  daysUntilNextOccurrence,
  getNextOccurrenceIso,
  padTwo,
} from '../../lib/dates';
import { useNowMs } from '../../lib/ticker';
import type { MilestoneItem } from '../../types';

interface SpecialDaysSectionProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  userId: string;
  milestones: MilestoneItem[];
  onMilestonesChange: (next: MilestoneItem[]) => void;
}

export function SpecialDaysSection({
  coupleId,
  coupleTimezone,
  todayIso,
  userId,
  milestones,
  onMilestonesChange,
}: SpecialDaysSectionProps) {
  const [mTitle, setMTitle] = useState('');
  const [mDate, setMDate] = useState('');
  const [mCategory, setMCategory] = useState('anniversary');
  const [mRecurring, setMRecurring] = useState(true);

  const nowMs = useNowMs();

  async function handleAddMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!mTitle.trim() || !mDate) return;
    const { data, error } = await supabase
      .from('milestones')
      .insert({
        couple_id: coupleId,
        created_by: userId,
        title: mTitle.trim(),
        milestone_date: mDate,
        category: mCategory,
        recurring: mRecurring,
      })
      .select()
      .single();
    if (!error && data) {
      onMilestonesChange([...milestones, data as MilestoneItem]);
      setMTitle('');
      setMDate('');
    }
  }

  async function handleDeleteMilestone(id: string) {
    await supabase.from('milestones').delete().eq('id', id);
    onMilestonesChange(milestones.filter((m) => m.id !== id));
  }

  const sortedMilestones = [...milestones].sort(
    (a, b) =>
      daysUntilNextOccurrence(a.milestone_date, a.recurring, todayIso) -
      daysUntilNextOccurrence(b.milestone_date, b.recurring, todayIso)
  );

  return (
    <div className="space-y-4">
      <form onSubmit={handleAddMilestone} className="surface-card rounded-2xl p-4 space-y-3">
        <p className="text-xs text-accent">
          Add a birthday, anniversary, or first
        </p>
        <input
          type="text"
          required
          value={mTitle}
          onChange={(e) => setMTitle(e.target.value)}
          placeholder="For example, birthday, first date, anniversary"
          className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            required
            value={mDate}
            onChange={(e) => setMDate(e.target.value)}
            className="min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
          />
          <select
            value={mCategory}
            onChange={(e) => setMCategory(e.target.value)}
            className="min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
          >
            <option value="anniversary">Anniversary</option>
            <option value="birthday">Birthday</option>
            <option value="first">First</option>
            <option value="trip">Trip or date</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted min-h-[44px] cursor-pointer">
          <input
            type="checkbox"
            checked={mRecurring}
            onChange={(e) => setMRecurring(e.target.checked)}
            className="accent-accent w-4 h-4"
          />
          Repeats every year
        </label>
        <button
          type="submit"
          className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add date
        </button>
      </form>

      <div className="space-y-2.5">
        {sortedMilestones.length === 0 ? (
          <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
            Add both of your birthdays, your anniversary, and other dates worth keeping.
          </div>
        ) : (
          sortedMilestones.map((m) => {
            const daysLeft = daysUntilNextOccurrence(m.milestone_date, m.recurring, todayIso);
            const nextIso = getNextOccurrenceIso(m.milestone_date, m.recurring, todayIso);
            const cd = nextIso ? countdownTo(nextIso, nowMs, coupleTimezone) : null;
            return (
              <div
                key={m.id}
                className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <span className="text-xs text-accent">
                    {m.category}
                  </span>
                  <p className="font-display text-xl text-fg font-semibold">{m.title}</p>
                  <p className="text-xs text-muted tabular-nums">{m.milestone_date}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    role="timer"
                    aria-live="off"
                    className="px-2.5 py-1 rounded-full bg-raised border border-line text-[11px] font-semibold text-accent tabular-nums"
                  >
                    {daysLeft === 0
                      ? 'Today'
                      : daysLeft > 0 && cd && !cd.reached
                      ? `${cd.days}d ${padTwo(cd.hours)}h ${padTwo(cd.minutes)}m ${padTwo(cd.seconds)}s`
                      : daysLeft > 0
                      ? `In ${daysLeft}d`
                      : `${Math.abs(daysLeft)}d ago`}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMilestone(m.id)}
                    aria-label={`Delete ${m.title}`}
                    className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
