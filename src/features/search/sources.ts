export type SearchableSourceTable =
  | 'timeline_entries'
  | 'goodnight_notes'
  | 'weekly_reflections'
  | 'monthly_reviews'
  | 'agreements'
  | 'bucket_items'
  | 'love_jar_notes'
  | 'coupons'
  | 'milestones'
  | 'sealed_letters';

export interface AllowlistedSourceDef {
  table: SearchableSourceTable;
  label: string;
  sqlPredicate: string;
  notes: string;
}

export interface DenylistedSourceDef {
  table: string;
  reason: string;
}

/**
 * Explicit allowlist of tables eligible for on-device keyword search and
 * server-side pgvector embedding storage (once visibility predicates pass).
 */
export const SEARCH_ALLOWLIST: ReadonlyArray<AllowlistedSourceDef> = [
  {
    table: 'timeline_entries',
    label: 'Timeline',
    sqlPredicate: 'couple_id = my_couple_id() and deleted_at is null',
    notes: 'Shared non-deleted timeline entries only.',
  },
  {
    table: 'goodnight_notes',
    label: 'Goodnight notes',
    sqlPredicate: 'couple_id = my_couple_id() and note is not null',
    notes: 'Shared nightly notes with text present.',
  },
  {
    table: 'weekly_reflections',
    label: 'Weekly reflections',
    sqlPredicate:
      'couple_id = my_couple_id() and public.both_submitted_weekly_reflection(couple_id, week_start)',
    notes: 'Indexed only after both partners have submitted for that week.',
  },
  {
    table: 'monthly_reviews',
    label: 'Monthly reviews',
    sqlPredicate:
      'couple_id = my_couple_id() and public.both_submitted_monthly_review(couple_id, month)',
    notes: 'Indexed only after both partners have submitted for that month.',
  },
  {
    table: 'agreements',
    label: 'Agreements',
    sqlPredicate: "couple_id = my_couple_id() and status in ('active', 'reviewed')",
    notes: 'Only mutually confirmed, non-retired agreements. Drafts and retired rows excluded.',
  },
  {
    table: 'bucket_items',
    label: 'Bucket list',
    sqlPredicate: 'couple_id = my_couple_id() and deleted_at is null',
    notes: 'Shared non-deleted bucket list items only.',
  },
  {
    table: 'love_jar_notes',
    label: 'Reasons',
    sqlPredicate: 'couple_id = my_couple_id() and drawn_at is not null',
    notes: 'Only Reasons already drawn. Undrawn rows (drawn_at is null) are excluded.',
  },
  {
    table: 'coupons',
    label: 'Promises',
    sqlPredicate: 'couple_id = my_couple_id()',
    notes: 'Shared couple promises.',
  },
  {
    table: 'milestones',
    label: 'Special days',
    sqlPredicate: 'couple_id = my_couple_id()',
    notes: 'Shared special days and anniversaries.',
  },
  {
    table: 'sealed_letters',
    label: 'Letters',
    sqlPredicate: 'couple_id = my_couple_id() and public.couple_today(couple_id) >= unlock_date',
    notes: 'Only unlocked letters in the couple timezone. Never indexed while locked, even for the sender.',
  },
];

/**
 * Explicit denylist covering every remaining table in src/types/database.ts.
 * A unit test fails if any generated Database table is missing from both lists.
 */
export const SEARCH_DENYLIST: ReadonlyArray<DenylistedSourceDef> = [
  { table: 'vault_items', reason: 'Private Drawer: strictly owner-only, never indexed or embedded.' },
  { table: 'repair_threads', reason: 'Repair quarantine: never indexed, embedded, or searched.' },
  { table: 'repair_entries', reason: 'Repair quarantine: never indexed, embedded, or searched.' },
  { table: 'repair_confirmations', reason: 'Repair quarantine: never indexed, embedded, or searched.' },
  { table: 'accord_votes', reason: 'Private/blind voting input: excluded from search.' },
  { table: 'attunement_answers', reason: 'Strictly subject-only quiz answers: excluded from search.' },
  { table: 'daily_answers', reason: 'Excluded per Stage 2.5 policy (denylisted by default).' },
  { table: 'model_consent', reason: 'Owner-only privacy consent settings.' },
  { table: 'audit_log', reason: 'Legacy closed table.' },
  { table: 'right_now_events', reason: 'Legacy closed table.' },
  { table: 'sharing_permissions', reason: 'Legacy closed table.' },
  { table: 'couples', reason: 'Structural couple record, not searchable prose.' },
  { table: 'couple_members', reason: 'Membership join table.' },
  { table: 'couple_settings', reason: 'Space configuration metadata.' },
  { table: 'invites', reason: 'Sensitive invite codes, never indexed.' },
  { table: 'profiles', reason: 'User profile metadata.' },
  { table: 'user_settings', reason: 'Owner-only UI preferences.' },
  { table: 'accord_items', reason: 'Structured voting session options.' },
  { table: 'accord_sessions', reason: 'Structured decision session metadata.' },
  { table: 'agreement_confirmations', reason: 'Agreement confirmation join table.' },
  { table: 'attunement_guesses', reason: 'Structured quiz guess log.' },
  { table: 'checkins', reason: 'Numeric pulse check-ins.' },
  { table: 'cycle_events', reason: 'Private/sensitive health event dates.' },
  { table: 'dream_contributions', reason: 'Numeric savings contribution ledger.' },
  { table: 'dream_funds', reason: 'Structured savings goal metadata.' },
  { table: 'event_types', reason: 'Internal event registry lookup.' },
  { table: 'events', reason: 'Append-only analytics event log.' },
  { table: 'partner_manuals', reason: 'Not part of Stage 2.5 searchable archive allowlist.' },
  { table: 'sparks', reason: 'Ephemeral Signal pings, not archive prose.' },
  { table: 'symptom_logs', reason: 'Sensitive symptom records.' },
  { table: 'wheel_options', reason: 'Structured Compass wheel labels.' },
  { table: 'search_embeddings', reason: 'Derived search embeddings table, never indexed as a source.' },
  { table: 'user_keys', reason: 'Owner-only wrapped encryption keys and public key metadata, never indexed.' },
  { table: 'guide_bookmarks', reason: 'Owner-only Library reading bookmarks, never indexed in couple search.' },
  { table: 'push_subscriptions', reason: 'Owner-only Web Push endpoints and keys, never indexed.' },
  { table: 'notification_preferences', reason: 'Owner-only notification toggles and quiet hours, never indexed.' },
  { table: 'push_log', reason: 'Owner-only delivery metadata log, never indexed.' },
  { table: 'messages', reason: 'Disappearing E2EE chat ciphertext, never indexed or embedded.' },
  { table: 'message_reactions', reason: 'Disappearing chat reactions, never indexed or embedded.' },
  { table: 'attachments', reason: 'Disappearing encrypted chat attachment metadata, never indexed or embedded.' },
  { table: 'calls', reason: 'Disappearing call log metadata, never indexed or embedded.' },
  { table: 'game_sessions', reason: 'Shared games state metadata, excluded from archive search.' },
  { table: 'game_moves', reason: 'Append-only games move log, excluded from archive search.' },
  { table: 'game_secrets', reason: 'Strictly server-only hidden game state, never exposed or indexed.' },
  { table: 'sealed_daily_answers', reason: 'Mutual-reveal daily prompt answers: withheld until both submit and excluded from search.' },
  { table: 'couple_doodles', reason: 'Vector stroke JSON for Shared Doodle Canvas, excluded from text search.' },
  { table: 'couple_spicy_deck_consent', reason: 'Per-partner opt-in consent state for After Dark deck, strictly excluded from search.' },
  { table: 'spicy_deck_sessions', reason: 'Dual-consent After Dark deck session state, strictly excluded from search.' },
];

const ALLOWLIST_SET = new Set<string>(SEARCH_ALLOWLIST.map((entry) => entry.table));
const DENYLIST_SET = new Set<string>(SEARCH_DENYLIST.map((entry) => entry.table));

export function isAllowlistedSource(table: string): table is SearchableSourceTable {
  return ALLOWLIST_SET.has(table);
}

export function isDenylistedSource(table: string): boolean {
  return DENYLIST_SET.has(table);
}
