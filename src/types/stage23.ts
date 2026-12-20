import type { Json } from './database';

export type TimelineEntryRow = {
  id: string;
  couple_id: string;
  entry_date: string;
  title: string;
  body: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type TimelineFeedKind = 'entry' | 'milestone' | 'letter' | 'bucket' | 'promise' | 'fund';

export type TimelineFeedRow = {
  kind: TimelineFeedKind | string;
  item_date: string;
  title: string;
  ref_id: string;
};

export type WeeklyReflectionRow = {
  id: string;
  couple_id: string;
  user_id: string;
  week_start: string;
  went_well: string;
  was_hard: string;
  intention: string;
  submitted_at: string;
};

export type GoodnightNoteRow = {
  id: string;
  couple_id: string;
  user_id: string;
  night_date: string;
  note: string | null;
  created_at: string;
};

export type UserSettingsRow = {
  user_id: string;
  hide_streaks: boolean;
  updated_at: string;
};

export type RepairStatus =
  | 'cooling_off'
  | 'writing'
  | 'revealed'
  | 'agreed'
  | 'closed'
  | 'abandoned';

export type RepairOutcome = 'worked' | 'partly' | 'not_yet';

export type RepairThreadRow = {
  id: string;
  couple_id: string;
  started_by: string;
  status: RepairStatus;
  cooling_until: string;
  agreed_step: string | null;
  proposed_by: string | null;
  revisit_on: string | null;
  outcome: RepairOutcome | null;
  created_at: string;
  updated_at: string;
};

export type RepairEntryRow = {
  id: string;
  thread_id: string;
  author_id: string;
  what_happened: string;
  what_needed: string;
  submitted_at: string;
};

export type RepairConfirmationRow = {
  thread_id: string;
  user_id: string;
  confirmed_at: string;
};

export type MonthlyReviewRow = {
  id: string;
  couple_id: string;
  user_id: string;
  month: string;
  went_well: string;
  was_hard: string;
  intention: string;
  submitted_at: string;
};

export type AgreementStatus = 'draft' | 'active' | 'reviewed' | 'retired';

export type AgreementRow = {
  id: string;
  couple_id: string;
  title: string;
  body: string;
  agreed_on: string | null;
  review_on: string;
  status: AgreementStatus;
  supersedes_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type AgreementConfirmationRow = {
  agreement_id: string;
  user_id: string;
  confirmed_at: string;
};

export type Stage23Tables = {
  timeline_entries: {
    Row: TimelineEntryRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      entry_date: string;
      title: string;
      body?: string;
      created_by: string;
      created_at?: string;
      updated_at?: string;
      deleted_at?: string | null;
    };
    Update: {
      id?: string;
      couple_id?: string;
      entry_date?: string;
      title?: string;
      body?: string;
      created_by?: string;
      created_at?: string;
      updated_at?: string;
      deleted_at?: string | null;
    };
    Relationships: [];
  };
  weekly_reflections: {
    Row: WeeklyReflectionRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      user_id: string;
      week_start: string;
      went_well: string;
      was_hard: string;
      intention: string;
      submitted_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      user_id?: string;
      week_start?: string;
      went_well?: string;
      was_hard?: string;
      intention?: string;
      submitted_at?: string;
    };
    Relationships: [];
  };
  goodnight_notes: {
    Row: GoodnightNoteRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      user_id: string;
      night_date: string;
      note?: string | null;
      created_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      user_id?: string;
      night_date?: string;
      note?: string | null;
      created_at?: string;
    };
    Relationships: [];
  };
  user_settings: {
    Row: UserSettingsRow;
    ComputedFields: never;
    Insert: {
      user_id: string;
      hide_streaks?: boolean;
      updated_at?: string;
    };
    Update: {
      user_id?: string;
      hide_streaks?: boolean;
      updated_at?: string;
    };
    Relationships: [];
  };
  repair_threads: {
    Row: RepairThreadRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      started_by: string;
      status?: RepairStatus;
      cooling_until: string;
      agreed_step?: string | null;
      proposed_by?: string | null;
      revisit_on?: string | null;
      outcome?: RepairOutcome | null;
      created_at?: string;
      updated_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      started_by?: string;
      status?: RepairStatus;
      cooling_until?: string;
      agreed_step?: string | null;
      proposed_by?: string | null;
      revisit_on?: string | null;
      outcome?: RepairOutcome | null;
      created_at?: string;
      updated_at?: string;
    };
    Relationships: [];
  };
  repair_entries: {
    Row: RepairEntryRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      thread_id: string;
      author_id: string;
      what_happened: string;
      what_needed: string;
      submitted_at?: string;
    };
    Update: {
      id?: string;
      thread_id?: string;
      author_id?: string;
      what_happened?: string;
      what_needed?: string;
      submitted_at?: string;
    };
    Relationships: [];
  };
  repair_confirmations: {
    Row: RepairConfirmationRow;
    ComputedFields: never;
    Insert: {
      thread_id: string;
      user_id: string;
      confirmed_at?: string;
    };
    Update: {
      thread_id?: string;
      user_id?: string;
      confirmed_at?: string;
    };
    Relationships: [];
  };
  monthly_reviews: {
    Row: MonthlyReviewRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      user_id: string;
      month: string;
      went_well: string;
      was_hard: string;
      intention: string;
      submitted_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      user_id?: string;
      month?: string;
      went_well?: string;
      was_hard?: string;
      intention?: string;
      submitted_at?: string;
    };
    Relationships: [];
  };
  agreements: {
    Row: AgreementRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      title: string;
      body: string;
      agreed_on?: string | null;
      review_on: string;
      status?: AgreementStatus;
      supersedes_id?: string | null;
      created_by: string;
      created_at?: string;
      updated_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      title?: string;
      body?: string;
      agreed_on?: string | null;
      review_on?: string;
      status?: AgreementStatus;
      supersedes_id?: string | null;
      created_by?: string;
      created_at?: string;
      updated_at?: string;
    };
    Relationships: [];
  };
  agreement_confirmations: {
    Row: AgreementConfirmationRow;
    ComputedFields: never;
    Insert: {
      agreement_id: string;
      user_id: string;
      confirmed_at?: string;
    };
    Update: {
      agreement_id?: string;
      user_id?: string;
      confirmed_at?: string;
    };
    Relationships: [];
  };
};

export type Stage23Functions = {
  timeline_feed: {
    Args: { p_from: string; p_to: string };
    Returns: TimelineFeedRow[];
  };
  on_this_day: {
    Args: { p_date?: string };
    Returns: TimelineFeedRow[];
  };
  both_submitted_weekly_reflection: {
    Args: { p_couple: string; p_week_start: string };
    Returns: boolean;
  };
  get_weekly_reflection_pair: {
    Args: { p_week_start: string };
    Returns: Json;
  };
  goodnight_streak: {
    Args: { p_couple: string };
    Returns: Json;
  };
  start_repair_thread: {
    Args: { p_cooling_hours: number };
    Returns: RepairThreadRow;
  };
  submit_repair_entry: {
    Args: { p_thread: string; p_what_happened: string; p_what_needed: string };
    Returns: Json;
  };
  propose_repair_step: {
    Args: { p_thread: string; p_agreed_step: string; p_revisit_on: string };
    Returns: RepairThreadRow;
  };
  confirm_repair_step: {
    Args: { p_thread: string };
    Returns: RepairThreadRow;
  };
  record_repair_outcome: {
    Args: { p_thread: string; p_outcome: RepairOutcome };
    Returns: RepairThreadRow;
  };
  abandon_repair_thread: {
    Args: { p_thread: string };
    Returns: RepairThreadRow;
  };
  get_repair_thread_state: {
    Args: { p_thread: string };
    Returns: Json;
  };
  both_submitted_monthly_review: {
    Args: { p_couple: string; p_month: string };
    Returns: boolean;
  };
  get_monthly_review_pair: {
    Args: { p_month: string };
    Returns: Json;
  };
  create_agreement: {
    Args: {
      p_title: string;
      p_body: string;
      p_review_on: string;
      p_supersedes_id?: string;
    };
    Returns: AgreementRow;
  };
  confirm_agreement: {
    Args: { p_agreement: string };
    Returns: AgreementRow;
  };
  retire_agreement: {
    Args: { p_agreement: string };
    Returns: AgreementRow;
  };
};
