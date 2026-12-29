import type { Database } from './types/database';

export interface KnowMeData {
  favorite_food?: string;
  coffee_order?: string;
  favorite_flowers?: string;
  favorite_color?: string;
  comfort_movie_song?: string;
  love_language?: string;
  ring_size?: string;
  clothing_size?: string;
  shoe_size?: string;
  allergies?: string;
  extra_notes?: string;
}

export interface PhasePlaybookItem {
  vibe: string;
  cravings: string;
  helps: string;
  avoid: string;
}

export type PhaseKey = 'menstrual' | 'follicular' | 'ovulatory' | 'luteal';
export type PhasePlaybooks = Partial<Record<PhaseKey, PhasePlaybookItem>>;

export interface Profile {
  id: string;
  display_name: string;
  birthday: string | null;
  timezone: string;
  cycle_module_enabled: boolean;
  irregular_cycle_mode: boolean;
  language?: 'en' | 'bn';
  bengali_digits?: boolean;
  theme?: 'nocturne' | 'vellum' | 'verdigris' | 'ember' | 'system';
  paper_grain?: boolean;
  know_me: KnowMeData;
  phase_playbooks: PhasePlaybooks;
}

export interface CoupleSettings {
  couple_id: string;
  couple_title: string;
  anniversary_date: string | null;
  relationship_started_at?: string | null;
  time_zone?: string | null;
}

export interface SparkEvent {
  id: string;
  couple_id: string;
  sender_id: string;
  spark_key: string;
  title: string;
  message: string | null;
  created_at: string;
}

export interface PartnerManualSection {
  id: string;
  owner_id: string;
  section_key: string;
  title: string;
  items: string[];
  is_shared: boolean;
  updated_at: string;
}

export interface CheckIn {
  id: string;
  owner_id: string;
  checkin_date: string;
  /** Integer score on the 1 to 10 scale. */
  mood: number;
  /** Integer score on the 1 to 10 scale. */
  energy: number;
  /** Integer score on the 1 to 10 scale. */
  social_battery: number;
  tags: string[];
  created_at: string;
}

export interface DailyAnswer {
  id: string;
  couple_id: string;
  prompt_date: string;
  prompt_text: string;
  author_id: string;
  answer: string;
  created_at: string;
}

export interface SealedEnvelope {
  id: string;
  sender_id: string;
  title: string;
  unlock_date: string;
  created_at: string;
  is_unlocked: boolean;
}

export interface SealedLetterFull {
  id: string;
  couple_id: string;
  sender_id: string;
  title: string;
  body: string;
  unlock_date: string;
  created_at: string;
}

export interface LoveJarNote {
  id: string;
  couple_id: string;
  author_id: string;
  note: string;
  created_at: string;
}

export interface CouponItem {
  id: string;
  couple_id: string;
  created_by: string;
  title: string;
  description: string | null;
  redeemed_at: string | null;
  redeemed_by: string | null;
  created_at: string;
}

export interface WheelOption {
  id: string;
  couple_id: string;
  category: string;
  label: string;
  created_at: string;
}

export interface MilestoneItem {
  id: string;
  couple_id: string;
  created_by: string | null;
  title: string;
  milestone_date: string;
  category: string;
  recurring: boolean;
  created_at: string;
}

export interface VaultItem {
  id: string;
  owner_id: string;
  title: string;
  link: string | null;
  budget: string | null;
  occasion: string | null;
  notes: string | null;
  purchased: boolean;
  created_at: string;
}

export interface CycleEvent {
  id: string;
  owner_id: string;
  start_date: string;
  end_date: string | null;
  flow: 'light' | 'medium' | 'heavy' | 'spotting' | null;
  notes: string | null;
  created_at: string;
}

export interface SymptomLog {
  id: string;
  owner_id: string;
  log_date: string;
  symptoms: string[];
  notes: string | null;
  created_at: string;
}

export type EventRow = Database['public']['Tables']['events']['Row'];
export type AccordKind = 'movie' | 'cafe' | 'date';
export type AccordStatus = 'open' | 'closed';
export type AccordVoteValue = 'yes' | 'no';
export type AccordSessionRow = Database['public']['Tables']['accord_sessions']['Row'];
export type AccordResultRow = Omit<
  Database['public']['Functions']['accord_results']['Returns'][number],
  'my_vote'
> & {
  my_vote: string | null;
};
export type AttunementGuessRow = Database['public']['Tables']['attunement_guesses']['Row'];
export type BucketItemRow = Database['public']['Tables']['bucket_items']['Row'];
export type DreamFundRow = Database['public']['Tables']['dream_funds']['Row'];
export type DreamContributionRow = Database['public']['Tables']['dream_contributions']['Row'];

export type TimelineEntryRow = Database['public']['Tables']['timeline_entries']['Row'];
export type TimelineFeedKind = 'entry' | 'milestone' | 'letter' | 'bucket' | 'promise' | 'fund';
export type TimelineFeedRow = Database['public']['Functions']['timeline_feed']['Returns'][number];
export type WeeklyReflectionRow = Database['public']['Tables']['weekly_reflections']['Row'];
export type GoodnightNoteRow = Database['public']['Tables']['goodnight_notes']['Row'];
export type MonthlyReviewRow = Database['public']['Tables']['monthly_reviews']['Row'];
export type AgreementStatus = 'draft' | 'active' | 'reviewed' | 'retired';
export type AgreementRow = Omit<Database['public']['Tables']['agreements']['Row'], 'status'> & {
  status: AgreementStatus;
};
export type AgreementConfirmationRow =
  Database['public']['Tables']['agreement_confirmations']['Row'];
export type ChatMessageRow = Database['public']['Tables']['messages']['Row'];
export type MessageReactionRow = Database['public']['Tables']['message_reactions']['Row'];
export type ChatAttachmentRow = Database['public']['Tables']['attachments']['Row'];
export type CallRow = Database['public']['Tables']['calls']['Row'];
export type SpicyDeckLevel = 'warm' | 'bold' | 'deep';
export type SpicyDeckConsentRow = Database['public']['Tables']['couple_spicy_deck_consent']['Row'];
export type SpicyDeckSessionRow = Database['public']['Tables']['spicy_deck_sessions']['Row'];
