import { describe, expect, it } from 'vitest';
import {
  REPAIR_DISCLAIMER,
  canConfirmRepairStep,
  canRecordRepairOutcome,
  canSubmitRepairEntry,
  formatRemainingCountdown,
  formatWaitingForPartner,
  isRevisitDue,
  isValidRevisitDate,
  transitionRepairStatus,
} from './repairMachine';

const COOLING_UNTIL = '2026-12-20T12:00:00.000Z';
const BEFORE_COOLING = Date.parse('2026-12-20T11:59:59.000Z');
const AT_COOLING = Date.parse('2026-12-20T12:00:00.000Z');

describe('repairMachine', () => {
  it('blocks writing before cooling_until and allows it once elapsed', () => {
    const thread = { status: 'cooling_off' as const, cooling_until: COOLING_UNTIL, agreed_step: null };
    expect(canSubmitRepairEntry(thread, BEFORE_COOLING)).toBe(false);
    expect(transitionRepairStatus(thread, { type: 'cooling_elapsed', nowMs: BEFORE_COOLING }).ok).toBe(false);
    expect(
      transitionRepairStatus(thread, { type: 'entry_submitted', entryCount: 1, nowMs: BEFORE_COOLING }).ok
    ).toBe(false);

    expect(canSubmitRepairEntry(thread, AT_COOLING)).toBe(true);
    expect(transitionRepairStatus(thread, { type: 'cooling_elapsed', nowMs: AT_COOLING })).toEqual({
      ok: true,
      next: 'writing',
    });
  });

  it('reveals only after both entries are submitted', () => {
    const thread = { status: 'writing' as const, cooling_until: COOLING_UNTIL, agreed_step: null };
    expect(transitionRepairStatus(thread, { type: 'entry_submitted', entryCount: 1, nowMs: AT_COOLING })).toEqual({
      ok: true,
      next: 'writing',
    });
    expect(transitionRepairStatus(thread, { type: 'entry_submitted', entryCount: 2, nowMs: AT_COOLING })).toEqual({
      ok: true,
      next: 'revealed',
    });
  });

  it('moves to agreed only after both partners confirm a proposed step', () => {
    const withoutStep = { status: 'revealed' as const, cooling_until: COOLING_UNTIL, agreed_step: null };
    expect(canConfirmRepairStep(withoutStep, [], 'u1')).toBe(false);
    expect(transitionRepairStatus(withoutStep, { type: 'step_confirmed', confirmationCount: 2 }).ok).toBe(false);

    const withStep = {
      status: 'revealed' as const,
      cooling_until: COOLING_UNTIL,
      agreed_step: 'Pause before replying when tired',
    };
    expect(canConfirmRepairStep(withStep, ['u1'], 'u1')).toBe(false);
    expect(canConfirmRepairStep(withStep, ['u1'], 'u2')).toBe(true);
    expect(transitionRepairStatus(withStep, { type: 'step_confirmed', confirmationCount: 1 })).toEqual({
      ok: true,
      next: 'revealed',
    });
    expect(transitionRepairStatus(withStep, { type: 'step_confirmed', confirmationCount: 2 })).toEqual({
      ok: true,
      next: 'agreed',
    });
  });

  it('closes from agreed with outcome and rejects outcome in earlier states', () => {
    expect(canRecordRepairOutcome({ status: 'revealed' })).toBe(false);
    expect(
      transitionRepairStatus(
        { status: 'revealed', cooling_until: COOLING_UNTIL, agreed_step: 'Step' },
        { type: 'outcome_recorded', outcome: 'worked' }
      ).ok
    ).toBe(false);

    expect(canRecordRepairOutcome({ status: 'agreed' })).toBe(true);
    expect(
      transitionRepairStatus(
        { status: 'agreed', cooling_until: COOLING_UNTIL, agreed_step: 'Step' },
        { type: 'outcome_recorded', outcome: 'partly' }
      )
    ).toEqual({ ok: true, next: 'closed' });
  });

  it('allows abandon from any open state and blocks from ended states', () => {
    for (const status of ['cooling_off', 'writing', 'revealed', 'agreed'] as const) {
      expect(
        transitionRepairStatus({ status, cooling_until: COOLING_UNTIL, agreed_step: null }, { type: 'abandon' })
      ).toEqual({ ok: true, next: 'abandoned' });
    }
    for (const status of ['closed', 'abandoned'] as const) {
      expect(
        transitionRepairStatus({ status, cooling_until: COOLING_UNTIL, agreed_step: null }, { type: 'abandon' }).ok
      ).toBe(false);
    }
  });

  it('enforces revisit_on window of 1 to 30 days and detects due revisit cards', () => {
    expect(isValidRevisitDate('2026-12-20', '2026-12-20')).toBe(false);
    expect(isValidRevisitDate('2026-12-21', '2026-12-20')).toBe(true);
    expect(isValidRevisitDate('2027-01-19', '2026-12-20')).toBe(true);
    expect(isValidRevisitDate('2027-01-20', '2026-12-20')).toBe(false);

    expect(isRevisitDue({ status: 'agreed', revisit_on: '2026-12-20' }, '2026-12-20')).toBe(true);
    expect(isRevisitDue({ status: 'agreed', revisit_on: '2026-12-21' }, '2026-12-20')).toBe(false);
    expect(isRevisitDue({ status: 'closed', revisit_on: '2026-12-20' }, '2026-12-20')).toBe(false);
  });

  it('uses exact required waiting and safety copy with no phone numbers', () => {
    expect(formatWaitingForPartner('Sam')).toBe('Waiting for Sam');
    expect(formatWaitingForPartner(null)).toBe('Waiting for partner');
    expect(REPAIR_DISCLAIMER).toBe(
      'This is not therapy. If you feel unsafe, contact local emergency services or someone you trust.'
    );
    expect(/\d/.test(REPAIR_DISCLAIMER)).toBe(false);
    expect(formatRemainingCountdown(COOLING_UNTIL, BEFORE_COOLING)).toBe('00:00:01');
  });
});
