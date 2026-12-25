/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAllowlistedDocuments, type AllowlistedArchiveSnapshot } from './searchRepo';

function syntheticSnapshot(): AllowlistedArchiveSnapshot {
  return {
    timeline_entries: [
      {
        id: 'tl-ok',
        title: 'Visible memory',
        body: 'Afternoon tea near the lake.',
        entry_date: '2026-05-01',
        created_by: 'u1',
        updated_at: '2026-05-01T10:00:00Z',
        deleted_at: null,
      },
      {
        id: 'tl-del',
        title: 'Deleted memory',
        body: 'SECRET_DELETED_TIMELINE',
        entry_date: '2026-05-02',
        created_by: 'u1',
        updated_at: '2026-05-02T10:00:00Z',
        deleted_at: '2026-05-03T10:00:00Z',
      },
    ],
    goodnight_notes: [
      { id: 'gn-ok', note: 'Rest well tonight.', night_date: '2026-05-01', user_id: 'u1', created_at: '2026-05-01T21:00:00Z' },
      { id: 'gn-empty', note: '   ', night_date: '2026-05-02', user_id: 'u1', created_at: '2026-05-02T21:00:00Z' },
    ],
    weekly_reflections: [
      { id: 'wr-a', week_start: '2026-05-04', user_id: 'u1', went_well: 'Both submitted week', was_hard: '', intention: '', submitted_at: '2026-05-10T10:00:00Z' },
      { id: 'wr-b', week_start: '2026-05-04', user_id: 'u2', went_well: 'Calm weekend', was_hard: '', intention: '', submitted_at: '2026-05-10T11:00:00Z' },
      { id: 'wr-solo', week_start: '2026-05-11', user_id: 'u1', went_well: 'SECRET_UNREVEALED_WEEKLY', was_hard: '', intention: '', submitted_at: '2026-05-12T10:00:00Z' },
    ],
    monthly_reviews: [
      { id: 'mr-solo', month: '2026-05-01', user_id: 'u2', went_well: 'SECRET_UNREVEALED_MONTHLY', was_hard: '', intention: '', submitted_at: '2026-05-31T10:00:00Z' },
    ],
    agreements: [
      { id: 'ag-active', title: 'Dinner rule', body: 'Phones away on Friday.', status: 'active', created_by: 'u1', updated_at: '2026-05-01T10:00:00Z' },
      { id: 'ag-draft', title: 'Draft rule', body: 'SECRET_DRAFT_AGREEMENT', status: 'draft', created_by: 'u1', updated_at: '2026-05-01T10:00:00Z' },
      { id: 'ag-ret', title: 'Retired rule', body: 'SECRET_RETIRED_AGREEMENT', status: 'retired', created_by: 'u1', updated_at: '2026-05-01T10:00:00Z' },
    ],
    bucket_items: [
      { id: 'bi-ok', title: 'Visit Sylhet', notes: 'Train ride', created_by: 'u1', updated_at: '2026-05-01T10:00:00Z', deleted_at: null },
      { id: 'bi-del', title: 'Deleted goal', notes: 'SECRET_DELETED_BUCKET', created_by: 'u1', updated_at: '2026-05-01T10:00:00Z', deleted_at: '2026-05-04T10:00:00Z' },
    ],
    love_jar_notes: [
      { id: 'ln-drawn', couple_id: 'c1', author_id: 'u2', note: 'Drawn reason text', created_at: '2026-05-01T10:00:00Z', drawn_at: '2026-05-02T10:00:00Z', drawn_by: 'u1' },
      { id: 'ln-undrawn', couple_id: 'c1', author_id: 'u2', note: 'SECRET_UNDRAWN_REASON', created_at: '2026-05-01T10:00:00Z', drawn_at: null, drawn_by: null },
    ],
    coupons: [
      { id: 'cp-ok', title: 'Tea promise', description: 'Ginger tea on Sunday', created_by: 'u1', created_at: '2026-05-01T10:00:00Z' },
    ],
    milestones: [
      { id: 'ms-ok', title: 'First trip', milestone_date: '2025-11-10', created_by: 'u1', created_at: '2025-11-10T10:00:00Z' },
    ],
    sealed_letters: [
      { id: 'sl-open', title: 'Opened letter', body: 'Visible after unlock date.', unlock_date: '2026-05-10', sender_id: 'u2', created_at: '2026-04-01T10:00:00Z' },
      { id: 'sl-lock', title: 'Locked letter', body: 'SECRET_LOCKED_LETTER_BODY', unlock_date: '2026-06-01', sender_id: 'u1', created_at: '2026-04-01T10:00:00Z' },
      { id: 'sl-enc', title: 'Encrypted unlocked', body: 'SECRET_ENCRYPTED_LETTER_BODY', unlock_date: '2026-05-09', sender_id: 'u2', created_at: '2026-04-01T10:00:00Z', encrypted: true },
      { id: 'sl-null', title: null, body: null, unlock_date: '2026-05-08', sender_id: 'u2', created_at: '2026-04-01T10:00:00Z', encrypted: true },
    ],
  };
}

describe('Stage 2.5 search privacy exclusions', () => {
  it('excludes locked letters, encrypted letters, undrawn Reasons, unrevealed reflections/reviews, drafts, retired, and deleted rows', () => {
    const docs = buildAllowlistedDocuments(syntheticSnapshot(), '2026-05-15');
    const serialized = JSON.stringify(docs);

    expect(serialized).not.toContain('SECRET_DELETED_TIMELINE');
    expect(serialized).not.toContain('SECRET_UNREVEALED_WEEKLY');
    expect(serialized).not.toContain('SECRET_UNREVEALED_MONTHLY');
    expect(serialized).not.toContain('SECRET_DRAFT_AGREEMENT');
    expect(serialized).not.toContain('SECRET_RETIRED_AGREEMENT');
    expect(serialized).not.toContain('SECRET_DELETED_BUCKET');
    expect(serialized).not.toContain('SECRET_UNDRAWN_REASON');
    expect(serialized).not.toContain('SECRET_LOCKED_LETTER_BODY');
    expect(serialized).not.toContain('SECRET_ENCRYPTED_LETTER_BODY');

    expect(serialized).toContain('Visible memory');
    expect(serialized).toContain('Both submitted week');
    expect(serialized).toContain('Drawn reason text');
    expect(serialized).toContain('Visible after unlock date.');
  });

  it('prevents searchRepo.ts from querying denylisted tables', () => {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/search/searchRepo.ts'),
      'utf8'
    );
    const forbidden = [
      "from('vault_items')",
      "from('repair_threads')",
      "from('repair_entries')",
      "from('repair_confirmations')",
      "from('daily_answers')",
      "from('accord_votes')",
      "from('attunement_answers')",
    ];
    for (const pattern of forbidden) {
      expect(raw).not.toContain(pattern);
    }
  });
});
