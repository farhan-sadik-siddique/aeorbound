import { supabase } from '../../lib/supabase';
import {
  DEFAULT_EMBEDDING_MODEL_KEY,
  sharedOnDeviceModels,
  type ProgressCallback,
} from '../../lib/ml/workerManager';
import type { Database } from '../../types/database';
import type { SearchDocument } from './bm25';
import { formatE5Passage, formatE5Query, sha256Hex } from './hybrid';
import { makeDocumentKey } from './indexStore';

/**
 * Raw allowlisted rows pulled under current RLS.
 * Strict exclusions enforced both here and in Postgres:
 * - Private Drawer (vault_items), all Repair tables, daily_answers,
 *   accord_votes, attunement_answers are never queried.
 * - Sealed letters require todayIso >= unlock_date.
 * - Reasons (love_jar_notes) require drawn_at to be non-null.
 * - Weekly reflections and monthly reviews require both partners to submit.
 * - Agreements require status in ('active', 'reviewed').
 * - Timeline entries and bucket items require deleted_at to be null.
 */
export interface AllowlistedArchiveSnapshot {
  timeline_entries: Array<{
    id: string;
    title: string;
    body: string;
    entry_date: string;
    created_by: string;
    updated_at: string;
    deleted_at: string | null;
  }>;
  goodnight_notes: Array<{
    id: string;
    note: string | null;
    night_date: string;
    user_id: string;
    created_at: string;
  }>;
  weekly_reflections: Array<{
    id: string;
    week_start: string;
    user_id: string;
    went_well: string;
    was_hard: string;
    intention: string;
    submitted_at: string;
  }>;
  monthly_reviews: Array<{
    id: string;
    month: string;
    user_id: string;
    went_well: string;
    was_hard: string;
    intention: string;
    submitted_at: string;
  }>;
  agreements: Array<{
    id: string;
    title: string;
    body: string;
    status: string;
    created_by: string;
    updated_at: string;
  }>;
  bucket_items: Array<{
    id: string;
    title: string;
    notes: string | null;
    created_by: string;
    updated_at: string;
    deleted_at: string | null;
  }>;
  love_jar_notes: Array<
    Pick<
      Database['public']['Tables']['love_jar_notes']['Row'],
      'id' | 'couple_id' | 'author_id' | 'note' | 'created_at' | 'drawn_at' | 'drawn_by'
    >
  >;
  coupons: Array<{
    id: string;
    title: string;
    description: string | null;
    created_by: string;
    created_at: string;
  }>;
  milestones: Array<{
    id: string;
    title: string;
    milestone_date: string;
    created_by: string | null;
    created_at: string;
  }>;
  sealed_letters: Array<{
    id: string;
    title: string | null;
    body: string | null;
    unlock_date: string;
    sender_id: string;
    created_at: string;
    encrypted?: boolean | null;
  }>;
}

export function buildAllowlistedDocuments(
  snapshot: AllowlistedArchiveSnapshot,
  todayIso: string
): SearchDocument[] {
  const docs: SearchDocument[] = [];

  for (const row of snapshot.timeline_entries) {
    if (row.deleted_at) continue;
    docs.push({
      key: makeDocumentKey('timeline_entries', row.id),
      sourceTable: 'timeline_entries',
      sourceId: row.id,
      title: row.title,
      body: row.body,
      dateIso: row.entry_date,
      authorId: row.created_by,
      updatedAt: row.updated_at,
    });
  }

  for (const row of snapshot.goodnight_notes) {
    if (!row.note || !row.note.trim()) continue;
    docs.push({
      key: makeDocumentKey('goodnight_notes', row.id),
      sourceTable: 'goodnight_notes',
      sourceId: row.id,
      title: `Goodnight note (${row.night_date})`,
      body: row.note,
      dateIso: row.night_date,
      authorId: row.user_id,
      updatedAt: row.created_at,
    });
  }

  const submittedWeeks = new Map<string, Set<string>>();
  for (const row of snapshot.weekly_reflections) {
    if (!row.submitted_at) continue;
    const authors = submittedWeeks.get(row.week_start) ?? new Set<string>();
    authors.add(row.user_id);
    submittedWeeks.set(row.week_start, authors);
  }
  for (const row of snapshot.weekly_reflections) {
    if ((submittedWeeks.get(row.week_start)?.size ?? 0) < 2) continue;
    const body = [row.went_well, row.was_hard, row.intention]
      .filter((part) => Boolean(part && part.trim()))
      .join(' ');
    if (!body) continue;
    docs.push({
      key: makeDocumentKey('weekly_reflections', row.id),
      sourceTable: 'weekly_reflections',
      sourceId: row.id,
      title: `Weekly reflection (${row.week_start})`,
      body,
      dateIso: row.week_start,
      authorId: row.user_id,
      updatedAt: row.submitted_at,
    });
  }

  const submittedMonths = new Map<string, Set<string>>();
  for (const row of snapshot.monthly_reviews) {
    if (!row.submitted_at) continue;
    const authors = submittedMonths.get(row.month) ?? new Set<string>();
    authors.add(row.user_id);
    submittedMonths.set(row.month, authors);
  }
  for (const row of snapshot.monthly_reviews) {
    if ((submittedMonths.get(row.month)?.size ?? 0) < 2) continue;
    const body = [row.went_well, row.was_hard, row.intention]
      .filter((part) => Boolean(part && part.trim()))
      .join(' ');
    if (!body) continue;
    docs.push({
      key: makeDocumentKey('monthly_reviews', row.id),
      sourceTable: 'monthly_reviews',
      sourceId: row.id,
      title: `Monthly review (${row.month.slice(0, 7)})`,
      body,
      dateIso: row.month,
      authorId: row.user_id,
      updatedAt: row.submitted_at,
    });
  }

  for (const row of snapshot.agreements) {
    if (row.status !== 'active' && row.status !== 'reviewed') continue;
    docs.push({
      key: makeDocumentKey('agreements', row.id),
      sourceTable: 'agreements',
      sourceId: row.id,
      title: row.title,
      body: row.body,
      dateIso: row.updated_at.slice(0, 10),
      authorId: row.created_by,
      updatedAt: row.updated_at,
    });
  }

  for (const row of snapshot.bucket_items) {
    if (row.deleted_at) continue;
    docs.push({
      key: makeDocumentKey('bucket_items', row.id),
      sourceTable: 'bucket_items',
      sourceId: row.id,
      title: row.title,
      body: row.notes ?? '',
      dateIso: row.updated_at.slice(0, 10),
      authorId: row.created_by,
      updatedAt: row.updated_at,
    });
  }

  for (const row of snapshot.love_jar_notes) {
    if (!row.drawn_at) continue;
    docs.push({
      key: makeDocumentKey('love_jar_notes', row.id),
      sourceTable: 'love_jar_notes',
      sourceId: row.id,
      title: 'Reason',
      body: row.note,
      dateIso: row.created_at.slice(0, 10),
      authorId: row.author_id,
      updatedAt: row.drawn_at,
    });
  }

  for (const row of snapshot.coupons) {
    docs.push({
      key: makeDocumentKey('coupons', row.id),
      sourceTable: 'coupons',
      sourceId: row.id,
      title: row.title,
      body: row.description ?? '',
      dateIso: row.created_at.slice(0, 10),
      authorId: row.created_by,
      updatedAt: row.created_at,
    });
  }

  for (const row of snapshot.milestones) {
    docs.push({
      key: makeDocumentKey('milestones', row.id),
      sourceTable: 'milestones',
      sourceId: row.id,
      title: row.title,
      body: row.milestone_date,
      dateIso: row.milestone_date,
      authorId: row.created_by,
      updatedAt: row.created_at,
    });
  }

  for (const row of snapshot.sealed_letters) {
    if (!todayIso || todayIso < row.unlock_date) continue;
    if (row.encrypted) continue;
    if (!row.title || !row.body) continue;
    docs.push({
      key: makeDocumentKey('sealed_letters', row.id),
      sourceTable: 'sealed_letters',
      sourceId: row.id,
      title: row.title,
      body: row.body,
      dateIso: row.unlock_date,
      authorId: row.sender_id,
      updatedAt: row.created_at,
    });
  }

  return docs;
}

export async function fetchAllowlistedDocuments(
  coupleId: string,
  todayIso: string
): Promise<SearchDocument[]> {
  const [
    timelineRes,
    goodnightRes,
    weeklyRes,
    monthlyRes,
    agreementsRes,
    bucketRes,
    reasonsRes,
    promisesRes,
    milestonesRes,
    lettersRes,
  ] = await Promise.all([
    supabase
      .from('timeline_entries')
      .select('id, title, body, entry_date, created_by, updated_at, deleted_at')
      .eq('couple_id', coupleId)
      .is('deleted_at', null),
    supabase
      .from('goodnight_notes')
      .select('id, note, night_date, user_id, created_at')
      .eq('couple_id', coupleId)
      .not('note', 'is', null),
    supabase
      .from('weekly_reflections')
      .select('id, week_start, user_id, went_well, was_hard, intention, submitted_at')
      .eq('couple_id', coupleId),
    supabase
      .from('monthly_reviews')
      .select('id, month, user_id, went_well, was_hard, intention, submitted_at')
      .eq('couple_id', coupleId),
    supabase
      .from('agreements')
      .select('id, title, body, status, created_by, updated_at')
      .eq('couple_id', coupleId)
      .in('status', ['active', 'reviewed']),
    supabase
      .from('bucket_items')
      .select('id, title, notes, created_by, updated_at, deleted_at')
      .eq('couple_id', coupleId)
      .is('deleted_at', null),
    supabase
      .from('love_jar_notes')
      .select('*')
      .eq('couple_id', coupleId),
    supabase
      .from('coupons')
      .select('id, title, description, created_by, created_at')
      .eq('couple_id', coupleId),
    supabase
      .from('milestones')
      .select('id, title, milestone_date, created_by, created_at')
      .eq('couple_id', coupleId),
    supabase
      .from('sealed_letters')
      .select('*')
      .eq('couple_id', coupleId)
      .lte('unlock_date', todayIso),
  ]);

  return buildAllowlistedDocuments(
    {
      timeline_entries: timelineRes.data ?? [],
      goodnight_notes: goodnightRes.data ?? [],
      weekly_reflections: weeklyRes.data ?? [],
      monthly_reviews: monthlyRes.data ?? [],
      agreements: agreementsRes.data ?? [],
      bucket_items: bucketRes.data ?? [],
      love_jar_notes: reasonsRes.data ?? [],
      coupons: promisesRes.data ?? [],
      milestones: milestonesRes.data ?? [],
      sealed_letters: (lettersRes.data ?? []).map((row) => ({
        ...row,
        encrypted: (row as { encrypted?: boolean | null }).encrypted ?? false,
      })),
    },
    todayIso
  );
}

export async function embedAndStoreDocuments(
  docs: ReadonlyArray<SearchDocument>,
  onProgress?: ProgressCallback
): Promise<{ stored: number; skipped: number }> {
  let stored = 0;
  let skipped = 0;
  const batchSize = 8;

  for (let i = 0; i < docs.length; i += batchSize) {
    const chunk = docs.slice(i, i + batchSize);
    const passages = chunk.map((d) => formatE5Passage(d.title, d.body));
    const { vectors } = await sharedOnDeviceModels.embedTexts(passages, { onProgress });

    for (let j = 0; j < chunk.length; j++) {
      const doc = chunk[j];
      const vec = vectors[j];
      if (!vec || vec.length !== 384) {
        skipped += 1;
        continue;
      }
      const textHash = await sha256Hex(passages[j]);
      const { error } = await supabase.rpc('upsert_embedding', {
        p_source_table: doc.sourceTable,
        p_source_id: doc.sourceId,
        p_text_hash: textHash,
        p_model_key: DEFAULT_EMBEDDING_MODEL_KEY,
        p_embedding: `[${vec.join(',')}]`,
      });
      if (error) skipped += 1;
      else stored += 1;
    }
  }

  return { stored, skipped };
}

export async function querySemanticSimilar(
  queryText: string,
  limit = 20,
  onProgress?: ProgressCallback
): Promise<Array<{ key: string; similarity: number }>> {
  const { vectors } = await sharedOnDeviceModels.embedTexts([formatE5Query(queryText)], {
    onProgress,
  });
  const qVec = vectors[0];
  if (!qVec || qVec.length !== 384) return [];

  const { data, error } = await supabase.rpc('search_similar', {
    p_embedding: `[${qVec.join(',')}]`,
    p_model_key: DEFAULT_EMBEDDING_MODEL_KEY,
    p_k: limit,
  });
  if (error || !data) return [];

  return data.map((row) => ({
    key: makeDocumentKey(row.source_table, row.source_id),
    similarity: Number(row.similarity) || 0,
  }));
}
