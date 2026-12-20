import { diffCalendarDays } from '../../../lib/dates';
import type { RepairOutcome, RepairStatus, RepairThreadRow } from '../../../types/stage23';

export const REPAIR_DISCLAIMER =
  'This is not therapy. If you feel unsafe, contact local emergency services or someone you trust.';

export const COOLING_OFF_HOURS = [1, 6, 24] as const;
export type CoolingOffHours = (typeof COOLING_OFF_HOURS)[number];

export const MAX_WHAT_HAPPENED = 1500;
export const MAX_WHAT_NEEDED = 1000;
export const MAX_AGREED_STEP = 300;
export const MIN_REVISIT_DAYS = 1;
export const MAX_REVISIT_DAYS = 30;

export const OPEN_REPAIR_STATUSES: ReadonlyArray<RepairStatus> = [
  'cooling_off',
  'writing',
  'revealed',
  'agreed',
];

export type RepairEvent =
  | { type: 'cooling_elapsed'; nowMs: number }
  | { type: 'entry_submitted'; entryCount: number; nowMs: number }
  | { type: 'step_confirmed'; confirmationCount: number }
  | { type: 'outcome_recorded'; outcome: RepairOutcome }
  | { type: 'abandon' };

export type RepairTransitionResult =
  | { ok: true; next: RepairStatus }
  | { ok: false; reason: string };

export function isRepairOpen(status: RepairStatus): boolean {
  return OPEN_REPAIR_STATUSES.includes(status);
}

export function isCoolingOffActive(
  thread: Pick<RepairThreadRow, 'status' | 'cooling_until'>,
  nowMs: number
): boolean {
  if (thread.status !== 'cooling_off' && thread.status !== 'writing') return false;
  return nowMs < Date.parse(thread.cooling_until);
}

export function canSubmitRepairEntry(
  thread: Pick<RepairThreadRow, 'status' | 'cooling_until'>,
  nowMs: number
): boolean {
  if (thread.status !== 'cooling_off' && thread.status !== 'writing') return false;
  return nowMs >= Date.parse(thread.cooling_until);
}

export function canProposeRepairStep(thread: Pick<RepairThreadRow, 'status'>): boolean {
  return thread.status === 'revealed';
}

export function canConfirmRepairStep(
  thread: Pick<RepairThreadRow, 'status' | 'agreed_step'>,
  confirmations: ReadonlyArray<string>,
  myId: string
): boolean {
  if (thread.status !== 'revealed' || !thread.agreed_step) return false;
  return !confirmations.includes(myId);
}

export function canRecordRepairOutcome(thread: Pick<RepairThreadRow, 'status'>): boolean {
  return thread.status === 'agreed';
}

export function isValidRevisitDate(revisitOnIso: string, todayIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(revisitOnIso)) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return false;
  const delta = diffCalendarDays(todayIso, revisitOnIso);
  return delta >= MIN_REVISIT_DAYS && delta <= MAX_REVISIT_DAYS;
}

export function isRevisitDue(
  thread: Pick<RepairThreadRow, 'status' | 'revisit_on'>,
  todayIso: string
): boolean {
  return (
    thread.status === 'agreed' &&
    thread.revisit_on !== null &&
    thread.revisit_on <= todayIso
  );
}

export function formatWaitingForPartner(partnerName: string | null | undefined): string {
  const name = (partnerName ?? '').trim() || 'partner';
  return `Waiting for ${name}`;
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(
    dt.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function formatRemainingCountdown(targetIso: string, nowMs: number): string {
  const remainingMs = Math.max(0, Date.parse(targetIso) - nowMs);
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}`;
}

export function formatOutcomeLabel(outcome: RepairOutcome): string {
  if (outcome === 'worked') return 'Worked';
  if (outcome === 'partly') return 'Partly';
  return 'Not yet';
}

export function transitionRepairStatus(
  thread: Pick<RepairThreadRow, 'status' | 'cooling_until' | 'agreed_step'>,
  event: RepairEvent
): RepairTransitionResult {
  if (event.type === 'abandon') {
    if (!isRepairOpen(thread.status)) {
      return { ok: false, reason: 'Thread is already ended.' };
    }
    return { ok: true, next: 'abandoned' };
  }

  switch (event.type) {
    case 'cooling_elapsed': {
      if (thread.status !== 'cooling_off') {
        return { ok: false, reason: 'Thread is not in cooling-off.' };
      }
      if (event.nowMs < Date.parse(thread.cooling_until)) {
        return { ok: false, reason: 'Cooling-off period has not ended yet.' };
      }
      return { ok: true, next: 'writing' };
    }

    case 'entry_submitted': {
      if (thread.status !== 'cooling_off' && thread.status !== 'writing') {
        return { ok: false, reason: 'Entries are closed for this thread.' };
      }
      if (event.nowMs < Date.parse(thread.cooling_until)) {
        return { ok: false, reason: 'Cooling-off period has not ended yet.' };
      }
      if (event.entryCount >= 2) {
        return { ok: true, next: 'revealed' };
      }
      return { ok: true, next: 'writing' };
    }

    case 'step_confirmed': {
      if (thread.status !== 'revealed' || !thread.agreed_step) {
        return { ok: false, reason: 'No proposed step is waiting for confirmation.' };
      }
      if (event.confirmationCount >= 2) {
        return { ok: true, next: 'agreed' };
      }
      return { ok: true, next: 'revealed' };
    }

    case 'outcome_recorded': {
      if (thread.status !== 'agreed') {
        return { ok: false, reason: 'Outcome can be recorded only after agreement.' };
      }
      return { ok: true, next: 'closed' };
    }
  }
}
