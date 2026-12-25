import { supabase } from '../../lib/supabase';

/**
 * Fetches owner-only guide bookmarks from Supabase into React memory.
 * Never persists bookmarks to localStorage or aeorbound_offline_v1.
 */
export async function fetchMyGuideBookmarks(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('guide_bookmarks')
    .select('guide_id')
    .eq('user_id', userId);

  if (error) {
    throw new Error(error.message);
  }
  return new Set((data ?? []).map((row) => row.guide_id));
}

export async function addGuideBookmark(userId: string, guideId: string): Promise<void> {
  const { error } = await supabase
    .from('guide_bookmarks')
    .insert({ user_id: userId, guide_id: guideId });

  if (error) {
    throw new Error(error.message);
  }
}

export async function removeGuideBookmark(userId: string, guideId: string): Promise<void> {
  const { error } = await supabase
    .from('guide_bookmarks')
    .delete()
    .eq('user_id', userId)
    .eq('guide_id', guideId);

  if (error) {
    throw new Error(error.message);
  }
}
