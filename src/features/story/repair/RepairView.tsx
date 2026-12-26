import { useEffect, useState } from 'react';
import { useI18n } from '../../../i18n';
import { supabase } from '../../../lib/supabase';
import { useNowMs } from '../../../lib/ticker';
import type { Profile } from '../../../types';
import type {
  RepairEntryRow,
  RepairOutcome,
  RepairThreadRow,
} from './repairTypes';
import { Button, Card, EmptyState } from '../../../ui';
import {
  COOLING_OFF_HOURS,
  MAX_AGREED_STEP,
  MAX_REVISIT_DAYS,
  MAX_WHAT_HAPPENED,
  MAX_WHAT_NEEDED,
  MIN_REVISIT_DAYS,
  OPEN_REPAIR_STATUSES,
  REPAIR_DISCLAIMER,
  addDaysIso,
  canConfirmRepairStep,
  canProposeRepairStep,
  canRecordRepairOutcome,
  canSubmitRepairEntry,
  formatOutcomeLabel,
  formatRemainingCountdown,
  formatWaitingForPartner,
  isCoolingOffActive,
  isRevisitDue,
  isValidRevisitDate,
  type CoolingOffHours,
} from './repairMachine';

interface RepairViewProps {
  coupleId: string;
  todayIso: string;
  me: Profile;
  partner: Profile | null;
  onOpenGuide?: (guideId: string) => void;
}

interface RepairThreadStatePayload {
  thread: RepairThreadRow;
  my_entry: RepairEntryRow | null;
  partner_submitted: boolean;
  both_submitted: boolean;
  partner_entry: RepairEntryRow | null;
  confirmations: string[];
}

function isRepairThreadStatePayload(value: unknown): value is RepairThreadStatePayload {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    Boolean(obj.thread && typeof obj.thread === 'object') &&
    typeof obj.partner_submitted === 'boolean' &&
    typeof obj.both_submitted === 'boolean' &&
    Array.isArray(obj.confirmations)
  );
}

const OUTCOME_OPTIONS: ReadonlyArray<{ value: RepairOutcome; label: string }> = [
  { value: 'worked', label: 'Worked' },
  { value: 'partly', label: 'Partly' },
  { value: 'not_yet', label: 'Not yet' },
];

export function RepairView({ coupleId, todayIso, me, partner, onOpenGuide }: RepairViewProps) {
  const { t } = useI18n();
  const nowMs = useNowMs();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [threadState, setThreadState] = useState<RepairThreadStatePayload | null>(null);
  const [pastThreads, setPastThreads] = useState<RepairThreadRow[]>([]);

  const [coolingHours, setCoolingHours] = useState<CoolingOffHours>(6);
  const [whatHappened, setWhatHappened] = useState('');
  const [whatNeeded, setWhatNeeded] = useState('');
  const [stepDraft, setStepDraft] = useState('');
  const [revisitDate, setRevisitDate] = useState(() => addDaysIso(todayIso, 7));

  const partnerName = partner?.display_name ?? null;
  const minRevisitIso = addDaysIso(todayIso, MIN_REVISIT_DAYS);
  const maxRevisitIso = addDaysIso(todayIso, MAX_REVISIT_DAYS);

  async function refreshThreads() {
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('repair_threads')
      .select('*')
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false })
      .limit(12);

    if (error) {
      setErrorMsg('Could not load repair records. Try again.');
      setLoading(false);
      return;
    }

    const rows = (data ?? []) as RepairThreadRow[];
    const openThread = rows.find((r) => OPEN_REPAIR_STATUSES.includes(r.status)) ?? null;
    const ended = rows.filter((r) => !OPEN_REPAIR_STATUSES.includes(r.status));
    setPastThreads(ended);

    if (!openThread) {
      setThreadState(null);
      setLoading(false);
      return;
    }

    const stateRes = await supabase.rpc('get_repair_thread_state', {
      p_thread: openThread.id,
    });
    if (stateRes.error || !isRepairThreadStatePayload(stateRes.data)) {
      setErrorMsg('Could not load the open thread. Try again.');
      setLoading(false);
      return;
    }

    setThreadState(stateRes.data);
    if (stateRes.data.my_entry) {
      setWhatHappened(stateRes.data.my_entry.what_happened);
      setWhatNeeded(stateRes.data.my_entry.what_needed);
    } else {
      setWhatHappened('');
      setWhatNeeded('');
    }
    if (stateRes.data.thread.agreed_step) {
      setStepDraft(stateRes.data.thread.agreed_step);
    }
    if (stateRes.data.thread.revisit_on) {
      setRevisitDate(stateRes.data.thread.revisit_on);
    } else {
      setRevisitDate(addDaysIso(todayIso, 7));
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase
        .from('repair_threads')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false })
        .limit(12);

      if (!active) return;
      if (error) {
        setErrorMsg('Could not load repair records. Try again.');
        setLoading(false);
        return;
      }

      const rows = (data ?? []) as RepairThreadRow[];
      const openThread = rows.find((r) => OPEN_REPAIR_STATUSES.includes(r.status)) ?? null;
      const ended = rows.filter((r) => !OPEN_REPAIR_STATUSES.includes(r.status));
      setPastThreads(ended);

      if (!openThread) {
        setThreadState(null);
        setLoading(false);
        return;
      }

      const stateRes = await supabase.rpc('get_repair_thread_state', {
        p_thread: openThread.id,
      });
      if (!active) return;

      if (stateRes.error || !isRepairThreadStatePayload(stateRes.data)) {
        setErrorMsg('Could not load the open thread. Try again.');
        setLoading(false);
        return;
      }

      setThreadState(stateRes.data);
      if (stateRes.data.my_entry) {
        setWhatHappened(stateRes.data.my_entry.what_happened);
        setWhatNeeded(stateRes.data.my_entry.what_needed);
      }
      if (stateRes.data.thread.agreed_step) {
        setStepDraft(stateRes.data.thread.agreed_step);
      }
      if (stateRes.data.thread.revisit_on) {
        setRevisitDate(stateRes.data.thread.revisit_on);
      }
      setLoading(false);
    }

    void load();
    return () => {
      active = false;
    };
  }, [coupleId]);

  async function handleStartThread() {
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('start_repair_thread', {
      p_cooling_hours: coolingHours,
    });
    if (error) {
      setErrorMsg('Could not start a thread right now. Try again.');
      setBusy(false);
      return;
    }
    await refreshThreads();
    setBusy(false);
  }

  async function handleSubmitEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!threadState) return;
    const happened = whatHappened.trim();
    const needed = whatNeeded.trim();
    if (!happened || !needed) {
      setErrorMsg('Fill in both fields before submitting.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('submit_repair_entry', {
      p_thread: threadState.thread.id,
      p_what_happened: happened,
      p_what_needed: needed,
    });
    if (error) {
      setErrorMsg('Could not submit your response. Check the cooling-off timer and text limits.');
      setBusy(false);
      return;
    }
    await refreshThreads();
    setBusy(false);
  }

  async function handleProposeStep(e: React.FormEvent) {
    e.preventDefault();
    if (!threadState) return;
    const step = stepDraft.trim();
    if (!step) {
      setErrorMsg('Write one concrete step first.');
      return;
    }
    if (!isValidRevisitDate(revisitDate, todayIso)) {
      setErrorMsg('Choose a revisit date between 1 and 30 days from today.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('propose_repair_step', {
      p_thread: threadState.thread.id,
      p_agreed_step: step,
      p_revisit_on: revisitDate,
    });
    if (error) {
      setErrorMsg('Could not save that proposed step. Try again.');
      setBusy(false);
      return;
    }
    await refreshThreads();
    setBusy(false);
  }

  async function handleConfirmStep() {
    if (!threadState) return;
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('confirm_repair_step', {
      p_thread: threadState.thread.id,
    });
    if (error) {
      setErrorMsg('Could not confirm the step. Try again.');
      setBusy(false);
      return;
    }
    await refreshThreads();
    setBusy(false);
  }

  async function handleRecordOutcome(outcome: RepairOutcome) {
    if (!threadState) return;
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('record_repair_outcome', {
      p_thread: threadState.thread.id,
      p_outcome: outcome,
    });
    if (error) {
      setErrorMsg('Could not record the outcome. Try again.');
      setBusy(false);
      return;
    }
    await refreshThreads();
    setBusy(false);
  }

  async function handleAbandonThread() {
    if (!threadState) return;
    setBusy(true);
    setErrorMsg(null);
    const { error } = await supabase.rpc('abandon_repair_thread', {
      p_thread: threadState.thread.id,
    });
    if (error) {
      setErrorMsg('Could not end the thread. Try again.');
      setBusy(false);
      return;
    }
    await refreshThreads();
    setBusy(false);
  }

  const thread = threadState?.thread ?? null;
  const coolingActive = thread ? isCoolingOffActive(thread, nowMs) : false;
  const writingAllowed = thread ? canSubmitRepairEntry(thread, nowMs) : false;
  const iSubmitted = Boolean(threadState?.my_entry);
  const bothSubmitted = Boolean(threadState?.both_submitted);
  const iConfirmed = Boolean(threadState?.confirmations.includes(me.id));
  const waitingLabel = formatWaitingForPartner(partnerName);

  return (
    <div className="space-y-4">
      <Card className="space-y-1.5">
        <h3 className="font-display text-2xl font-semibold text-fg">Repair</h3>
        <p className="text-xs text-muted leading-relaxed">
          A structured pause when something felt strained. Kept private from events, exports, and summaries.
        </p>
        <p className="text-xs text-fg pt-2 border-t border-line leading-relaxed">
          {REPAIR_DISCLAIMER}
        </p>
        {onOpenGuide && (
          <button
            type="button"
            onClick={() => onOpenGuide('conflict-repair')}
            className="min-h-[44px] text-xs text-accent hover:underline cursor-pointer"
          >
            {t('repair.readGuideLink')}
          </button>
        )}
      </Card>

      {errorMsg && (
        <Card className="border-accent-alt text-xs text-fg" role="alert">
          {errorMsg}
        </Card>
      )}

      {loading ? (
        <Card className="text-xs text-muted">Loading repair space.</Card>
      ) : !thread ? (
        <Card className="space-y-4">
          <div className="space-y-1">
            <p className="text-xs text-accent">Start a pause</p>
            <p className="text-xs text-muted leading-relaxed">
              Choose how long to wait before either person writes. One thread stays open at a time.
            </p>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs text-muted">Cooling-off window</legend>
            <div className="grid grid-cols-3 gap-2">
              {COOLING_OFF_HOURS.map((hours) => {
                const selected = coolingHours === hours;
                return (
                  <button
                    key={hours}
                    type="button"
                    onClick={() => setCoolingHours(hours)}
                    aria-pressed={selected}
                    className={`min-h-[44px] rounded-xl border px-2 py-2 text-xs font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected
                        ? 'bg-accent text-on-accent border-accent'
                        : 'bg-raised text-fg border-line hover:border-accent'
                    }`}
                  >
                    {hours === 1 ? '1 hour' : `${hours} hours`}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => void handleStartThread()}
            className="w-full"
          >
            {busy ? 'Starting' : 'Open repair thread'}
          </Button>
        </Card>
      ) : (
        <div className="space-y-4">
          {coolingActive && (
            <Card className="space-y-3">
              <p className="text-xs text-accent">Cooling off</p>
              <p className="text-xs text-muted leading-relaxed">
                Writing opens once this timer reaches zero. Use the pause to step away if needed.
              </p>
              <div
                role="timer"
                aria-live="off"
                className="font-display text-3xl text-fg tabular-nums"
              >
                {formatRemainingCountdown(thread.cooling_until, nowMs)}
              </div>
              <p className="text-xs text-muted tabular-nums">
                Opens at {new Date(thread.cooling_until).toLocaleString()}
              </p>
            </Card>
          )}

          {writingAllowed && !bothSubmitted && (
            <Card className="space-y-4">
              <div className="space-y-1">
                <p className="text-xs text-accent">Write separately</p>
                <p className="text-xs text-muted leading-relaxed">
                  Neither entry is shown until both people submit.
                </p>
              </div>

              {iSubmitted && !bothSubmitted && (
                <p className="text-xs text-fg bg-raised border border-line rounded-xl px-3 py-2.5">
                  {waitingLabel}
                </p>
              )}

              <form onSubmit={handleSubmitEntry} className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <label htmlFor="repair-happened" className="text-xs text-muted">
                      What happened from your side
                    </label>
                    <span className="text-xs text-muted tabular-nums">
                      {whatHappened.length}/{MAX_WHAT_HAPPENED}
                    </span>
                  </div>
                  <textarea
                    id="repair-happened"
                    rows={4}
                    maxLength={MAX_WHAT_HAPPENED}
                    value={whatHappened}
                    onChange={(e) => setWhatHappened(e.target.value)}
                    placeholder="Stick to facts and how it landed."
                    className="w-full min-h-[110px] rounded-xl bg-page border border-line px-3 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <label htmlFor="repair-needed" className="text-xs text-muted">
                      What you needed
                    </label>
                    <span className="text-xs text-muted tabular-nums">
                      {whatNeeded.length}/{MAX_WHAT_NEEDED}
                    </span>
                  </div>
                  <textarea
                    id="repair-needed"
                    rows={3}
                    maxLength={MAX_WHAT_NEEDED}
                    value={whatNeeded}
                    onChange={(e) => setWhatNeeded(e.target.value)}
                    placeholder="State the concrete need clearly."
                    className="w-full min-h-[96px] rounded-xl bg-page border border-line px-3 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>

                <Button type="submit" variant="primary" disabled={busy} className="w-full">
                  {busy ? 'Saving' : iSubmitted ? 'Update my entry' : 'Submit privately'}
                </Button>
              </form>
            </Card>
          )}

          {bothSubmitted && threadState?.my_entry && threadState?.partner_entry && (
            <Card className="space-y-3">
              <p className="text-xs text-accent">Both entries</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-raised border border-line p-3 space-y-2">
                  <p className="text-xs font-medium text-fg">{me.display_name}</p>
                  <div>
                    <p className="text-xs text-muted">What happened</p>
                    <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                      {threadState.my_entry.what_happened}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">What was needed</p>
                    <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                      {threadState.my_entry.what_needed}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-raised border border-line p-3 space-y-2">
                  <p className="text-xs font-medium text-fg">
                    {partnerName ?? 'Partner'}
                  </p>
                  <div>
                    <p className="text-xs text-muted">What happened</p>
                    <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                      {threadState.partner_entry.what_happened}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">What was needed</p>
                    <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap mt-0.5">
                      {threadState.partner_entry.what_needed}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {canProposeRepairStep(thread) && (
            <Card className="space-y-4">
              <div className="space-y-1">
                <p className="text-xs text-accent">One next step</p>
                <p className="text-xs text-muted leading-relaxed">
                  Propose one small change and a revisit date within 1 to 30 days. Both people confirm before it is agreed.
                </p>
              </div>

              {thread.agreed_step && (
                <div className="rounded-xl bg-raised border border-line p-3 space-y-2">
                  <p className="text-xs text-fg leading-relaxed">{thread.agreed_step}</p>
                  <p className="text-xs text-muted tabular-nums">
                    Revisit on {thread.revisit_on}
                  </p>
                  {canConfirmRepairStep(thread, threadState?.confirmations ?? [], me.id) ? (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void handleConfirmStep()}
                      className="w-full"
                    >
                      {busy ? 'Confirming' : 'Confirm this step'}
                    </Button>
                  ) : iConfirmed ? (
                    <p className="text-xs text-fg">{waitingLabel}</p>
                  ) : null}
                </div>
              )}

              <form onSubmit={handleProposeStep} className="space-y-3 pt-1 border-t border-line">
                <div>
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <label htmlFor="repair-step" className="text-xs text-muted">
                      {thread.agreed_step ? 'Propose an updated step' : 'Proposed step'}
                    </label>
                    <span className="text-xs text-muted tabular-nums">
                      {stepDraft.length}/{MAX_AGREED_STEP}
                    </span>
                  </div>
                  <input
                    id="repair-step"
                    type="text"
                    maxLength={MAX_AGREED_STEP}
                    value={stepDraft}
                    onChange={(e) => setStepDraft(e.target.value)}
                    placeholder="One concrete action both of you can check"
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>

                <div>
                  <label htmlFor="repair-revisit" className="block text-xs text-muted mb-1">
                    Revisit date (1 to 30 days ahead)
                  </label>
                  <input
                    id="repair-revisit"
                    type="date"
                    min={minRevisitIso}
                    max={maxRevisitIso}
                    value={revisitDate}
                    onChange={(e) => setRevisitDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>

                <Button type="submit" variant="secondary" disabled={busy} className="w-full">
                  {busy ? 'Saving' : 'Save proposed step'}
                </Button>
              </form>
            </Card>
          )}

          {canRecordRepairOutcome(thread) && (
            <Card className="space-y-3">
              <p className="text-xs text-accent">Agreed step</p>
              <p className="text-sm text-fg leading-relaxed">{thread.agreed_step}</p>
              <p className="text-xs text-muted tabular-nums">
                {isRevisitDue(thread, todayIso)
                  ? `Revisit date reached (${thread.revisit_on}). Record how it went.`
                  : `Scheduled revisit: ${thread.revisit_on}`}
              </p>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {OUTCOME_OPTIONS.map((opt) => (
                  <Button
                    key={opt.value}
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleRecordOutcome(opt.value)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </Card>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void refreshThreads()}
            >
              Refresh
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void handleAbandonThread()}
              className="border-accent-alt"
            >
              End thread
            </Button>
          </div>
        </div>
      )}

      {!loading && pastThreads.length === 0 && !thread && (
        <EmptyState
          title="No past repair threads"
          description="Closed or ended threads remain listed here by date and status."
        />
      )}

      {pastThreads.length > 0 && (
        <Card className="space-y-2.5">
          <p className="text-xs text-accent">Past threads</p>
          <ul className="space-y-2">
            {pastThreads.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 text-xs bg-raised border border-line rounded-xl px-3 py-2.5"
              >
                <span className="text-muted tabular-nums">
                  {item.created_at.slice(0, 10)}
                </span>
                <span className="text-fg">
                  {item.status === 'closed' && item.outcome
                    ? `Closed: ${formatOutcomeLabel(item.outcome)}`
                    : 'Ended'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
