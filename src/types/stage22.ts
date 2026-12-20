import type { Json } from './database';

export type AccordKind = 'movie' | 'cafe' | 'date';
export type AccordStatus = 'open' | 'closed';
export type AccordVoteValue = 'yes' | 'no';

export type AccordSessionRow = {
  id: string;
  couple_id: string;
  kind: AccordKind;
  title: string;
  status: AccordStatus;
  chosen_item_id: string | null;
  closed_at: string | null;
  created_by: string;
  created_at: string;
};

export type AccordItemRow = {
  id: string;
  session_id: string;
  label: string;
  normalized_label: string;
  added_by: string;
  created_at: string;
};

export type AccordVoteRow = {
  item_id: string;
  voter_id: string;
  vote: AccordVoteValue;
  voted_at: string;
};

export type AccordResultRow = {
  item_id: string;
  label: string;
  my_vote: AccordVoteValue | null;
  partner_voted: boolean;
  matched: boolean;
};

export type AttunementAnswerRow = {
  id: string;
  couple_id: string;
  subject_id: string;
  question_id: string;
  answer_option: number;
  answered_at: string;
};

export type AttunementGuessRow = {
  id: string;
  couple_id: string;
  guesser_id: string;
  subject_id: string;
  question_id: string;
  round: number;
  guess_option: number;
  correct: boolean;
  guessed_at: string;
};

export type BucketItemRow = {
  id: string;
  couple_id: string;
  title: string;
  notes: string | null;
  status: 'open' | 'done';
  done_at: string | null;
  position: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type DreamFundRow = {
  id: string;
  couple_id: string;
  title: string;
  target_minor: number;
  currency: string;
  due_on: string | null;
  status: 'open' | 'reached' | 'archived';
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type DreamContributionRow = {
  id: string;
  fund_id: string;
  couple_id: string;
  amount_minor: number;
  contributed_by: string;
  contributed_on: string;
  note: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type Stage22Tables = {
  accord_sessions: {
    Row: AccordSessionRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      kind: AccordKind;
      title: string;
      status?: AccordStatus;
      chosen_item_id?: string | null;
      closed_at?: string | null;
      created_by: string;
      created_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      kind?: AccordKind;
      title?: string;
      status?: AccordStatus;
      chosen_item_id?: string | null;
      closed_at?: string | null;
      created_by?: string;
      created_at?: string;
    };
    Relationships: [];
  };
  accord_items: {
    Row: AccordItemRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      session_id: string;
      label: string;
      normalized_label: string;
      added_by: string;
      created_at?: string;
    };
    Update: {
      id?: string;
      session_id?: string;
      label?: string;
      normalized_label?: string;
      added_by?: string;
      created_at?: string;
    };
    Relationships: [];
  };
  accord_votes: {
    Row: AccordVoteRow;
    ComputedFields: never;
    Insert: {
      item_id: string;
      voter_id: string;
      vote: AccordVoteValue;
      voted_at?: string;
    };
    Update: {
      item_id?: string;
      voter_id?: string;
      vote?: AccordVoteValue;
      voted_at?: string;
    };
    Relationships: [];
  };
  attunement_answers: {
    Row: AttunementAnswerRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      subject_id: string;
      question_id: string;
      answer_option: number;
      answered_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      subject_id?: string;
      question_id?: string;
      answer_option?: number;
      answered_at?: string;
    };
    Relationships: [];
  };
  attunement_guesses: {
    Row: AttunementGuessRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      guesser_id: string;
      subject_id: string;
      question_id: string;
      round: number;
      guess_option: number;
      correct: boolean;
      guessed_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      guesser_id?: string;
      subject_id?: string;
      question_id?: string;
      round?: number;
      guess_option?: number;
      correct?: boolean;
      guessed_at?: string;
    };
    Relationships: [];
  };
  bucket_items: {
    Row: BucketItemRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      title: string;
      notes?: string | null;
      status?: 'open' | 'done';
      done_at?: string | null;
      position?: number;
      created_by: string;
      created_at?: string;
      updated_at?: string;
      deleted_at?: string | null;
    };
    Update: {
      id?: string;
      couple_id?: string;
      title?: string;
      notes?: string | null;
      status?: 'open' | 'done';
      done_at?: string | null;
      position?: number;
      created_by?: string;
      created_at?: string;
      updated_at?: string;
      deleted_at?: string | null;
    };
    Relationships: [];
  };
  dream_funds: {
    Row: DreamFundRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      title: string;
      target_minor: number;
      currency?: string;
      due_on?: string | null;
      status?: 'open' | 'reached' | 'archived';
      created_by: string;
      created_at?: string;
      updated_at?: string;
      deleted_at?: string | null;
    };
    Update: {
      id?: string;
      couple_id?: string;
      title?: string;
      target_minor?: number;
      currency?: string;
      due_on?: string | null;
      status?: 'open' | 'reached' | 'archived';
      created_by?: string;
      created_at?: string;
      updated_at?: string;
      deleted_at?: string | null;
    };
    Relationships: [];
  };
  dream_contributions: {
    Row: DreamContributionRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      fund_id: string;
      couple_id: string;
      amount_minor: number;
      contributed_by: string;
      contributed_on: string;
      note?: string | null;
      created_at?: string;
      deleted_at?: string | null;
    };
    Update: {
      id?: string;
      fund_id?: string;
      couple_id?: string;
      amount_minor?: number;
      contributed_by?: string;
      contributed_on?: string;
      note?: string | null;
      created_at?: string;
      deleted_at?: string | null;
    };
    Relationships: [];
  };
};

export type Stage22Functions = {
  accord_results: {
    Args: { p_session: string };
    Returns: AccordResultRow[];
  };
  close_accord_session: {
    Args: { p_session: string; p_chosen_item?: string | null };
    Returns: AccordSessionRow;
  };
  submit_attunement_guess: {
    Args: { p_subject: string; p_question: string; p_guess: number };
    Returns: Json;
  };
  attunement_partner_ready_questions: {
    Args: Record<string, never>;
    Returns: Array<{ question_id: string }>;
  };
};
