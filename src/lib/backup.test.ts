import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT_VERSION,
  buildBackupPayload,
  getBackupFilename,
  type BackupRawData,
} from './backup';

function makeSyntheticRawData(): BackupRawData {
  return {
    couple_settings: [
      {
        couple_id: 'couple-1',
        couple_title: 'Aeorbound',
        anniversary_date: '2024-02-29',
      },
    ],
    profiles: [
      {
        id: 'user-a',
        display_name: 'Partner A',
        birthday: '2000-01-15',
        timezone: 'Asia/Dhaka',
        cycle_module_enabled: true,
        irregular_cycle_mode: false,
        know_me: { favorite_food: 'Ramen' },
        phase_playbooks: {},
      },
      {
        id: 'user-b',
        display_name: 'Partner B',
        birthday: '2000-05-20',
        timezone: 'Asia/Dhaka',
        cycle_module_enabled: false,
        irregular_cycle_mode: false,
        know_me: { coffee_order: 'Iced latte' },
        phase_playbooks: {},
      },
    ],
    milestones: [
      {
        id: 'ms-1',
        couple_id: 'couple-1',
        created_by: 'user-a',
        title: 'Anniversary',
        milestone_date: '2024-02-29',
        category: 'anniversary',
        recurring: true,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    sparks: [
      {
        id: 'sp-1',
        couple_id: 'couple-1',
        sender_id: 'user-b',
        spark_key: 'hug',
        title: 'I need a hug',
        message: 'On my way home',
        created_at: '2026-12-20T10:00:00Z',
      },
    ],
    daily_answers: [
      {
        id: 'da-1',
        couple_id: 'couple-1',
        prompt_date: '2026-12-20',
        prompt_text: 'What made you smile?',
        author_id: 'user-a',
        answer: 'Coffee together',
        created_at: '2026-12-20T11:00:00Z',
      },
    ],
    checkins: [
      {
        id: 'ci-1',
        owner_id: 'user-a',
        checkin_date: '2026-12-20',
        mood: 7,
        energy: 6,
        social_battery: 4,
        tags: [],
        created_at: '2026-12-20T12:00:00Z',
      },
    ],
    partner_manuals: [
      {
        id: 'pm-1',
        owner_id: 'user-a',
        section_key: 'what_helps',
        title: 'What helps',
        items: ['Quiet tea'],
        is_shared: true,
        updated_at: '2026-12-20T12:00:00Z',
      },
    ],
    letter_envelopes: [
      {
        id: 'let-locked-incoming',
        sender_id: 'user-b',
        title: 'Secret Locked Title',
        unlock_date: '2027-01-01',
        created_at: '2026-12-10T00:00:00Z',
        is_unlocked: false,
      },
      {
        id: 'let-locked-mine',
        sender_id: 'user-a',
        title: 'Future Note Title',
        unlock_date: '2027-02-14',
        created_at: '2026-12-15T00:00:00Z',
        is_unlocked: false,
      },
      {
        id: 'let-unlocked',
        sender_id: 'user-b',
        title: 'Open Today',
        unlock_date: '2026-12-01',
        created_at: '2026-11-01T00:00:00Z',
        is_unlocked: true,
      },
    ],
    unlocked_letters: [
      {
        id: 'let-locked-incoming',
        couple_id: 'couple-1',
        sender_id: 'user-b',
        title: 'Secret Locked Title',
        body: 'SENSITIVE_LOCKED_BODY_MUST_NOT_APPEAR',
        unlock_date: '2027-01-01',
        created_at: '2026-12-10T00:00:00Z',
      },
      {
        id: 'let-locked-mine',
        couple_id: 'couple-1',
        sender_id: 'user-a',
        title: 'Future Note Title',
        body: 'OWN_LOCKED_BODY_MUST_NOT_APPEAR',
        unlock_date: '2027-02-14',
        created_at: '2026-12-15T00:00:00Z',
      },
      {
        id: 'let-unlocked',
        couple_id: 'couple-1',
        sender_id: 'user-b',
        title: 'Open Today',
        body: 'Happy anniversary.',
        unlock_date: '2026-12-01',
        created_at: '2026-11-01T00:00:00Z',
      },
    ],
    love_jar_notes: [
      {
        id: 'ln-1',
        couple_id: 'couple-1',
        author_id: 'user-b',
        note: 'You always listen calmly.',
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    coupons: [
      {
        id: 'cp-1',
        couple_id: 'couple-1',
        created_by: 'user-a',
        title: 'Dinner of your choice',
        description: null,
        redeemed_at: null,
        redeemed_by: null,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    wheel_options: [
      {
        id: 'wo-1',
        couple_id: 'couple-1',
        category: 'date',
        label: 'Cafe date',
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    vault_items: [
      {
        id: 'vi-a',
        owner_id: 'user-a',
        title: 'Own gift idea',
        link: null,
        budget: '2000 BDT',
        occasion: 'Birthday',
        notes: 'Size M',
        purchased: false,
        created_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'vi-b',
        owner_id: 'user-b',
        title: 'PARTNER_PRIVATE_DRAWER_SECRET',
        link: null,
        budget: '5000 BDT',
        occasion: 'Surprise',
        notes: 'MUST_NOT_APPEAR',
        purchased: false,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    cycle_events: [
      {
        id: 'ce-a',
        owner_id: 'user-a',
        start_date: '2026-12-01',
        end_date: '2026-12-05',
        flow: 'medium',
        notes: null,
        created_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'ce-b',
        owner_id: 'user-b',
        start_date: '2026-12-02',
        end_date: null,
        flow: 'light',
        notes: 'PARTNER_CYCLE_MUST_NOT_APPEAR',
        created_at: '2026-12-02T00:00:00Z',
      },
    ],
    symptom_logs: [
      {
        id: 'sl-a',
        owner_id: 'user-a',
        log_date: '2026-12-01',
        symptoms: ['Calm'],
        notes: null,
        created_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'sl-b',
        owner_id: 'user-b',
        log_date: '2026-12-02',
        symptoms: ['Headache'],
        notes: 'PARTNER_SYMPTOM_MUST_NOT_APPEAR',
        created_at: '2026-12-02T00:00:00Z',
      },
    ],
    events: [
      {
        id: 'ev-a-1',
        couple_id: 'couple-1',
        actor_id: 'user-a',
        event_type: 'pulse_logged',
        schema_version: 1,
        occurred_at: '2026-12-20T12:00:00Z',
        local_date: '2026-12-20',
        visibility: 'couple',
        payload: { mood: 7, energy: 6, social_battery: 4 },
        client_event_id: '00000000-0000-4000-8000-000000000001',
        created_at: '2026-12-20T12:00:00Z',
      },
      {
        id: 'ev-b-1',
        couple_id: 'couple-1',
        actor_id: 'user-b',
        event_type: 'pulse_logged',
        schema_version: 1,
        occurred_at: '2026-12-20T12:05:00Z',
        local_date: '2026-12-20',
        visibility: 'couple',
        payload: { mood: 2, energy: 3, social_battery: 1 },
        client_event_id: '00000000-0000-4000-8000-000000000002',
        created_at: '2026-12-20T12:05:00Z',
      },
      {
        id: 'ev-a-repair',
        couple_id: 'couple-1',
        actor_id: 'user-a',
        event_type: 'repair_entry_created',
        schema_version: 1,
        occurred_at: '2026-12-20T12:10:00Z',
        local_date: '2026-12-20',
        visibility: 'owner',
        payload: { note: 'REPAIR_EVENT_MUST_NOT_APPEAR' },
        client_event_id: '00000000-0000-4000-8000-000000000003',
        created_at: '2026-12-20T12:10:00Z',
      },
    ],
    weekly_reflections: [
      {
        id: 'wr-a',
        couple_id: 'couple-1',
        user_id: 'user-a',
        week_start: '2026-12-14',
        went_well: 'Quiet dinners',
        was_hard: 'Late work',
        intention: 'Unplug after nine',
        submitted_at: '2026-12-20T12:00:00Z',
      },
      {
        id: 'wr-b',
        couple_id: 'couple-1',
        user_id: 'user-b',
        week_start: '2026-12-14',
        went_well: 'PARTNER_WEEKLY_REFLECTION_SECRET',
        was_hard: 'PARTNER_HARD_SECRET',
        intention: 'PARTNER_INTENTION_SECRET',
        submitted_at: '2026-12-20T12:05:00Z',
      },
    ],
    monthly_reviews: [
      {
        id: 'mr-a',
        couple_id: 'couple-1',
        user_id: 'user-a',
        month: '2026-12-01',
        went_well: 'Slow weekends',
        was_hard: 'Travel delays',
        intention: 'Plan one day out',
        submitted_at: '2026-12-20T12:00:00Z',
      },
      {
        id: 'mr-b',
        couple_id: 'couple-1',
        user_id: 'user-b',
        month: '2026-12-01',
        went_well: 'PARTNER_MONTHLY_REVIEW_SECRET',
        was_hard: 'PARTNER_MONTHLY_HARD_SECRET',
        intention: 'PARTNER_MONTHLY_INTENTION_SECRET',
        submitted_at: '2026-12-20T12:05:00Z',
      },
    ],
  };
}

describe('backup export', () => {
  it('formats the backup filename with YYYY-MM-DD', () => {
    expect(getBackupFilename('2026-12-20')).toBe('aeorbound-backup-2026-12-20.json');
    expect(getBackupFilename('bad-date')).toBe('aeorbound-backup-export.json');
  });

  it('includes format_version, exported_at, and table-by-table structure', () => {
    const payload = buildBackupPayload(makeSyntheticRawData(), {
      coupleId: 'couple-1',
      coupleTimezone: 'Asia/Dhaka',
      meId: 'user-a',
      exportedAtIso: '2026-12-20T15:00:00.000Z',
    });

    expect(payload.format_version).toBe(BACKUP_FORMAT_VERSION);
    expect(payload.exported_at).toBe('2026-12-20T15:00:00.000Z');
    expect(payload.tables.milestones).toHaveLength(1);
    expect(payload.tables.checkins[0].mood).toBe(7);

    const tableKeys = Object.keys(payload.tables);
    expect(tableKeys).not.toContain('invites');
    expect(tableKeys).not.toContain('sharing_permissions');
    expect(tableKeys).not.toContain('audit_log');
    expect(tableKeys).not.toContain('right_now_events');
  });

  it('excludes locked letter text and keeps envelope metadata only', () => {
    const payload = buildBackupPayload(makeSyntheticRawData(), {
      coupleId: 'couple-1',
      coupleTimezone: 'Asia/Dhaka',
      meId: 'user-a',
      exportedAtIso: '2026-12-20T15:00:00.000Z',
    });

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('SENSITIVE_LOCKED_BODY_MUST_NOT_APPEAR');
    expect(serialized).not.toContain('OWN_LOCKED_BODY_MUST_NOT_APPEAR');
    expect(serialized).not.toContain('Secret Locked Title');
    expect(serialized).not.toContain('Future Note Title');

    const lockedIncoming = payload.tables.sealed_letters.find(
      (l) => l.id === 'let-locked-incoming'
    );
    expect(lockedIncoming).toEqual({
      id: 'let-locked-incoming',
      sender_id: 'user-b',
      unlock_date: '2027-01-01',
      is_unlocked: false,
    });

    const unlocked = payload.tables.sealed_letters.find((l) => l.id === 'let-unlocked');
    expect(unlocked?.body).toBe('Happy anniversary.');
    expect(unlocked?.title).toBe('Open Today');
  });

  it('excludes partner Private Drawer items and partner cycle or symptom logs', () => {
    const payload = buildBackupPayload(makeSyntheticRawData(), {
      coupleId: 'couple-1',
      coupleTimezone: 'Asia/Dhaka',
      meId: 'user-a',
      exportedAtIso: '2026-12-20T15:00:00.000Z',
    });

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('PARTNER_PRIVATE_DRAWER_SECRET');
    expect(serialized).not.toContain('PARTNER_CYCLE_MUST_NOT_APPEAR');
    expect(serialized).not.toContain('PARTNER_SYMPTOM_MUST_NOT_APPEAR');

    expect(payload.tables.vault_items).toHaveLength(1);
    expect(payload.tables.vault_items[0].owner_id).toBe('user-a');
    expect(payload.tables.cycle_events).toHaveLength(1);
    expect(payload.tables.cycle_events[0].owner_id).toBe('user-a');
    expect(payload.tables.symptom_logs).toHaveLength(1);
    expect(payload.tables.symptom_logs[0].owner_id).toBe('user-a');
  });

  it('uses format version 3 and includes only own non-repair events, weekly reflections, and monthly reviews', () => {
    expect(BACKUP_FORMAT_VERSION).toBe(3);
    const payload = buildBackupPayload(makeSyntheticRawData(), {
      coupleId: 'couple-1',
      coupleTimezone: 'Asia/Dhaka',
      meId: 'user-a',
      exportedAtIso: '2026-12-20T15:00:00.000Z',
    });

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('REPAIR_EVENT_MUST_NOT_APPEAR');
    expect(serialized).not.toContain('PARTNER_WEEKLY_REFLECTION_SECRET');
    expect(serialized).not.toContain('PARTNER_MONTHLY_REVIEW_SECRET');

    const tableKeys = Object.keys(payload.tables);
    expect(tableKeys).not.toContain('repair_threads');
    expect(tableKeys).not.toContain('repair_entries');
    expect(tableKeys).not.toContain('repair_confirmations');

    expect(payload.tables.events).toHaveLength(1);
    expect(payload.tables.events[0].id).toBe('ev-a-1');
    expect(payload.tables.events[0].actor_id).toBe('user-a');

    expect(payload.tables.weekly_reflections).toHaveLength(1);
    expect(payload.tables.weekly_reflections[0].id).toBe('wr-a');
    expect(payload.tables.weekly_reflections[0].user_id).toBe('user-a');

    expect(payload.tables.monthly_reviews).toHaveLength(1);
    expect(payload.tables.monthly_reviews[0].id).toBe('mr-a');
    expect(payload.tables.monthly_reviews[0].user_id).toBe('user-a');
  });

  it('exports own decrypted Private Drawer items when unlocked and never fails when locked', () => {
    const base = makeSyntheticRawData();
    const raw = {
      ...base,
      vault_items: [
        {
          id: 'drawer-enc-a',
          owner_id: 'user-a',
          title: null,
          link: null,
          budget: null,
          occasion: null,
          notes: null,
          purchased: false,
          created_at: '2026-12-20T00:00:00.000Z',
          encrypted: true,
          ciphertext: 'opaque-ct-a',
          nonce: 'nonce-a',
          enc_version: 1,
        },
        {
          id: 'drawer-enc-b',
          owner_id: 'user-b',
          title: null,
          link: null,
          budget: null,
          occasion: null,
          notes: null,
          purchased: false,
          created_at: '2026-12-20T00:00:00.000Z',
          encrypted: true,
          ciphertext: 'PARTNER_ENCRYPTED_CT',
          nonce: 'nonce-b',
          enc_version: 1,
        },
      ],
    };

    const lockedPayload = buildBackupPayload(raw, {
      coupleId: 'couple-1',
      coupleTimezone: 'Asia/Dhaka',
      meId: 'user-a',
      exportedAtIso: '2026-12-25T16:00:00.000Z',
    });
    expect(lockedPayload.tables.vault_items).toHaveLength(1);
    expect(lockedPayload.tables.vault_items[0].title).toBeNull();
    expect(lockedPayload.tables.vault_items[0].ciphertext).toBe('opaque-ct-a');
    expect(JSON.stringify(lockedPayload)).not.toContain('PARTNER_ENCRYPTED_CT');

    const unlockedMap = new Map([
      [
        'drawer-enc-a',
        {
          title: 'Silk scarf',
          link: null,
          budget: '1500',
          occasion: 'Birthday',
          notes: 'Deep olive',
        },
      ],
    ]);
    const unlockedPayload = buildBackupPayload(raw, {
      coupleId: 'couple-1',
      coupleTimezone: 'Asia/Dhaka',
      meId: 'user-a',
      exportedAtIso: '2026-12-25T16:00:00.000Z',
      decryptedVaultItemsById: unlockedMap,
    });
    expect(unlockedPayload.tables.vault_items).toHaveLength(1);
    expect(unlockedPayload.tables.vault_items[0].title).toBe('Silk scarf');
    expect(unlockedPayload.tables.vault_items[0].notes).toBe('Deep olive');
    expect(JSON.stringify(unlockedPayload)).not.toContain('PARTNER_ENCRYPTED_CT');
  });
});
