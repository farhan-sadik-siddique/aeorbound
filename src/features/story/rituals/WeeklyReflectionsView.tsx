import { useEffect, useState } from 'react';
import { AlertCircle, Check, Lock, Unlock } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { Profile } from '../../../types';
import type { WeeklyReflectionRow } from '../../../types/stage23';
import { Button, Card } from '../../../ui';
import { getMondayWeekStartIso } from './ritualsLogic';

interface WeeklyReflectionsViewProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
}

interface ReflectionPairResponse {
  week_start: string;
  both_submitted: boolean;
  partner_submitted: boolean;
  my_reflection: WeeklyReflectionRow | null;
  partner_reflection: WeeklyReflectionRow | null;
}

export function WeeklyReflectionsView({
  coupleId,
  todayIso,
  me,
  partner,
}: WeeklyReflectionsViewProps) {
  const weekStart = getMondayWeekStartIso(todayIso);
  const partnerName = partner?.display_name || 'your partner';

  const [pair, setPair] = useState<ReflectionPairResponse | null>(null);
  const [wentWell, setWentWell] = useState('');
  const [wasHard, setWasHard] = useState('');
  const [intention, setIntention] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error: rpcErr } = await supabase.rpc('get_weekly_reflection_pair', {
        p_week_start: weekStart,
      });
      if (!active) return;
      if (rpcErr) {
        setError(rpcErr.message);
        setLoading(false);
        return;
      }
      const parsed = data as unknown as ReflectionPairResponse;
      setPair(parsed);
      if (parsed?.my_reflection) {
        setWentWell(parsed.my_reflection.went_well);
        setWasHard(parsed.my_reflection.was_hard);
        setIntention(parsed.my_reflection.intention);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [weekStart]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!wentWell.trim() && !wasHard.trim() && !intention.trim()) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    const { error: upsertErr } = await supabase.from('weekly_reflections').upsert(
      {
        couple_id: coupleId,
        user_id: me.id,
        week_start: weekStart,
        went_well: wentWell.trim(),
        was_hard: wasHard.trim(),
        intention: intention.trim(),
        submitted_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,week_start' }
    );

    if (upsertErr) {
      setSaving(false);
      setError(upsertErr.message);
      return;
    }

    const { data, error: rpcErr } = await supabase.rpc('get_weekly_reflection_pair', {
      p_week_start: weekStart,
    });
    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setPair(data as unknown as ReflectionPairResponse);
    setSavedNotice(true);
  }

  const locked = Boolean(pair?.both_submitted);

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-accent tabular-nums">Week of {weekStart}</p>
          <span className="text-xs text-muted inline-flex items-center gap-1">
            {locked ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-accent" /> Revealed and locked
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-accent" /> Blind reveal
              </>
            )}
          </span>
        </div>
        <p className="text-xs text-muted">
          Each entry stays hidden until both are saved. Once both are in, both lock.
        </p>
      </Card>

      {error && (
        <Card className="border-accent-alt flex items-start gap-2.5" role="alert">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-xs text-fg">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card className="text-center py-8">
          <p className="text-xs text-muted">Loading reflection...</p>
        </Card>
      ) : locked && pair?.my_reflection && pair?.partner_reflection ? (
        <div className="grid grid-cols-1 gap-3">
          <Card className="space-y-3 border-line">
            <p className="text-xs text-accent">{me.display_name} (you)</p>
            <div className="space-y-2 text-xs">
              <div>
                <p className="text-muted">What went well</p>
                <p className="text-fg whitespace-pre-wrap mt-0.5">{pair.my_reflection.went_well}</p>
              </div>
              <div>
                <p className="text-muted">What was hard</p>
                <p className="text-fg whitespace-pre-wrap mt-0.5">{pair.my_reflection.was_hard}</p>
              </div>
              <div>
                <p className="text-muted">Intention</p>
                <p className="text-fg whitespace-pre-wrap mt-0.5">{pair.my_reflection.intention}</p>
              </div>
            </div>
          </Card>

          <Card className="space-y-3 border-accent">
            <p className="text-xs text-accent">{partnerName}</p>
            <div className="space-y-2 text-xs">
              <div>
                <p className="text-muted">What went well</p>
                <p className="text-fg whitespace-pre-wrap mt-0.5">
                  {pair.partner_reflection.went_well}
                </p>
              </div>
              <div>
                <p className="text-muted">What was hard</p>
                <p className="text-fg whitespace-pre-wrap mt-0.5">
                  {pair.partner_reflection.was_hard}
                </p>
              </div>
              <div>
                <p className="text-muted">Intention</p>
                <p className="text-fg whitespace-pre-wrap mt-0.5">
                  {pair.partner_reflection.intention}
                </p>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <Card className="space-y-3.5">
          {pair?.partner_submitted && !pair?.my_reflection && (
            <p className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg">
              {partnerName} already saved this week. Save yours to reveal both.
            </p>
          )}
          {pair?.my_reflection && !pair?.both_submitted && (
            <p className="rounded-xl bg-raised border border-line px-3 py-2 text-xs text-muted">
              Saved. Waiting for {partnerName}. You can still edit until both are in.
            </p>
          )}

          <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <label htmlFor="wr-well" className="text-fg">What went well</label>
                <span className="text-muted tabular-nums">{wentWell.length}/600</span>
              </div>
              <textarea
                id="wr-well"
                rows={3}
                maxLength={600}
                value={wentWell}
                onChange={(e) => setWentWell(e.target.value)}
                className="w-full rounded-xl bg-page border border-line p-3 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <label htmlFor="wr-hard" className="text-fg">What was hard</label>
                <span className="text-muted tabular-nums">{wasHard.length}/600</span>
              </div>
              <textarea
                id="wr-hard"
                rows={3}
                maxLength={600}
                value={wasHard}
                onChange={(e) => setWasHard(e.target.value)}
                className="w-full rounded-xl bg-page border border-line p-3 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <label htmlFor="wr-intent" className="text-fg">One intention</label>
                <span className="text-muted tabular-nums">{intention.length}/300</span>
              </div>
              <textarea
                id="wr-intent"
                rows={2}
                maxLength={300}
                value={intention}
                onChange={(e) => setIntention(e.target.value)}
                className="w-full rounded-xl bg-page border border-line p-3 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <Button type="submit" variant="primary" disabled={saving} className="w-full">
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4" /> Reflection saved
                </>
              ) : saving ? (
                'Saving...'
              ) : pair?.my_reflection ? (
                'Update reflection'
              ) : (
                'Save reflection'
              )}
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
