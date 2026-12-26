import type { Database as GeneratedDatabase } from './database';

export type Stage28Database = {
  public: {
    Tables: Omit<GeneratedDatabase['public']['Tables'], 'profiles'> & {
      profiles: {
        Row: GeneratedDatabase['public']['Tables']['profiles']['Row'] & {
          theme: string;
          paper_grain: boolean;
        };
        ComputedFields: never;
        Insert: GeneratedDatabase['public']['Tables']['profiles']['Insert'] & {
          theme?: string;
          paper_grain?: boolean;
        };
        Update: GeneratedDatabase['public']['Tables']['profiles']['Update'] & {
          theme?: string;
          paper_grain?: boolean;
        };
        Relationships: GeneratedDatabase['public']['Tables']['profiles']['Relationships'];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          couple_id: string | null;
          endpoint: string;
          p256dh: string;
          auth: string;
          enabled: boolean;
          created_at: string;
          last_seen_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          user_id: string;
          couple_id?: string | null;
          endpoint: string;
          p256dh: string;
          auth: string;
          enabled?: boolean;
          created_at?: string;
          last_seen_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          couple_id?: string | null;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          enabled?: boolean;
          created_at?: string;
          last_seen_at?: string;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          user_id: string;
          signal_enabled: boolean;
          letter_unlock_enabled: boolean;
          daily_answer_enabled: boolean;
          repair_revisit_enabled: boolean;
          quiet_start: string | null;
          quiet_end: string | null;
          show_details: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          user_id: string;
          signal_enabled?: boolean;
          letter_unlock_enabled?: boolean;
          daily_answer_enabled?: boolean;
          repair_revisit_enabled?: boolean;
          quiet_start?: string | null;
          quiet_end?: string | null;
          show_details?: boolean;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          signal_enabled?: boolean;
          letter_unlock_enabled?: boolean;
          daily_answer_enabled?: boolean;
          repair_revisit_enabled?: boolean;
          quiet_start?: string | null;
          quiet_end?: string | null;
          show_details?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_log: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          status: string;
          http_status: number | null;
          created_at: string;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: GeneratedDatabase['public']['Views'];
    Functions: GeneratedDatabase['public']['Functions'] & {
      is_in_quiet_hours: {
        Args: { p_user_id: string; p_at?: string };
        Returns: boolean;
      };
      keep_alive_ping: {
        Args: Record<string, never>;
        Returns: boolean;
      };
    };
    Enums: GeneratedDatabase['public']['Enums'];
    CompositeTypes: GeneratedDatabase['public']['CompositeTypes'];
  };
};
