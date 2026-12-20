import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../../types';
import type {
  BucketItemRow,
  DreamContributionRow,
  DreamFundRow,
} from '../../types/stage22';
import { Button, Card, EmptyState, Tabs } from '../../ui';
import {
  SUPPORTED_CURRENCIES,
  computeBucketSwap,
  computeFundProgress,
  formatMinorMoney,
  parseMoneyToMinor,
} from './horizonsMath';

interface HorizonsViewProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
}

type HorizonsSection = 'bucket' | 'funds';

const HORIZONS_TABS: ReadonlyArray<{ key: HorizonsSection; label: string }> = [
  { key: 'bucket', label: 'Bucket list' },
  { key: 'funds', label: 'Dream funds' },
];

export function HorizonsView({ coupleId, todayIso, me }: HorizonsViewProps) {
  const [section, setSection] = useState<HorizonsSection>('bucket');
  const [bucketItems, setBucketItems] = useState<BucketItemRow[]>([]);
  const [funds, setFunds] = useState<DreamFundRow[]>([]);
  const [contributions, setContributions] = useState<DreamContributionRow[]>([]);

  const [bTitle, setBTitle] = useState('');
  const [bNotes, setBNotes] = useState('');

  const [fTitle, setFTitle] = useState('');
  const [fTarget, setFTarget] = useState('');
  const [fCurrency, setFCurrency] = useState('BDT');
  const [fDueOn, setFDueOn] = useState('');

  const [contribAmounts, setContribAmounts] = useState<Record<string, string>>({});
  const [contribNotes, setContribNotes] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadAll() {
      const [bRes, fRes, cRes] = await Promise.all([
        supabase
          .from('bucket_items')
          .select('*')
          .eq('couple_id', coupleId)
          .is('deleted_at', null)
          .order('position', { ascending: true }),
        supabase
          .from('dream_funds')
          .select('*')
          .eq('couple_id', coupleId)
          .is('deleted_at', null)
          .order('created_at', { ascending: false }),
        supabase
          .from('dream_contributions')
          .select('*')
          .eq('couple_id', coupleId)
          .is('deleted_at', null)
          .order('contributed_on', { ascending: false }),
      ]);

      if (!active) return;
      const firstErr = bRes.error || fRes.error || cRes.error;
      if (firstErr) {
        setError(firstErr.message);
      } else {
        setBucketItems(bRes.data ?? []);
        setFunds(fRes.data ?? []);
        setContributions(cRes.data ?? []);
      }
      setLoading(false);
    }

    void loadAll();

    const channel = supabase
      .channel(`horizons-${coupleId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bucket_items', filter: `couple_id=eq.${coupleId}` },
        () => {
          void loadAll();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'dream_funds', filter: `couple_id=eq.${coupleId}` },
        () => {
          void loadAll();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'dream_contributions',
          filter: `couple_id=eq.${coupleId}`,
        },
        () => {
          void loadAll();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [coupleId]);

  async function handleAddBucketItem(e: React.FormEvent) {
    e.preventDefault();
    const title = bTitle.trim();
    if (!title) return;
    setSaving(true);
    setError(null);
    const maxPos = bucketItems.reduce((m, item) => Math.max(m, item.position), 0);
    const newId = crypto.randomUUID();

    const { data, error: insErr } = await supabase
      .from('bucket_items')
      .insert({
        id: newId,
        couple_id: coupleId,
        title,
        notes: bNotes.trim() || null,
        position: maxPos + 1,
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
      setBucketItems((prev) => [...prev, data].sort((a, b) => a.position - b.position));
      setBTitle('');
      setBNotes('');
    }
  }

  async function handleMoveBucket(index: number, direction: 'up' | 'down') {
    const swaps = computeBucketSwap(bucketItems, index, direction);
    if (swaps.length !== 2) return;
    setSaving(true);
    setError(null);

    const [first, second] = swaps;
    const [r1, r2] = await Promise.all([
      supabase.from('bucket_items').update({ position: first.position }).eq('id', first.id),
      supabase.from('bucket_items').update({ position: second.position }).eq('id', second.id),
    ]);

    setSaving(false);
    const err = r1.error || r2.error;
    if (err) {
      setError(err.message);
      return;
    }

    setBucketItems((prev) =>
      prev
        .map((item) => {
          if (item.id === first.id) return { ...item, position: first.position };
          if (item.id === second.id) return { ...item, position: second.position };
          return item;
        })
        .sort((a, b) => a.position - b.position)
    );
  }

  async function handleToggleBucketDone(item: BucketItemRow) {
    setSaving(true);
    setError(null);
    const nextStatus = item.status === 'done' ? 'open' : 'done';
    const nextDoneAt = nextStatus === 'done' ? new Date().toISOString() : null;

    const { data, error: updErr } = await supabase
      .from('bucket_items')
      .update({ status: nextStatus, done_at: nextDoneAt })
      .eq('id', item.id)
      .select('*')
      .single();

    setSaving(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    if (data) {
      setBucketItems((prev) => prev.map((row) => (row.id === item.id ? data : row)));
    }
  }

  async function handleSoftDeleteBucket(id: string) {
    setSaving(true);
    setError(null);
    const { error: updErr } = await supabase
      .from('bucket_items')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    setSaving(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setBucketItems((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleCreateFund(e: React.FormEvent) {
    e.preventDefault();
    const title = fTitle.trim();
    const targetMinor = parseMoneyToMinor(fTarget, fCurrency);
    if (!title) return;
    if (targetMinor === null || targetMinor <= 0) {
      setError('Enter a valid positive target amount.');
      return;
    }
    setSaving(true);
    setError(null);

    const { data, error: insErr } = await supabase
      .from('dream_funds')
      .insert({
        id: crypto.randomUUID(),
        couple_id: coupleId,
        title,
        target_minor: targetMinor,
        currency: fCurrency,
        due_on: fDueOn || null,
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
      setFunds((prev) => [data, ...prev]);
      setFTitle('');
      setFTarget('');
      setFDueOn('');
    }
  }

  async function handleAddContribution(fund: DreamFundRow, e: React.FormEvent) {
    e.preventDefault();
    const rawAmount = contribAmounts[fund.id] ?? '';
    const amountMinor = parseMoneyToMinor(rawAmount, fund.currency, { allowNegative: true });
    if (amountMinor === null || amountMinor === 0) {
      setError('Enter a non-zero amount matching the currency precision.');
      return;
    }
    setSaving(true);
    setError(null);

    const { data, error: insErr } = await supabase
      .from('dream_contributions')
      .insert({
        id: crypto.randomUUID(),
        fund_id: fund.id,
        couple_id: coupleId,
        amount_minor: amountMinor,
        contributed_by: me.id,
        contributed_on: todayIso,
        note: (contribNotes[fund.id] ?? '').trim() || null,
      })
      .select('*')
      .single();

    setSaving(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    if (data) {
      setContributions((prev) => [data, ...prev]);
      setContribAmounts((prev) => ({ ...prev, [fund.id]: '' }));
      setContribNotes((prev) => ({ ...prev, [fund.id]: '' }));
    }
  }

  async function handleSoftDeleteContribution(id: string) {
    setSaving(true);
    setError(null);
    const { error: updErr } = await supabase
      .from('dream_contributions')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    setSaving(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setContributions((prev) => prev.filter((row) => row.id !== id));
  }

  return (
    <div className="space-y-4">
      <Tabs
        items={HORIZONS_TABS}
        value={section}
        onChange={(next) => {
          setSection(next);
          setError(null);
        }}
        ariaLabel="Horizons sections"
      />

      {error && (
        <Card className="border-accent-alt flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-xs text-fg">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card className="text-center py-8">
          <p className="text-xs text-muted">Loading Horizons...</p>
        </Card>
      ) : section === 'bucket' ? (
        <div className="space-y-4">
          <Card className="space-y-2.5">
            <p className="text-xs text-accent">Add a shared idea</p>
            <form onSubmit={(e) => void handleAddBucketItem(e)} className="space-y-2">
              <input
                type="text"
                maxLength={120}
                value={bTitle}
                onChange={(e) => setBTitle(e.target.value)}
                placeholder="What would you like to do together?"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <input
                type="text"
                maxLength={500}
                value={bNotes}
                onChange={(e) => setBNotes(e.target.value)}
                placeholder="Optional note"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={saving || !bTitle.trim()}
                className="w-full"
              >
                <Plus className="w-4 h-4" /> Add to bucket list
              </Button>
            </form>
          </Card>

          {bucketItems.length === 0 ? (
            <EmptyState
              title="Bucket list is empty"
              description="Add places, trips, or small projects you want to do together."
            />
          ) : (
            <div className="space-y-2.5">
              {bucketItems.map((item, idx) => (
                <Card key={item.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          item.status === 'done' ? 'text-muted line-through' : 'text-fg'
                        }`}
                      >
                        {item.title}
                      </p>
                      {item.notes && (
                        <p className="text-xs text-muted mt-0.5">{item.notes}</p>
                      )}
                    </div>
                    <span className="text-xs text-muted shrink-0 capitalize">
                      {item.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      variant="secondary"
                      disabled={saving || idx === 0}
                      aria-label={`Move ${item.title} up`}
                      onClick={() => void handleMoveBucket(idx, 'up')}
                      className="px-3 text-xs"
                    >
                      <ArrowUp className="w-3.5 h-3.5" /> Up
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={saving || idx === bucketItems.length - 1}
                      aria-label={`Move ${item.title} down`}
                      onClick={() => void handleMoveBucket(idx, 'down')}
                      className="px-3 text-xs"
                    >
                      <ArrowDown className="w-3.5 h-3.5" /> Down
                    </Button>
                    <Button
                      variant={item.status === 'done' ? 'secondary' : 'primary'}
                      disabled={saving}
                      onClick={() => void handleToggleBucketDone(item)}
                      className="px-3 text-xs flex-1 min-w-[96px]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {item.status === 'done' ? 'Reopen' : 'Mark done'}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={saving}
                      aria-label={`Remove ${item.title}`}
                      onClick={() => void handleSoftDeleteBucket(item.id)}
                      className="px-3 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <Card className="space-y-2.5">
            <p className="text-xs text-accent">Start a dream fund</p>
            <form onSubmit={(e) => void handleCreateFund(e)} className="space-y-2">
              <input
                type="text"
                maxLength={120}
                value={fTitle}
                onChange={(e) => setFTitle(e.target.value)}
                placeholder="Goal name (for example, Weekend trip)"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={fTarget}
                  onChange={(e) => setFTarget(e.target.value)}
                  placeholder="Target amount"
                  className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                />
                <select
                  aria-label="Currency"
                  value={fCurrency}
                  onChange={(e) => setFCurrency(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
                >
                  {SUPPORTED_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="date"
                aria-label="Optional target date"
                value={fDueOn}
                onChange={(e) => setFDueOn(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg focus:border-accent"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={saving || !fTitle.trim() || !fTarget.trim()}
                className="w-full"
              >
                <Plus className="w-4 h-4" /> Create fund
              </Button>
            </form>
          </Card>

          {funds.length === 0 ? (
            <EmptyState
              title="No dream funds yet"
              description="Track savings toward shared plans with minor-unit precision."
            />
          ) : (
            <div className="space-y-3">
              {funds.map((fund) => {
                const fundContribs = contributions.filter((c) => c.fund_id === fund.id);
                const progress = computeFundProgress(fund.target_minor, fundContribs, todayIso);
                return (
                  <Card key={fund.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-xl text-fg">{fund.title}</p>
                        <p className="text-xs text-muted tabular-nums">
                          {formatMinorMoney(progress.savedMinor, fund.currency)} of{' '}
                          {formatMinorMoney(fund.target_minor, fund.currency)}
                        </p>
                      </div>
                      <span className="text-sm font-semibold text-accent tabular-nums">
                        {progress.percent}%
                      </span>
                    </div>

                    <div
                      role="progressbar"
                      aria-valuenow={progress.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${fund.title} progress`}
                      className="h-2.5 w-full rounded-full bg-raised border border-line overflow-hidden"
                    >
                      <div
                        className="h-full bg-accent transition-all duration-[var(--duration-fast)] ease-slow"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>

                    <div className="text-xs text-muted space-y-0.5 tabular-nums">
                      {progress.estimatedFinishIso && progress.avgMonthlyMinor !== null ? (
                        <p>
                          Estimate: finish around {progress.estimatedFinishIso} (about{' '}
                          {formatMinorMoney(progress.avgMonthlyMinor, fund.currency)} per month)
                        </p>
                      ) : progress.remainingMinor === 0 ? (
                        <p className="text-accent">Target reached</p>
                      ) : (
                        <p>Estimate: add contributions to project a finish date.</p>
                      )}
                      {fund.due_on && <p>Target date: {fund.due_on}</p>}
                    </div>

                    <form
                      onSubmit={(e) => void handleAddContribution(fund, e)}
                      className="space-y-2 pt-1"
                    >
                      <div className="flex gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={contribAmounts[fund.id] ?? ''}
                          onChange={(e) =>
                            setContribAmounts((prev) => ({ ...prev, [fund.id]: e.target.value }))
                          }
                          placeholder={`Amount (${fund.currency})`}
                          className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                        />
                        <Button type="submit" variant="secondary" disabled={saving}>
                          Add
                        </Button>
                      </div>
                      <input
                        type="text"
                        maxLength={140}
                        value={contribNotes[fund.id] ?? ''}
                        onChange={(e) =>
                          setContribNotes((prev) => ({ ...prev, [fund.id]: e.target.value }))
                        }
                        placeholder="Optional note"
                        className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                      />
                    </form>

                    {fundContribs.length > 0 && (
                      <ul className="space-y-1.5 pt-1">
                        {fundContribs.slice(0, 6).map((c) => (
                          <li
                            key={c.id}
                            className="rounded-xl bg-raised border border-line px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="text-fg font-medium tabular-nums">
                                {formatMinorMoney(c.amount_minor, fund.currency)}
                              </span>
                              <span className="text-muted"> · {c.contributed_on}</span>
                              {c.note && <p className="text-muted truncate">{c.note}</p>}
                            </div>
                            <Button
                              variant="ghost"
                              aria-label={`Remove contribution ${c.contributed_on}`}
                              onClick={() => void handleSoftDeleteContribution(c.id)}
                              className="px-2 min-h-[44px] min-w-[44px]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
