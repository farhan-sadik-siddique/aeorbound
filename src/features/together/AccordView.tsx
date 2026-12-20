import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { recordEvent, slugifyEventId } from '../../lib/events';
import type { Profile } from '../../types';
import type {
  AccordKind,
  AccordResultRow,
  AccordSessionRow,
  AccordVoteValue,
} from '../../types/stage22';
import { Button, Card, EmptyState } from '../../ui';
import {
  getNextUnvotedIndex,
  normalizeAccordLabel,
  summarizeAccordResults,
} from './accordLogic';

interface AccordViewProps {
  coupleId: string;
  me: Profile;
}

const KIND_OPTIONS: ReadonlyArray<{ value: AccordKind; label: string }> = [
  { value: 'movie', label: 'Movie' },
  { value: 'cafe', label: 'Cafe' },
  { value: 'date', label: 'Date' },
];

export function AccordView({ coupleId, me }: AccordViewProps) {
  const [sessions, setSessions] = useState<AccordSessionRow[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [results, setResults] = useState<AccordResultRow[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const [newKind, setNewKind] = useState<AccordKind>('date');
  const [newTitle, setNewTitle] = useState('');
  const [newItemLabel, setNewItemLabel] = useState('');
  const [chosenMatchId, setChosenMatchId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSession = sessions.find((s) => s.id === selectedSessionId) ?? null;

  const loadResults = useCallback(async (sessionId: string) => {
    setLoadingResults(true);
    setError(null);
    const { data, error: rpcErr } = await supabase.rpc('accord_results', {
      p_session: sessionId,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      setLoadingResults(false);
      return;
    }
    const rows = data ?? [];
    setResults(rows);
    setActiveIndex((prev) => (rows.length === 0 ? 0 : Math.min(prev, rows.length - 1)));
    setLoadingResults(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const { data, error: fetchErr } = await supabase
        .from('accord_sessions')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false });
      if (!active) return;
      if (fetchErr) {
        setError(fetchErr.message);
      } else {
        setSessions(data ?? []);
      }
      setLoading(false);
    }
    void init();
    return () => {
      active = false;
    };
  }, [coupleId]);

  useEffect(() => {
    if (!selectedSessionId) return;
    let active = true;
    async function fetchSessionResults() {
      const { data, error: rpcErr } = await supabase.rpc('accord_results', {
        p_session: selectedSessionId!,
      });
      if (!active) return;
      if (rpcErr) {
        setError(rpcErr.message);
        setLoadingResults(false);
        return;
      }
      const rows = data ?? [];
      setResults(rows);
      setActiveIndex((prev) => (rows.length === 0 ? 0 : Math.min(prev, rows.length - 1)));
      setLoadingResults(false);
    }
    void fetchSessionResults();
    return () => {
      active = false;
    };
  }, [selectedSessionId]);

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setSaving(true);
    setError(null);

    const { data, error: insErr } = await supabase
      .from('accord_sessions')
      .insert({
        couple_id: coupleId,
        kind: newKind,
        title,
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
      setSessions((prev) => [data, ...prev]);
      setNewTitle('');
      setSelectedSessionId(data.id);
      setActiveIndex(0);
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSession || selectedSession.status !== 'open') return;
    const label = newItemLabel.trim();
    if (!label) return;
    setSaving(true);
    setError(null);

    const { error: insErr } = await supabase.from('accord_items').insert({
      session_id: selectedSession.id,
      label,
      normalized_label: normalizeAccordLabel(label),
      added_by: me.id,
    });

    setSaving(false);
    if (insErr) {
      setError(
        insErr.code === '23505'
          ? 'That option is already in this session.'
          : insErr.message
      );
      return;
    }
    setNewItemLabel('');
    await loadResults(selectedSession.id);
  }

  async function handleVote(itemId: string, vote: AccordVoteValue) {
    if (!selectedSession || selectedSession.status !== 'open') return;
    setSaving(true);
    setError(null);

    const { error: upsertErr } = await supabase.from('accord_votes').upsert(
      {
        item_id: itemId,
        voter_id: me.id,
        vote,
        voted_at: new Date().toISOString(),
      },
      { onConflict: 'item_id,voter_id' }
    );

    setSaving(false);
    if (upsertErr) {
      setError(upsertErr.message);
      return;
    }

    const { data } = await supabase.rpc('accord_results', {
      p_session: selectedSession.id,
    });
    const nextRows = data ?? [];
    setResults(nextRows);
    setActiveIndex((prev) => getNextUnvotedIndex(nextRows, prev));
  }

  async function handleCloseSession(finalItemId: string | null) {
    if (!selectedSession || selectedSession.status !== 'open') return;
    const summary = summarizeAccordResults(results);
    setSaving(true);
    setError(null);

    const { data, error: rpcErr } = await supabase.rpc('close_accord_session', {
      p_session: selectedSession.id,
      p_chosen_item: finalItemId ?? undefined,
    });

    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    if (data) {
      setSessions((prev) => prev.map((s) => (s.id === data.id ? data : s)));
      if (finalItemId) {
        const picked = summary.matches.find((m) => m.item_id === finalItemId);
        const offeredIds = summary.matches
          .slice(0, 12)
          .map((m) => slugifyEventId(m.label));
        void recordEvent('choice_made', {
          surface: 'accord',
          offered_ids: offeredIds,
          chosen_id: slugifyEventId(picked?.label ?? finalItemId),
        });
      }
      await loadResults(data.id);
    }
  }

  if (selectedSession) {
    const summary = summarizeAccordResults(results);
    const currentItem = results[activeIndex] ?? null;
    const chosenItem = selectedSession.chosen_item_id
      ? results.find((r) => r.item_id === selectedSession.chosen_item_id) ?? null
      : null;

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              setSelectedSessionId(null);
              setResults([]);
              setChosenMatchId(null);
              setError(null);
            }}
          >
            <ChevronLeft className="w-4 h-4" /> Sessions
          </Button>
          <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-muted capitalize">
            {selectedSession.kind} · {selectedSession.status}
          </span>
        </div>

        <Card className="space-y-1">
          <h3 className="font-display text-2xl text-fg">{selectedSession.title}</h3>
          <p className="text-xs text-muted tabular-nums">
            {summary.votedCount} of {summary.total} voted by you · {summary.matches.length} mutual{' '}
            {summary.matches.length === 1 ? 'match' : 'matches'}
          </p>
        </Card>

        {error && (
          <Card className="border-accent-alt flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <p className="text-xs text-fg">{error}</p>
          </Card>
        )}

        {selectedSession.status === 'open' && (
          <Card className="space-y-2.5">
            <p className="text-xs text-accent">Add an option</p>
            <form onSubmit={(e) => void handleAddItem(e)} className="flex gap-2">
              <input
                type="text"
                maxLength={80}
                value={newItemLabel}
                onChange={(e) => setNewItemLabel(e.target.value)}
                placeholder="Type a title or place (max 80 chars)"
                className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <Button type="submit" variant="primary" disabled={saving || !newItemLabel.trim()}>
                <Plus className="w-4 h-4" /> Add
              </Button>
            </form>
          </Card>
        )}

        {loadingResults ? (
          <Card className="text-center py-8">
            <p className="text-xs text-muted">Loading options...</p>
          </Card>
        ) : results.length === 0 ? (
          <EmptyState
            title="No options yet"
            description="Add a couple of ideas above to start voting privately."
          />
        ) : (
          selectedSession.status === 'open' &&
          currentItem && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="tabular-nums">
                  Option {activeIndex + 1} of {results.length}
                </span>
                <span>
                  {currentItem.partner_voted ? 'Partner responded' : 'Waiting for partner'}
                </span>
              </div>

              <div className="rounded-xl bg-raised border border-line p-5 text-center space-y-2">
                <p className="font-display text-2xl text-fg">{currentItem.label}</p>
                {currentItem.my_vote && (
                  <p className="text-xs text-muted">
                    Your current vote: <span className="text-fg capitalize">{currentItem.my_vote}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  variant={currentItem.my_vote === 'no' ? 'primary' : 'secondary'}
                  disabled={saving}
                  onClick={() => void handleVote(currentItem.item_id, 'no')}
                >
                  <X className="w-4 h-4" /> No
                </Button>
                <Button
                  variant={currentItem.my_vote === 'yes' ? 'primary' : 'secondary'}
                  disabled={saving}
                  onClick={() => void handleVote(currentItem.item_id, 'yes')}
                >
                  <Check className="w-4 h-4" /> Yes
                </Button>
              </div>

              {results.length > 1 && (
                <div className="flex items-center justify-between pt-1">
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + results.length) % results.length)
                    }
                  >
                    <ChevronLeft className="w-4 h-4" /> Previous
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % results.length)}
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </Card>
          )
        )}

        <Card className="space-y-3">
          <p className="text-xs text-accent">Matches</p>
          {chosenItem && (
            <div className="rounded-xl bg-raised border border-accent px-3.5 py-2.5">
              <p className="text-xs text-accent">Final pick</p>
              <p className="font-display text-xl text-fg">{chosenItem.label}</p>
            </div>
          )}

          {summary.matches.length === 0 ? (
            <p className="text-xs text-muted">
              No mutual yes matches yet. Individual no votes stay private.
            </p>
          ) : (
            <ul className="space-y-2">
              {summary.matches.map((match) => {
                const selected = chosenMatchId === match.item_id;
                return (
                  <li
                    key={match.item_id}
                    className="rounded-xl bg-raised border border-line px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-sm text-fg">{match.label}</span>
                    {selectedSession.status === 'open' && (
                      <Button
                        variant={selected ? 'primary' : 'secondary'}
                        onClick={() => setChosenMatchId(selected ? null : match.item_id)}
                        className="px-3 text-xs shrink-0"
                      >
                        {selected ? 'Selected' : 'Select'}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {selectedSession.status === 'open' && (
            <div className="pt-2 flex flex-wrap gap-2">
              {chosenMatchId && (
                <Button
                  variant="primary"
                  disabled={saving}
                  onClick={() => void handleCloseSession(chosenMatchId)}
                  className="flex-1 min-w-[160px]"
                >
                  Close with selected match
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => void handleCloseSession(null)}
                className="flex-1 min-w-[120px]"
              >
                Close session
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <p className="text-xs text-accent">Start an Accord session</p>
        <p className="text-xs text-muted">
          Add options and vote yes or no privately. Only mutual yes matches are revealed.
        </p>
        <form onSubmit={(e) => void handleCreateSession(e)} className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5">
            {KIND_OPTIONS.map((opt) => (
              <Button
                key={opt.value}
                variant={newKind === opt.value ? 'primary' : 'secondary'}
                onClick={() => setNewKind(opt.value)}
                className="text-xs px-2"
              >
                {opt.label}
              </Button>
            ))}
          </div>
          <input
            type="text"
            maxLength={80}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Session title (for example, Friday cafe)"
            className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={saving || !newTitle.trim()}
            className="w-full"
          >
            <Plus className="w-4 h-4" /> Create session
          </Button>
        </form>
      </Card>

      {error && (
        <Card className="border-accent-alt flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-xs text-fg">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card className="text-center py-8">
          <p className="text-xs text-muted">Loading sessions...</p>
        </Card>
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No sessions yet"
          description="Create a movie, cafe, or date session above."
        />
      ) : (
        <div className="space-y-2.5">
          {sessions.map((session) => (
            <button
              key={session.id}
              type="button"
              onClick={() => {
                setSelectedSessionId(session.id);
                setActiveIndex(0);
              }}
              className="w-full text-left surface-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-accent transition duration-[var(--duration-fast)] ease-slow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs text-accent capitalize">{session.kind}</p>
                <p className="font-display text-xl text-fg truncate">{session.title}</p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-muted capitalize shrink-0">
                {session.status}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
