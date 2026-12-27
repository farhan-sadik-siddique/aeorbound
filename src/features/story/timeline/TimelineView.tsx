import { useEffect, useState } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { Profile, TimelineEntryRow, TimelineFeedRow } from '../../../types';
import { Button, Card, EmptyState } from '../../../ui';
import {
  TIMELINE_KIND_LABELS,
  filterTimelineByKind,
  groupTimelineByYearAndMonth,
} from './timelineLogic';

interface TimelineViewProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
}

const FILTER_KINDS = ['all', 'entry', 'milestone', 'letter', 'bucket', 'promise', 'fund'] as const;

export function TimelineView({ coupleId, todayIso, me }: TimelineViewProps) {
  const [feed, setFeed] = useState<TimelineFeedRow[]>([]);
  const [entries, setEntries] = useState<TimelineEntryRow[]>([]);
  const [kindFilter, setKindFilter] = useState<string>('all');

  const [entryDate, setEntryDate] = useState(todayIso);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const [feedRes, entriesRes] = await Promise.all([
        supabase.rpc('timeline_feed', {
          p_from: '1900-01-01',
          p_to: todayIso,
        }),
        supabase
          .from('timeline_entries')
          .select('*')
          .eq('couple_id', coupleId)
          .is('deleted_at', null)
          .order('entry_date', { ascending: false }),
      ]);

      if (!active) return;
      const err = feedRes.error || entriesRes.error;
      if (err) {
        setError(err.message);
      } else {
        setFeed(feedRes.data ?? []);
        setEntries(entriesRes.data ?? []);
      }
      setLoading(false);
    }

    void load();

    const channel = supabase
      .channel(`timeline-${coupleId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'timeline_entries', filter: `couple_id=eq.${coupleId}` },
        () => {
          void load();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [coupleId, todayIso]);

  async function handleAddEntry(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !entryDate) return;
    setSaving(true);
    setError(null);

    const id = crypto.randomUUID();
    const { data, error: insErr } = await supabase
      .from('timeline_entries')
      .insert({
        id,
        couple_id: coupleId,
        entry_date: entryDate,
        title: cleanTitle,
        body: body.trim(),
        created_by: me.id,
      })
      .select('*')
      .single();

    setSaving(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }

    if (data) {
      setEntries((prev) => [data, ...prev]);
      setFeed((prev) => [
        { kind: 'entry', item_date: data.entry_date, title: data.title, ref_id: data.id },
        ...prev,
      ]);
      setTitle('');
      setBody('');
    }
  }

  async function handleSoftDeleteEntry(id: string) {
    setSaving(true);
    setError(null);
    const { error: updErr } = await supabase
      .from('timeline_entries')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    setSaving(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setEntries((prev) => prev.filter((item) => item.id !== id));
    setFeed((prev) => prev.filter((item) => !(item.kind === 'entry' && item.ref_id === id)));
  }

  const bodyById = new Map(entries.map((entry) => [entry.id, entry.body]));
  const filtered = filterTimelineByKind(feed, kindFilter);
  const grouped = groupTimelineByYearAndMonth(filtered);

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <p className="text-xs text-accent">Add an entry</p>
        <form onSubmit={(e) => void handleAddEntry(e)} className="space-y-2.5">
          <input
            type="date"
            aria-label="Entry date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <input
            type="text"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <textarea
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Notes about the day (optional)"
            className="w-full rounded-xl bg-page border border-line p-3.5 text-base text-fg placeholder:text-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={saving || !title.trim() || !entryDate}
            className="w-full"
          >
            <Plus className="w-4 h-4" /> Save entry
          </Button>
        </form>
      </Card>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter timeline by kind">
        {FILTER_KINDS.map((k) => {
          const active = kindFilter === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={active}
              onClick={() => setKindFilter(k)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium border transition duration-[var(--duration-fast)] ease-slow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                active
                  ? 'bg-accent text-on-accent border-accent'
                  : 'bg-surface text-muted border-line hover:text-fg'
              }`}
            >
              {TIMELINE_KIND_LABELS[k] ?? k}
            </button>
          );
        })}
      </div>

      {error && (
        <Card className="border-accent-alt flex items-start gap-2.5" role="alert">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-xs text-fg">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card className="text-center py-8">
          <p className="text-xs text-muted">Loading timeline...</p>
        </Card>
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={<Plus className="w-5 h-5" />}
          title="No records yet"
          description="Entries, special days, unlocked letters, completed bucket items, redeemed promises, and reached funds appear here."
        />
      ) : (
        <div className="space-y-6">
          {grouped.map((yearGroup) => (
            <section key={yearGroup.year} className="space-y-4">
              <div className="flex items-center gap-3 border-b border-line pb-1.5">
                <h3 className="font-display text-2xl font-semibold text-fg tabular-nums">
                  {yearGroup.year}
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-raised border border-line text-muted tabular-nums">
                  {yearGroup.months.reduce((sum, m) => sum + m.items.length, 0)}
                </span>
              </div>
              {yearGroup.months.map((monthGroup) => (
                <div key={monthGroup.yearMonth} className="space-y-2.5">
                  <p className="text-xs font-medium text-accent tracking-wide">{monthGroup.monthLabel}</p>
                  <ul className="timeline-rail space-y-2.5">
                    {monthGroup.items.map((item) => {
                      const entryBody = item.kind === 'entry' ? bodyById.get(item.ref_id) : '';
                      const isHighlight = item.kind === 'milestone' || item.kind === 'letter';
                      return (
                        <li
                          key={`${item.kind}-${item.ref_id}`}
                          className="relative surface-card rounded-2xl p-3.5 sm:p-4 space-y-1.5"
                        >
                          <span
                            className={`timeline-dot ${isHighlight ? 'timeline-dot-milestone' : ''}`}
                            aria-hidden="true"
                          />
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="text-muted tabular-nums">{item.item_date}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full border ${
                                    isHighlight
                                      ? 'bg-raised border-accent text-accent font-medium'
                                      : 'bg-raised border-line text-muted'
                                  }`}
                                >
                                  {TIMELINE_KIND_LABELS[item.kind] ?? item.kind}
                                </span>
                              </div>
                              <p className="font-display text-lg sm:text-xl text-fg leading-snug break-words">
                                {item.title}
                              </p>
                            </div>
                            {item.kind === 'entry' && (
                              <Button
                                variant="ghost"
                                aria-label={`Remove ${item.title}`}
                                onClick={() => void handleSoftDeleteEntry(item.ref_id)}
                                className="px-2 min-h-[44px] min-w-[44px] shrink-0 tactile-press"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                          {entryBody && (
                            <p className="text-xs text-muted whitespace-pre-wrap leading-relaxed break-words">
                              {entryBody}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
