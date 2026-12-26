import { supabase } from '../supabase';
import type { Database, Json } from '../../types/database';
type UserKeysRow = Database['public']['Tables']['user_keys']['Row'];
import type { EncryptedUserKeyRecord, WrappedKeyBlob } from './keyStore';
import type { LetterMigrationUpdate, VaultItemMigrationUpdate } from './migration';

export interface StoredUserKeyState {
  record: EncryptedUserKeyRecord;
  recovery_drill_passed_at: string | null;
  updated_at: string;
}

export interface PartnerPublicKeyInfo {
  user_id: string;
  public_key: JsonWebKey;
  version: number;
  updated_at: string;
}

function rowToStoredState(row: UserKeysRow): StoredUserKeyState {
  return {
    record: {
      version: row.version,
      public_key: row.public_key as JsonWebKey,
      wrapped_priv_passphrase: row.wrapped_priv_passphrase as unknown as WrappedKeyBlob,
      wrapped_priv_recovery: row.wrapped_priv_recovery as unknown as WrappedKeyBlob,
      kdf_params: row.kdf_params as unknown as EncryptedUserKeyRecord['kdf_params'],
    },
    recovery_drill_passed_at: row.recovery_drill_passed_at,
    updated_at: row.updated_at,
  };
}

export async function fetchOwnUserKeyState(userId: string): Promise<StoredUserKeyState | null> {
  const { data, error } = await supabase
    .from('user_keys')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) return null;
  return rowToStoredState(data);
}

export async function saveOwnUserKeyRecord(
  userId: string,
  coupleId: string,
  record: EncryptedUserKeyRecord
): Promise<StoredUserKeyState> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('user_keys')
    .upsert({
      user_id: userId,
      couple_id: coupleId,
      public_key: record.public_key as unknown as NonNullable<Json>,
      wrapped_priv_passphrase: record.wrapped_priv_passphrase as unknown as NonNullable<Json>,
      wrapped_priv_recovery: record.wrapped_priv_recovery as unknown as NonNullable<Json>,
      kdf_params: record.kdf_params as unknown as NonNullable<Json>,
      version: record.version,
      updated_at: nowIso,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not save encryption key bundle.');
  }
  return rowToStoredState(data);
}

export async function updatePassphraseWrap(
  userId: string,
  wrappedPassphrase: WrappedKeyBlob,
  kdfParams: EncryptedUserKeyRecord['kdf_params']
): Promise<StoredUserKeyState> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('user_keys')
    .update({
      wrapped_priv_passphrase: wrappedPassphrase as unknown as NonNullable<Json>,
      kdf_params: kdfParams as unknown as NonNullable<Json>,
      updated_at: nowIso,
    })
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update passphrase wrap.');
  }
  return rowToStoredState(data);
}

export async function recordRecoveryDrillPassed(
  userId: string,
  passedAtIso: string
): Promise<StoredUserKeyState> {
  const { data, error } = await supabase
    .from('user_keys')
    .update({
      recovery_drill_passed_at: passedAtIso,
      updated_at: passedAtIso,
    })
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not record recovery drill result.');
  }
  return rowToStoredState(data);
}

export async function fetchPartnerPublicKey(): Promise<PartnerPublicKeyInfo | null> {
  const { data, error } = await supabase.rpc('get_partner_public_key');
  if (error) {
    throw new Error(error.message);
  }
  const row = data?.[0];
  if (!row) return null;
  return {
    user_id: row.user_id,
    public_key: row.public_key as JsonWebKey,
    version: row.version,
    updated_at: row.updated_at,
  };
}

/**
 * Writes verified ciphertext columns for Private Drawer items while leaving existing
 * plaintext columns intact for the separate manual SQL nulling script.
 */
export async function applyVaultItemMigrationUpdates(
  updates: ReadonlyArray<VaultItemMigrationUpdate>,
  ownerId: string
): Promise<number> {
  let count = 0;
  for (const update of updates) {
    const { error } = await supabase
      .from('vault_items')
      .update({
        ciphertext: update.payload.ciphertext,
        nonce: update.payload.nonce,
        enc_version: update.payload.enc_version,
        encrypted: true,
      })
      .eq('id', update.id)
      .eq('owner_id', ownerId);
    if (error) {
      throw new Error(`Failed updating Private Drawer item ${update.id}: ${error.message}`);
    }
    count += 1;
  }
  return count;
}

/**
 * Writes verified ciphertext and dual envelopes for sent letters while leaving existing
 * plaintext columns intact for the separate manual SQL nulling script.
 */
export async function applyLetterMigrationUpdates(
  updates: ReadonlyArray<LetterMigrationUpdate>,
  senderId: string
): Promise<number> {
  let count = 0;
  for (const update of updates) {
    const { error } = await supabase
      .from('sealed_letters')
      .update({
        ciphertext: update.payload.ciphertext,
        nonce: update.payload.nonce,
        enc_version: update.payload.enc_version,
        encrypted: true,
        recipient_envelope: update.payload.recipient_envelope as unknown as NonNullable<Json>,
        sender_envelope: update.payload.sender_envelope as unknown as NonNullable<Json>,
      })
      .eq('id', update.id)
      .eq('sender_id', senderId);
    if (error) {
      throw new Error(`Failed updating letter ${update.id}: ${error.message}`);
    }
    count += 1;
  }
  return count;
}
