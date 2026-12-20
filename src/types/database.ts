export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      accord_items: {
        Row: {
          added_by: string
          created_at: string
          id: string
          label: string
          normalized_label: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          added_by: string
          created_at?: string
          id?: string
          label: string
          normalized_label: string
          session_id: string
        }
        Update: {
          added_by?: string
          created_at?: string
          id?: string
          label?: string
          normalized_label?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accord_items_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accord_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "accord_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      accord_sessions: {
        Row: {
          chosen_item_id: string | null
          closed_at: string | null
          couple_id: string
          created_at: string
          created_by: string
          id: string
          kind: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          chosen_item_id?: string | null
          closed_at?: string | null
          couple_id: string
          created_at?: string
          created_by: string
          id?: string
          kind: string
          status?: string
          title: string
        }
        Update: {
          chosen_item_id?: string | null
          closed_at?: string | null
          couple_id?: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "accord_sessions_chosen_item_fk"
            columns: ["chosen_item_id"]
            isOneToOne: false
            referencedRelation: "accord_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accord_sessions_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accord_sessions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      accord_votes: {
        Row: {
          item_id: string
          vote: string
          voted_at: string
          voter_id: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          vote: string
          voted_at?: string
          voter_id: string
        }
        Update: {
          item_id?: string
          vote?: string
          voted_at?: string
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accord_votes_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "accord_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accord_votes_voter_id_fkey"
            columns: ["voter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attunement_answers: {
        Row: {
          answer_option: number
          answered_at: string
          couple_id: string
          id: string
          question_id: string
          subject_id: string
        }
        ComputedFields: never
        Insert: {
          answer_option: number
          answered_at?: string
          couple_id: string
          id?: string
          question_id: string
          subject_id: string
        }
        Update: {
          answer_option?: number
          answered_at?: string
          couple_id?: string
          id?: string
          question_id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attunement_answers_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attunement_answers_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attunement_guesses: {
        Row: {
          correct: boolean
          couple_id: string
          guess_option: number
          guessed_at: string
          guesser_id: string
          id: string
          question_id: string
          round: number
          subject_id: string
        }
        ComputedFields: never
        Insert: {
          correct: boolean
          couple_id: string
          guess_option: number
          guessed_at?: string
          guesser_id: string
          id?: string
          question_id: string
          round: number
          subject_id: string
        }
        Update: {
          correct?: boolean
          couple_id?: string
          guess_option?: number
          guessed_at?: string
          guesser_id?: string
          id?: string
          question_id?: string
          round?: number
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attunement_guesses_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attunement_guesses_guesser_id_fkey"
            columns: ["guesser_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attunement_guesses_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string
          couple_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          couple_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string
          couple_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
        ]
      }
      bucket_items: {
        Row: {
          couple_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          done_at: string | null
          id: string
          notes: string | null
          position: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          couple_id: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          done_at?: string | null
          id?: string
          notes?: string | null
          position?: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          couple_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          done_at?: string | null
          id?: string
          notes?: string | null
          position?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bucket_items_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bucket_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      checkins: {
        Row: {
          checkin_date: string
          created_at: string
          energy: number
          id: string
          mood: number
          owner_id: string
          social_battery: number
          tags: string[]
        }
        ComputedFields: never
        Insert: {
          checkin_date?: string
          created_at?: string
          energy: number
          id?: string
          mood: number
          owner_id: string
          social_battery: number
          tags?: string[]
        }
        Update: {
          checkin_date?: string
          created_at?: string
          energy?: number
          id?: string
          mood?: number
          owner_id?: string
          social_battery?: number
          tags?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "checkins_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      couple_members: {
        Row: {
          couple_id: string
          joined_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          couple_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          couple_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "couple_members_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "couple_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      couple_settings: {
        Row: {
          anniversary_date: string | null
          couple_id: string
          couple_title: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          anniversary_date?: string | null
          couple_id: string
          couple_title?: string
          created_at?: string
        }
        Update: {
          anniversary_date?: string | null
          couple_id?: string
          couple_title?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "couple_settings_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: true
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
        ]
      }
      couples: {
        Row: {
          created_at: string
          id: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          timezone?: string
        }
        Update: {
          created_at?: string
          id?: string
          timezone?: string
        }
        Relationships: []
      }
      coupons: {
        Row: {
          couple_id: string
          created_at: string
          created_by: string
          description: string | null
          id: string
          redeemed_at: string | null
          redeemed_by: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          couple_id: string
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          title: string
        }
        Update: {
          couple_id?: string
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupons_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupons_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupons_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_events: {
        Row: {
          created_at: string
          end_date: string | null
          flow: string | null
          id: string
          notes: string | null
          owner_id: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          flow?: string | null
          id?: string
          notes?: string | null
          owner_id: string
          start_date: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          flow?: string | null
          id?: string
          notes?: string | null
          owner_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "cycle_events_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_answers: {
        Row: {
          answer: string
          author_id: string
          couple_id: string
          created_at: string
          id: string
          prompt_date: string
          prompt_text: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          author_id: string
          couple_id: string
          created_at?: string
          id?: string
          prompt_date?: string
          prompt_text: string
        }
        Update: {
          answer?: string
          author_id?: string
          couple_id?: string
          created_at?: string
          id?: string
          prompt_date?: string
          prompt_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_answers_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_answers_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
        ]
      }
      dream_contributions: {
        Row: {
          amount_minor: number
          contributed_by: string
          contributed_on: string
          couple_id: string
          created_at: string
          deleted_at: string | null
          fund_id: string
          id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          contributed_by: string
          contributed_on: string
          couple_id: string
          created_at?: string
          deleted_at?: string | null
          fund_id: string
          id?: string
          note?: string | null
        }
        Update: {
          amount_minor?: number
          contributed_by?: string
          contributed_on?: string
          couple_id?: string
          created_at?: string
          deleted_at?: string | null
          fund_id?: string
          id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dream_contributions_contributed_by_fkey"
            columns: ["contributed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dream_contributions_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dream_contributions_fund_id_fkey"
            columns: ["fund_id"]
            isOneToOne: false
            referencedRelation: "dream_funds"
            referencedColumns: ["id"]
          },
        ]
      }
      dream_funds: {
        Row: {
          couple_id: string
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          due_on: string | null
          id: string
          status: string
          target_minor: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          couple_id: string
          created_at?: string
          created_by: string
          currency?: string
          deleted_at?: string | null
          due_on?: string | null
          id?: string
          status?: string
          target_minor: number
          title: string
          updated_at?: string
        }
        Update: {
          couple_id?: string
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          due_on?: string | null
          id?: string
          status?: string
          target_minor?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dream_funds_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dream_funds_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_types: {
        Row: {
          allowed_payload_keys: string[]
          created_at: string
          event_type: string
          schema_version: number
          visibility: string
        }
        ComputedFields: never
        Insert: {
          allowed_payload_keys?: string[]
          created_at?: string
          event_type: string
          schema_version: number
          visibility: string
        }
        Update: {
          allowed_payload_keys?: string[]
          created_at?: string
          event_type?: string
          schema_version?: number
          visibility?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          actor_id: string
          client_event_id: string
          couple_id: string
          created_at: string
          event_type: string
          id: string
          local_date: string
          occurred_at: string
          payload: NonNullable<Json>
          schema_version: number
          visibility: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          client_event_id: string
          couple_id: string
          created_at?: string
          event_type: string
          id?: string
          local_date: string
          occurred_at: string
          payload?: NonNullable<Json>
          schema_version: number
          visibility: string
        }
        Update: {
          actor_id?: string
          client_event_id?: string
          couple_id?: string
          created_at?: string
          event_type?: string
          id?: string
          local_date?: string
          occurred_at?: string
          payload?: NonNullable<Json>
          schema_version?: number
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_type_fk"
            columns: ["event_type", "schema_version"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["event_type", "schema_version"]
          },
        ]
      }
      invites: {
        Row: {
          code: string
          couple_id: string
          created_at: string
          created_by: string
          expires_at: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          couple_id: string
          created_at?: string
          created_by: string
          expires_at: string
          used_at?: string | null
        }
        Update: {
          code?: string
          couple_id?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invites_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      love_jar_notes: {
        Row: {
          author_id: string
          couple_id: string
          created_at: string
          id: string
          note: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          couple_id: string
          created_at?: string
          id?: string
          note: string
        }
        Update: {
          author_id?: string
          couple_id?: string
          created_at?: string
          id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "love_jar_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "love_jar_notes_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          category: string
          couple_id: string
          created_at: string
          created_by: string | null
          id: string
          milestone_date: string
          recurring: boolean
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          couple_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          milestone_date: string
          recurring?: boolean
          title: string
        }
        Update: {
          category?: string
          couple_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          milestone_date?: string
          recurring?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestones_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      model_consent: {
        Row: {
          enabled: boolean
          model_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          model_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          model_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "model_consent_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_manuals: {
        Row: {
          id: string
          is_shared: boolean
          items: string[]
          owner_id: string
          section_key: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_shared?: boolean
          items?: string[]
          owner_id: string
          section_key: string
          title: string
          updated_at?: string
        }
        Update: {
          id?: string
          is_shared?: boolean
          items?: string[]
          owner_id?: string
          section_key?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_manuals_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          birthday: string | null
          created_at: string
          cycle_module_enabled: boolean
          display_name: string
          id: string
          irregular_cycle_mode: boolean
          know_me: NonNullable<Json>
          phase_playbooks: NonNullable<Json>
          timezone: string
        }
        ComputedFields: never
        Insert: {
          birthday?: string | null
          created_at?: string
          cycle_module_enabled?: boolean
          display_name?: string
          id: string
          irregular_cycle_mode?: boolean
          know_me?: NonNullable<Json>
          phase_playbooks?: NonNullable<Json>
          timezone?: string
        }
        Update: {
          birthday?: string | null
          created_at?: string
          cycle_module_enabled?: boolean
          display_name?: string
          id?: string
          irregular_cycle_mode?: boolean
          know_me?: NonNullable<Json>
          phase_playbooks?: NonNullable<Json>
          timezone?: string
        }
        Relationships: []
      }
      right_now_events: {
        Row: {
          couple_id: string
          created_at: string
          id: string
          note: string | null
          owner_id: string
          signal_key: string
        }
        ComputedFields: never
        Insert: {
          couple_id: string
          created_at?: string
          id?: string
          note?: string | null
          owner_id: string
          signal_key: string
        }
        Update: {
          couple_id?: string
          created_at?: string
          id?: string
          note?: string | null
          owner_id?: string
          signal_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "right_now_events_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "right_now_events_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sealed_letters: {
        Row: {
          body: string
          couple_id: string
          created_at: string
          id: string
          sender_id: string
          title: string
          unlock_date: string
        }
        ComputedFields: never
        Insert: {
          body: string
          couple_id: string
          created_at?: string
          id?: string
          sender_id: string
          title: string
          unlock_date: string
        }
        Update: {
          body?: string
          couple_id?: string
          created_at?: string
          id?: string
          sender_id?: string
          title?: string
          unlock_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "sealed_letters_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sealed_letters_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sharing_permissions: {
        Row: {
          category: string
          id: string
          level: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          id?: string
          level?: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          id?: string
          level?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sharing_permissions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sparks: {
        Row: {
          couple_id: string
          created_at: string
          id: string
          message: string | null
          sender_id: string
          spark_key: string
          title: string
        }
        ComputedFields: never
        Insert: {
          couple_id: string
          created_at?: string
          id?: string
          message?: string | null
          sender_id: string
          spark_key: string
          title: string
        }
        Update: {
          couple_id?: string
          created_at?: string
          id?: string
          message?: string | null
          sender_id?: string
          spark_key?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "sparks_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sparks_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      symptom_logs: {
        Row: {
          created_at: string
          id: string
          log_date: string
          notes: string | null
          owner_id: string
          symptoms: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          log_date?: string
          notes?: string | null
          owner_id: string
          symptoms?: string[]
        }
        Update: {
          created_at?: string
          id?: string
          log_date?: string
          notes?: string | null
          owner_id?: string
          symptoms?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "symptom_logs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_items: {
        Row: {
          budget: string | null
          created_at: string
          id: string
          link: string | null
          notes: string | null
          occasion: string | null
          owner_id: string
          purchased: boolean
          title: string
        }
        ComputedFields: never
        Insert: {
          budget?: string | null
          created_at?: string
          id?: string
          link?: string | null
          notes?: string | null
          occasion?: string | null
          owner_id: string
          purchased?: boolean
          title: string
        }
        Update: {
          budget?: string | null
          created_at?: string
          id?: string
          link?: string | null
          notes?: string | null
          occasion?: string | null
          owner_id?: string
          purchased?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "vault_items_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wheel_options: {
        Row: {
          category: string
          couple_id: string
          created_at: string
          id: string
          label: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          couple_id: string
          created_at?: string
          id?: string
          label: string
        }
        Update: {
          category?: string
          couple_id?: string
          created_at?: string
          id?: string
          label?: string
        }
        Relationships: [
          {
            foreignKeyName: "wheel_options_couple_id_fkey"
            columns: ["couple_id"]
            isOneToOne: false
            referencedRelation: "couples"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accord_results: {
        Args: { p_session: string }
        Returns: {
          item_id: string
          label: string
          matched: boolean
          my_vote: string
          partner_voted: boolean
        }[]
      }
      attunement_partner_ready_questions: {
        Args: Record<PropertyKey, never>
        Returns: {
          question_id: string
        }[]
      }
      close_accord_session: {
        Args: { p_chosen_item?: string; p_session: string }
        Returns: {
          chosen_item_id: string | null
          closed_at: string | null
          couple_id: string
          created_at: string
          created_by: string
          id: string
          kind: string
          status: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "accord_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      couple_today: { Args: { p_couple: string }; Returns: string }
      create_couple_invite: { Args: Record<PropertyKey, never>; Returns: Json }
      data_quality_report: { Args: { p_days?: number }; Returns: Json }
      get_partner_cycle_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_sealed_letter_envelopes: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          is_unlocked: boolean
          sender_id: string
          title: string
          unlock_date: string
        }[]
      }
      has_answered_daily_prompt: {
        Args: { p_couple: string; p_date: string }
        Returns: boolean
      }
      has_model_consent: {
        Args: { p_key: string; p_user: string }
        Returns: boolean
      }
      is_same_couple: { Args: { target_user: string }; Returns: boolean }
      join_couple_with_code: { Args: { invite_code: string }; Returns: string }
      leave_couple_space: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      my_couple_id: { Args: Record<PropertyKey, never>; Returns: string }
      partner_answered_today: { Args: { p_date?: string }; Returns: boolean }
      partner_can_read: {
        Args: {
          min_level?: string
          target_category: string
          target_owner: string
        }
        Returns: boolean
      }
      record_event: {
        Args: {
          p_client_event_id: string
          p_occurred_at?: string
          p_payload: Json
          p_type: string
          p_version: number
        }
        Returns: string
      }
      set_couple_timezone: { Args: { p_timezone: string }; Returns: string }
      set_model_consent: {
        Args: { p_enabled: boolean; p_key: string }
        Returns: undefined
      }
      submit_attunement_guess: {
        Args: { p_guess: number; p_question: string; p_subject: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
