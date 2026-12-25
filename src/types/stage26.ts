import type { Database, Json } from './database';

type BaseTables = Database['public']['Tables'];
type BaseFunctions = Database['public']['Functions'];

export type EncryptionColumns = {
  ciphertext: string | null;
  nonce: string | null;
  enc_version: number | null;
  encrypted: boolean;
};

export type LetterEnvelopeColumns = EncryptionColumns & {
  recipient_envelope: Json | null;
  sender_envelope: Json | null;
};

type VaultItemsBase = BaseTables['vault_items'];
type SealedLettersBase = BaseTables['sealed_letters'];

export type UserKeysRow = {
  user_id: string;
  couple_id: string;
  public_key: Json;
  wrapped_priv_passphrase: Json;
  wrapped_priv_recovery: Json;
  kdf_params: Json;
  version: number;
  recovery_drill_passed_at: string | null;
  updated_at: string;
};

export type UserKeysInsert = {
  user_id: string;
  couple_id: string;
  public_key: Json;
  wrapped_priv_passphrase: Json;
  wrapped_priv_recovery: Json;
  kdf_params: Json;
  version?: number;
  recovery_drill_passed_at?: string | null;
  updated_at?: string;
};

export type UserKeysUpdate = {
  public_key?: Json;
  wrapped_priv_passphrase?: Json;
  wrapped_priv_recovery?: Json;
  kdf_params?: Json;
  version?: number;
  recovery_drill_passed_at?: string | null;
  updated_at?: string;
};

/**
 * Temporary type overlay for Stage 2.6 schema additions (v2_6_encryption.sql).
 * Remove after regenerating src/types/database.ts against live post-apply.
 */
export type Stage26Database = {
  __InternalSupabase: Database['__InternalSupabase'];
  public: {
    Tables: Omit<BaseTables, 'vault_items' | 'sealed_letters'> & {
      user_keys: {
        Row: UserKeysRow;
        Insert: UserKeysInsert;
        Update: UserKeysUpdate;
        Relationships: [];
      };
      vault_items: {
        Row: Omit<VaultItemsBase['Row'], 'title'> & { title: string | null } & EncryptionColumns;
        Insert: Omit<VaultItemsBase['Insert'], 'title'> & {
          title?: string | null;
        } & Partial<EncryptionColumns>;
        Update: Omit<VaultItemsBase['Update'], 'title'> & {
          title?: string | null;
        } & Partial<EncryptionColumns>;
        Relationships: VaultItemsBase['Relationships'];
      };
      sealed_letters: {
        Row: Omit<SealedLettersBase['Row'], 'title' | 'body'> & {
          title: string | null;
          body: string | null;
        } & LetterEnvelopeColumns;
        Insert: Omit<SealedLettersBase['Insert'], 'title' | 'body'> & {
          title?: string | null;
          body?: string | null;
        } & Partial<LetterEnvelopeColumns>;
        Update: Omit<SealedLettersBase['Update'], 'title' | 'body'> & {
          title?: string | null;
          body?: string | null;
        } & Partial<LetterEnvelopeColumns>;
        Relationships: SealedLettersBase['Relationships'];
      };
    };
    Views: Database['public']['Views'];
    Functions: BaseFunctions & {
      get_partner_public_key: {
        Args: Record<PropertyKey, never>;
        Returns: Array<{
          user_id: string;
          public_key: Json;
          version: number;
          updated_at: string;
        }>;
      };
    };
    Enums: Database['public']['Enums'];
    CompositeTypes: Database['public']['CompositeTypes'];
  };
};
