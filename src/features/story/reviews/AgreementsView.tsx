import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { Profile } from '../../../types';
import type { AgreementConfirmationRow, AgreementRow } from '../../../types/stage23';
import { Button, Card, EmptyState } from '../../../ui';
import {
  MAX_AGREEMENT_BODY,
  MAX_AGREEMENT_TITLE,
  addMonthsIso,
  isAgreementDueForReview,
} from './reviewsLogic';

interface AgreementsViewProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
}

export function AgreementsView({
  coupleId,
  todayIso,
  me,
  partner,
}: AgreementsViewProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [agreements, setAgreements] = useState<AgreementRow[]>([]);
  const [confirmations, setConfirmations] = useState<AgreementConfirmationRow[]>([]);

  const [showForm, setShowForm] = useState(false);
  const [supersedesId, setSupersedesId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [reviewOn, setReviewOn] = useState(() => addMonthsIso(todayIso, 3));

  async function refresh() {
    setErrorMsg(null);
    const [agRes, cfRes] = await Promise.all([
      supabase
        .from('agreements')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false }),
      supabase.from('agreement_confirmations').select('*'),
    ]);

    if (agRes.error) {
      setErrorMsg('Could not load agreements. Try again.');
      setLoading(false);
      return;
    }

    setAgreements((agRes.data ?? []) as AgreementRow[]);
    setConfirmations((cfRes.data ?? []) as AgreementConfirmationRow[]);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      const [agRes, cfRes] = await Promise.all([
        supabase
          .from('agreements')
          .select('*')
          .eq('couple_id', coupleId)
          .order('created_at', { ascending: false }),
        supabase.from('agreement_confirmations').select('*'),
      ]);

      if (!active) return;
      if (agRes.error) {
        setErrorMsg('Could not load agreements. Try again.');
        setLoading(false);
        return;
      }

      setAgreements((agRes.data ?? []) as AgreementRow[]);
      setConfirmations((cfRes.data ?? []) as AgreementConfirmationRow[]);
      setLoading(false);
    }

    void load();
    return () => {
      active = false;
    };
  }, [coupleId]);

  function openNewForm() {
    setSupersedesId(null);
    setTitle('');
    setBody('');
    setReviewOn(addMonthsIso(todayIso, 3));
    setShowForm(true);
  }

  function openChangeForm(item: AgreementRow) {
    setSupersedesId(item.id);
    setTitle(item.title);
    setBody(item.body);
    setReviewOn(addMonthsIso(todayIso, 3));
    setShowForm(true);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody || !reviewOn) {
      setErrorMsg('Complete title, terms, and review date.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('create_agreement', {
      p_title: cleanTitle,
      p_body: cleanBody,
      p_review_on: reviewOn,
      p_supersedes_id: supersedesId ?? undefined,
    });
    if (error) {
      setErrorMsg('Could not save draft agreement. Try again.');
      setBusy(false);
      return;
    }
    setShowForm(false);
    setSupersedesId(null);
    setTitle('');
    setBody('');
    await refresh();
    setBusy(false);
  }

  async function handleConfirm(id: string) {
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('confirm_agreement', { p_agreement: id });
    if (error) {
      setErrorMsg('Could not confirm agreement. Try again.');
      setBusy(false);
      return;
    }
    await refresh();
    setBusy(false);
  }

  async function handleRetire(id: string) {
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('retire_agreement', { p_agreement: id });
    if (error) {
      setErrorMsg('Could not retire agreement. Try again.');
      setBusy(false);
      return;
    }
    await refresh();
    setBusy(false);
  }

  const confirmedByAgreement = new Map<string, Set<string>>();
  for (const row of confirmations) {
    const set = confirmedByAgreement.get(row.agreement_id) ?? new Set<string>();
    set.add(row.user_id);
    confirmedByAgreement.set(row.agreement_id, set);
  }

  const drafts = agreements.filter((a) => a.status === 'draft');
  const activeItems = agreements.filter((a) => a.status === 'active');
  const archive = agreements.filter((a) => a.status === 'reviewed' || a.status === 'retired');
  const partnerName = partner?.display_name ?? 'partner';

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-display text-2xl font-semibold text-fg">Agreements</h3>
            <p className="text-xs text-muted leading-relaxed">
              Written understandings that stay in draft until both people confirm.
            </p>
          </div>
          <Button type="button" variant="primary" onClick={openNewForm} className="shrink-0">
            Propose
          </Button>
        </div>

        {showForm && (
          <form onSubmit={handleCreate} className="space-y-3 pt-3 border-t border-line">
            <p className="text-xs text-accent">
              {supersedesId ? 'Propose updated version' : 'New draft agreement'}
            </p>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="ag-title" className="text-xs text-muted">
                  Title
                </label>
                <span className="text-xs text-muted tabular-nums">
                  {title.length}/{MAX_AGREEMENT_TITLE}
                </span>
              </div>
              <input
                id="ag-title"
                type="text"
                maxLength={MAX_AGREEMENT_TITLE}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="ag-body" className="text-xs text-muted">
                  Terms
                </label>
                <span className="text-xs text-muted tabular-nums">
                  {body.length}/{MAX_AGREEMENT_BODY}
                </span>
              </div>
              <textarea
                id="ag-body"
                rows={4}
                maxLength={MAX_AGREEMENT_BODY}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full min-h-[100px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <label htmlFor="ag-review" className="block text-xs text-muted mb-1">
                Review date
              </label>
              <input
                id="ag-review"
                type="date"
                required
                value={reviewOn}
                onChange={(e) => setReviewOn(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div className="flex items-center gap-2 justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setShowForm(false);
                  setSupersedesId(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? 'Saving' : 'Save draft'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {errorMsg && (
        <Card className="border-accent-alt text-xs text-fg" role="alert">
          {errorMsg}
        </Card>
      )}

      {loading ? (
        <Card className="text-xs text-muted">Loading agreements.</Card>
      ) : agreements.length === 0 ? (
        <EmptyState
          title="No agreements yet"
          description="Propose a draft agreement when you want something explicit and dated to revisit."
        />
      ) : (
        <div className="space-y-4">
          {drafts.length > 0 && (
            <Card className="space-y-3">
              <p className="text-xs text-accent">Waiting for confirmation</p>
              <ul className="space-y-2.5">
                {drafts.map((item) => {
                  const confirmedSet = confirmedByAgreement.get(item.id) ?? new Set<string>();
                  const iConfirmed = confirmedSet.has(me.id);
                  return (
                    <li
                      key={item.id}
                      className="rounded-xl bg-raised border border-line p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-fg">{item.title}</p>
                        <span className="text-xs px-2 py-0.5 rounded-full border border-line text-muted shrink-0">
                          Draft
                        </span>
                      </div>
                      <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap">
                        {item.body}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        Review on {item.review_on}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {iConfirmed ? (
                          <span className="text-xs text-muted">
                            Waiting for {partnerName} to confirm
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="primary"
                            disabled={busy}
                            onClick={() => void handleConfirm(item.id)}
                          >
                            Confirm agreement
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void handleRetire(item.id)}
                        >
                          Retire
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {activeItems.length > 0 && (
            <Card className="space-y-3">
              <p className="text-xs text-accent">Active</p>
              <ul className="space-y-2.5">
                {activeItems.map((item) => {
                  const due = isAgreementDueForReview(item.review_on, todayIso, item.status);
                  return (
                    <li
                      key={item.id}
                      className="rounded-xl bg-raised border border-line p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-fg">{item.title}</p>
                        {due && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-accent text-on-accent font-medium shrink-0">
                            Due for review
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap">
                        {item.body}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        {item.agreed_on ? `Agreed ${item.agreed_on}. ` : ''}
                        Review on {item.review_on}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => openChangeForm(item)}
                        >
                          Revise
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void handleRetire(item.id)}
                        >
                          Retire
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {archive.length > 0 && (
            <Card className="space-y-2.5">
              <p className="text-xs text-muted">Reviewed and retired</p>
              <ul className="space-y-2">
                {archive.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-xs bg-raised border border-line rounded-xl px-3 py-2"
                  >
                    <span className="text-fg truncate">{item.title}</span>
                    <span className="text-muted shrink-0">
                      {item.status === 'reviewed' ? 'Reviewed' : 'Retired'}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
