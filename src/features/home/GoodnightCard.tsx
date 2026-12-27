import { useEffect, useState } from 'react';
import { Check, Moon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useNowMs } from '../../lib/ticker';
import type { GoodnightNoteRow, Profile } from '../../types';
import { Button, Card } from '../../ui';

interface GoodnightCardProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
}

interface StreakPayload {
  current_run: number;
  best_run: number;
  today_date: string;
}

function getLocalHour(epochMs: number, timeZone: string): number {
  try {
    const part = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      hour: '2-digit',
    })
      .formatToParts(new Date(epochMs))
      .find((p) => p.type === 'hour')?.value;
    const h = Number(part ?? 0);
    return h === 24 ? 0 : h;
  } catch {
    return 0;
  }
}

/** Quiet evening card shown on Home after 20:00 in the couple timezone. */
export function GoodnightCard({
  coupleId,
  coupleTimezone,
  todayIso,
  me,
  partner,
}: GoodnightCardProps) {
  const nowMs = useNowMs();
  const isEvening = getLocalHour(nowMs, coupleTimezone) >= 20;

  const [notes, setNotes] = useState<GoodnightNoteRow[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [streak, setStreak] = useState<StreakPayload | null>(null);
  const [hideStreaks, setHideStreaks] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEvening) return;
    let active = true;

    async function load() {
      const [notesRes, streakRes, settingsRes] = await Promise.all([
        supabase
          .from('goodnight_notes')
          .select('*')
          .eq('couple_id', coupleId)
          .eq('night_date', todayIso),
        supabase.rpc('goodnight_streak', { p_couple: coupleId }),
        supabase
          .from('user_settings')
          .select('hide_streaks')
          .eq('user_id', me.id)
          .maybeSingle(),
      ]);

      if (!active) return;
      if (notesRes.data) {
        setNotes(notesRes.data);
        const mine = notesRes.data.find((n) => n.user_id === me.id);
        if (mine?.note) setNoteDraft(mine.note);
      }
      if (streakRes.data) {
        setStreak(streakRes.data as unknown as StreakPayload);
      }
      if (settingsRes.data) {
        setHideStreaks(settingsRes.data.hide_streaks);
      }
    }

    void load();

    const channel = supabase
      .channel(`goodnight-${coupleId}-${todayIso}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'goodnight_notes',
          filter: `couple_id=eq.${coupleId}`,
        },
        () => {
          void load();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [coupleId, isEvening, me.id, todayIso]);

  if (!isEvening) return null;

  const myNote = notes.find((n) => n.user_id === me.id) ?? null;
  const partnerNote = notes.find((n) => n.user_id !== me.id) ?? null;
  const partnerName = partner?.display_name || 'Partner';

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);

    const { data, error: upsertErr } = await supabase
      .from('goodnight_notes')
      .upsert(
        {
          couple_id: coupleId,
          user_id: me.id,
          night_date: todayIso,
          note: noteDraft.trim() || null,
        },
        { onConflict: 'user_id,night_date' }
      )
      .select('*')
      .single();

    if (upsertErr) {
      setSaving(false);
      setError(upsertErr.message);
      return;
    }

    if (data) {
      setNotes((prev) => {
        const rest = prev.filter((n) => n.user_id !== me.id);
        return [...rest, data];
      });
    }

    const { data: streakData } = await supabase.rpc('goodnight_streak', {
      p_couple: coupleId,
    });
    if (streakData) setStreak(streakData as unknown as StreakPayload);

    setSaving(false);
    setSaved(true);
  }

  async function handleToggleHideStreaks() {
    const next = !hideStreaks;
    setHideStreaks(next);
    const { error: updErr } = await supabase.from('user_settings').upsert(
      {
        user_id: me.id,
        hide_streaks: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (updErr) {
      setHideStreaks(!next);
      setError(updErr.message);
    }
  }

  return (
    <Card className="space-y-3 border-line p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-accent flex items-center gap-1.5">
          <Moon className="w-3.5 h-3.5 shrink-0" /> Goodnight
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={!hideStreaks}
          onClick={() => void handleToggleHideStreaks()}
          className="min-h-[40px] px-2.5 rounded-lg text-xs text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer tactile-press"
        >
          {hideStreaks ? 'Show runs' : 'Hide runs'}
        </button>
      </div>

      {!hideStreaks && streak && (
        <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="surface-raised rounded-xl px-3 py-2 flex items-center justify-between">
            <span className="text-muted">Current run</span>
            <strong className="text-fg">{streak.current_run}</strong>
          </div>
          <div className="surface-raised rounded-xl px-3 py-2 flex items-center justify-between">
            <span className="text-muted">Best run</span>
            <strong className="text-accent">{streak.best_run}</strong>
          </div>
        </div>
      )}

      {partnerNote && (
        <div className="rounded-xl bg-raised border border-line px-3.5 py-2.5 text-xs">
          <p className="text-accent font-medium">{partnerName}</p>
          <p className="text-fg mt-0.5 break-words">{partnerNote.note || 'Checked in for the night.'}</p>
        </div>
      )}

      <form onSubmit={(e) => void handleSaveNote(e)} className="space-y-2">
        <input
          type="text"
          maxLength={140}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="Short goodnight note (optional)"
          className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        <Button type="submit" variant="secondary" disabled={saving} className="w-full">
          {saved ? (
            <>
              <Check className="w-3.5 h-3.5 text-accent" /> Saved
            </>
          ) : myNote ? (
            'Update note'
          ) : (
            'Say goodnight'
          )}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-xs text-fg">
          {error}
        </p>
      )}
    </Card>
  );
}
