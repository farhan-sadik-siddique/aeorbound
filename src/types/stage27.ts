import type { Database } from './database';

type BaseTables = Database['public']['Tables'];
type ProfilesBase = BaseTables['profiles'];

export type GuideBookmarkRow = {
  user_id: string;
  guide_id: string;
  created_at: string;
};

export type GuideBookmarkInsert = {
  user_id: string;
  guide_id: string;
  created_at?: string;
};

/**
 * Temporary type overlay for Stage 2.7 schema additions (v2_7_i18n.sql).
 * Remove after regenerating src/types/database.ts against live post-apply.
 */
export type Stage27Database = {
  __InternalSupabase: Database['__InternalSupabase'];
  public: {
    Tables: Omit<BaseTables, 'profiles'> & {
      profiles: {
        Row: ProfilesBase['Row'] & {
          language: string;
          bengali_digits: boolean;
        };
        ComputedFields: never;
        Insert: ProfilesBase['Insert'] & {
          language?: string;
          bengali_digits?: boolean;
        };
        Update: ProfilesBase['Update'] & {
          language?: string;
          bengali_digits?: boolean;
        };
        Relationships: ProfilesBase['Relationships'];
      };
      guide_bookmarks: {
        Row: GuideBookmarkRow;
        ComputedFields: never;
        Insert: GuideBookmarkInsert;
        Update: Partial<GuideBookmarkInsert>;
        Relationships: [];
      };
    };
    Views: Database['public']['Views'];
    Functions: Database['public']['Functions'];
    Enums: Database['public']['Enums'];
    CompositeTypes: Database['public']['CompositeTypes'];
  };
};
