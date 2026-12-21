import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database';

/**
 * Temporary Stage 2.5 type overlay for objects added by supabase/v2_5_search.sql.
 * Remove this file and switch callers back to Database once src/types/database.ts
 * is regenerated against live (orcmsdagndwzsyiggkrf) after v2_5_apply.sql.
 */
export interface SearchEmbeddingRow {
  id: string;
  couple_id: string;
  source_table: string;
  source_id: string;
  text_hash: string;
  model_key: string;
  embedding: string;
  created_by: string;
  created_at: string;
}

export interface SearchSimilarRow {
  source_table: string;
  source_id: string;
  text_hash: string;
  distance: number;
  similarity: number;
}

export interface LoveJarNoteWithDraw {
  id: string;
  couple_id: string;
  author_id: string;
  note: string;
  created_at: string;
  drawn_at?: string | null;
  drawn_by?: string | null;
}

export type Stage25SupabaseClient = SupabaseClient<Database>;

export async function callMarkReasonDrawn(
  client: Stage25SupabaseClient,
  noteId: string
): Promise<{ data: LoveJarNoteWithDraw | null; error: { message: string } | null }> {
  const rpc = client.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ data: LoveJarNoteWithDraw | null; error: { message: string } | null }>;
  return rpc('mark_reason_drawn', { p_note_id: noteId });
}

export async function callUpsertEmbedding(
  client: Stage25SupabaseClient,
  params: {
    sourceTable: string;
    sourceId: string;
    textHash: string;
    modelKey: string;
    embedding: ReadonlyArray<number>;
  }
): Promise<{ data: string | null; error: { message: string } | null }> {
  const vectorLiteral = `[${params.embedding.join(',')}]`;
  const rpc = client.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ data: string | null; error: { message: string } | null }>;
  return rpc('upsert_embedding', {
    p_source_table: params.sourceTable,
    p_source_id: params.sourceId,
    p_text_hash: params.textHash,
    p_model_key: params.modelKey,
    p_embedding: vectorLiteral,
  });
}

export async function callSearchSimilar(
  client: Stage25SupabaseClient,
  params: {
    embedding: ReadonlyArray<number>;
    modelKey?: string;
    k?: number;
  }
): Promise<{ data: SearchSimilarRow[] | null; error: { message: string } | null }> {
  const vectorLiteral = `[${params.embedding.join(',')}]`;
  const rpc = client.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ data: SearchSimilarRow[] | null; error: { message: string } | null }>;
  return rpc('search_similar', {
    p_embedding: vectorLiteral,
    p_model_key: params.modelKey ?? 'multilingual-e5-small',
    p_k: params.k ?? 20,
  });
}
