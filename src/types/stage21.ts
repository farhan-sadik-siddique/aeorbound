import type { Json } from './database';

export type EventTypeRow = {
  event_type: string;
  schema_version: number;
  visibility: string;
  allowed_payload_keys: string[];
  created_at: string;
};

export type EventRow = {
  id: string;
  couple_id: string;
  actor_id: string;
  event_type: string;
  schema_version: number;
  occurred_at: string;
  local_date: string;
  visibility: string;
  payload: Json;
  client_event_id: string;
  created_at: string;
};

export type ModelConsentRow = {
  user_id: string;
  model_key: string;
  enabled: boolean;
  updated_at: string;
};

export type Stage21Tables = {
  event_types: {
    Row: EventTypeRow;
    ComputedFields: never;
    Insert: {
      event_type: string;
      schema_version: number;
      visibility: string;
      allowed_payload_keys?: string[];
      created_at?: string;
    };
    Update: {
      event_type?: string;
      schema_version?: number;
      visibility?: string;
      allowed_payload_keys?: string[];
      created_at?: string;
    };
    Relationships: [];
  };
  events: {
    Row: EventRow;
    ComputedFields: never;
    Insert: {
      id?: string;
      couple_id: string;
      actor_id: string;
      event_type: string;
      schema_version: number;
      occurred_at: string;
      local_date: string;
      visibility: string;
      payload?: Json;
      client_event_id: string;
      created_at?: string;
    };
    Update: {
      id?: string;
      couple_id?: string;
      actor_id?: string;
      event_type?: string;
      schema_version?: number;
      occurred_at?: string;
      local_date?: string;
      visibility?: string;
      payload?: Json;
      client_event_id?: string;
      created_at?: string;
    };
    Relationships: [];
  };
  model_consent: {
    Row: ModelConsentRow;
    ComputedFields: never;
    Insert: {
      user_id: string;
      model_key: string;
      enabled?: boolean;
      updated_at?: string;
    };
    Update: {
      user_id?: string;
      model_key?: string;
      enabled?: boolean;
      updated_at?: string;
    };
    Relationships: [];
  };
};

export type Stage21Functions = {
  record_event: {
    Args: {
      p_type: string;
      p_version: number;
      p_payload: Json;
      p_client_event_id: string;
      p_occurred_at?: string;
    };
    Returns: string;
  };
  set_model_consent: {
    Args: {
      p_key: string;
      p_enabled: boolean;
    };
    Returns: undefined;
  };
  has_model_consent: {
    Args: {
      p_user: string;
      p_key: string;
    };
    Returns: boolean;
  };
  data_quality_report: {
    Args: {
      p_days?: number;
    };
    Returns: Json;
  };
};
