import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';
import type { Stage23Functions, Stage23Tables } from '../types/stage23';

export type AppDatabase = {
  __InternalSupabase: Database['__InternalSupabase'];
  public: {
    Tables: Database['public']['Tables'] & Stage23Tables;
    Views: Database['public']['Views'];
    Functions: Database['public']['Functions'] & Stage23Functions;
    Enums: Database['public']['Enums'];
    CompositeTypes: Database['public']['CompositeTypes'];
  };
};

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseKey);

export const supabase = createClient<AppDatabase>(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseKey || 'placeholder-key'
);
