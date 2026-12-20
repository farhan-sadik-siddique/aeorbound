import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { Profile } from '../../../types';
import type { MonthlyReviewRow } from '../../../types/stage23';
import { Button, Card, EmptyState } from '../../../ui';
import {
  MAX_MONTHLY_INTENTION,
  MAX_MONTHLY_WAS_HARD,
  MAX_MONTHLY_WENT_WELL,
  formatMonthLabel,
  getReviewMonthStartIso,
  isInMonthlyReviewWindow,
} from './reviewsLogic';

interface MonthlyReviewsViewProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
}

interface MonthlyReviewPairPayload {
  month: string;
  both_submitted: boolean;
  partner_submitted: boolean;
  my_review: MonthlyReviewRow | null;
  partner_review: MonthlyReviewRow | null;
}

function isMonthlyReviewPairPayload(value: unknown): value is MonthlyReviewPairPayload {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.both_submitted === 'boolean' &&
    typeof obj.partner_submitted === 'boolean'
  );
}

export function MonthlyReviewsView({
  coupleId,
  todayIso,
  me,
  partner,
}: MonthlyReviewsViewProps) {
  const activeMonth = getReviewMonthStartIso(todayIso);
  const inWindow = isInMonthlyReviewWindow(todayIso);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [pair, setPair] = useState<MonthlyReviewPairPayload | null>(null);
  const [pastMonths, setPastMonths] = useState<MonthlyReviewRow[]>([]);

  const [wentWell, setWentWell] = useState('');
  const [wasHard, setWasHard] = useState('');
  const [intention, setIntention] = useState('');

  async function refresh() {
    setErrorMsg(null);
    const [pairRes, pastRes] = await Promise.all([
      supabase.rpc('get_monthly_review_pair', { p_month: activeMonth }),
      supabase
        .from('monthly_reviews')
        .select('*')
        .eq('couple_id', coupleId)
        .eq('user_id', me.id)
        .lt('month', activeMonth)
        .order('month', { ascending: false })
        .limit(12),
    ]);

    if (pairRes.error || !isMonthlyReviewPairPayload(pairRes.data)) {
      setErrorMsg('Could not load monthly review. Try again.');
      setLoading(false);
      return;
    }

    setPair(pairRes.data);
    if (pairRes.data.my_review) {
      setWentWell(pairRes.data.my_review.went_well);
      setWasHard(pairRes.data.my_review.was_hard);
      setIntention(pairRes.data.my_review.intention);
    }
    if (!pastRes.error && pastRes.data) {
      setPastMonths(pastRes.data as MonthlyReviewRow[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      const [pairRes, pastRes] = await Promise.all([
        supabase.rpc('get_monthly_review_pair', { p_month: activeMonth }),
        supabase
          .from('monthly_reviews')
          .select('*')
          .eq('couple_id', coupleId)
          .eq('user_id', me.id)
          .lt('month', activeMonth)
          .order('month', { ascending: false })
          .limit(12),
      ]);

      if (!active) return;
      if (pairRes.error || !isMonthlyReviewPairPayload(pairRes.data)) {
        setErrorMsg('Could not load monthly review. Try again.');
        setLoading(false);
        return;
      }

      setPair(pairRes.data);
      if (pairRes.data.my_review) {
        setWentWell(pairRes.data.my_review.went_well);
        setWasHard(pairRes.data.my_review.was_hard);
        setIntention(pairRes.data.my_review.intention);
      }
      if (!pastRes.error && pastRes.data) {
        setPastMonths(pastRes.data as MonthlyReviewRow[]);
      }
      setLoading(false);
    }

    void load();
    return () => {
      active = false;
    };
  }, [activeMonth, coupleId, me.id]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!pair || pair.both_submitted) return;
    setSaving(true);
    setErrorMsg(null);

    const { error } = await supabase.from('monthly_reviews').upsert(
      {
        couple_id: coupleId,
        user_id: me.id,
        month: activeMonth,
        went_well: wentWell.trim(),
        was_hard: wasHard.trim(),
        intention: intention.trim(),
      },
      { onConflict: 'user_id,month' }
    );

    if (error) {
      setErrorMsg('Could not save your monthly review. Try again.');
      setSaving(false);
      return;
    }

    await refresh();
    setSaving(false);
  }

  const locked = Boolean(pair?.both_submitted);
  const mySubmitted = Boolean(pair?.my_review);
  const partnerName = partner?.display_name ?? 'partner';

  return (
    <div className="space-y-4">
      <Card className="space-y-1.5">
        <h3 className="font-display text-2xl font-semibold text-fg">Monthly review</h3>
        <p className="text-xs text-muted leading-relaxed">
          {formatMonthLabel(activeMonth)}.{' '}
          {inWindow
            ? 'Window open now (last 3 days of the month through day 7).'
            : 'Opens during the last 3 days of the month through day 7. You can still write anytime.'}
        </p>
        <p className="text-xs text-muted leading-relaxed">
          Entries stay private until both people submit, then lock together.
        </p>
      </Card>

      {errorMsg && (
        <Card className="border-accent-alt text-xs text-fg" role="alert">
          {errorMsg}
        </Card>
      )}

      {loading ? (
        <Card className="text-xs text-muted">Loading monthly review.</Card>
      ) : locked && pair?.my_review && pair?.partner_review ? (
        <Card className="space-y-3">
          <p className="text-xs text-accent">
            Revealed and locked for {formatMonthLabel(activeMonth)}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-raised border border-line p-3 space-y-2">
              <p className="text-xs font-medium text-fg">{me.display_name}</p>
              <div>
                <p className="text-xs text-muted">What went well</p>
                <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                  {pair.my_review.went_well || 'Left blank'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">What felt hard</p>
                <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                  {pair.my_review.was_hard || 'Left blank'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Intention for next month</p>
                <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                  {pair.my_review.intention || 'Left blank'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-raised border border-line p-3 space-y-2">
              <p className="text-xs font-medium text-fg">{partnerName}</p>
              <div>
                <p className="text-xs text-muted">What went well</p>
                <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                  {pair.partner_review.went_well || 'Left blank'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">What felt hard</p>
                <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                  {pair.partner_review.was_hard || 'Left blank'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Intention for next month</p>
                <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                  {pair.partner_review.intention || 'Left blank'}
                </p>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="space-y-4">
          {mySubmitted && !pair?.both_submitted && (
            <p className="text-xs text-fg bg-raised border border-line rounded-xl px-3 py-2.5">
              Saved. Waiting for {partnerName} to submit before both entries reveal.
            </p>
          )}
          {!mySubmitted && pair?.partner_submitted && (
            <p className="text-xs text-accent">
              {partnerName} has submitted for {formatMonthLabel(activeMonth)}.
            </p>
          )}

          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="mr-well" className="text-xs text-muted">
                  What went well
                </label>
                <span className="text-xs text-muted tabular-nums">
                  {wentWell.length}/{MAX_MONTHLY_WENT_WELL}
                </span>
              </div>
              <textarea
                id="mr-well"
                rows={3}
                maxLength={MAX_MONTHLY_WENT_WELL}
                value={wentWell}
                onChange={(e) => setWentWell(e.target.value)}
                className="w-full min-h-[88px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="mr-hard" className="text-xs text-muted">
                  What felt hard
                </label>
                <span className="text-xs text-muted tabular-nums">
                  {wasHard.length}/{MAX_MONTHLY_WAS_HARD}
                </span>
              </div>
              <textarea
                id="mr-hard"
                rows={3}
                maxLength={MAX_MONTHLY_WAS_HARD}
                value={wasHard}
                onChange={(e) => setWasHard(e.target.value)}
                className="w-full min-h-[88px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="mr-intention" className="text-xs text-muted">
                  Intention for next month
                </label>
                <span className="text-xs text-muted tabular-nums">
                  {intention.length}/{MAX_MONTHLY_INTENTION}
                </span>
              </div>
              <input
                id="mr-intention"
                type="text"
                maxLength={MAX_MONTHLY_INTENTION}
                value={intention}
                onChange={(e) => setIntention(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <Button type="submit" variant="primary" disabled={saving} className="w-full">
              {saving ? 'Saving' : mySubmitted ? 'Update draft' : 'Submit review'}
            </Button>
          </form>
        </Card>
      )}

      {!loading && pastMonths.length === 0 ? (
        <EmptyState
          title="No earlier monthly reviews"
          description="Your submitted reviews from previous months appear here."
        />
      ) : (
        pastMonths.length > 0 && (
          <Card className="space-y-2.5">
            <p className="text-xs text-accent">Earlier reviews</p>
            <ul className="space-y-2">
              {pastMonths.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl bg-raised border border-line p-3 space-y-1 text-xs"
                >
                  <p className="text-accent tabular-nums">{formatMonthLabel(item.month)}</p>
                  {item.intention && <p className="text-fg">{item.intention}</p>}
                </li>
              ))}
            </ul>
          </Card>
        )
      )}
    </div>
  );
}
