import {
  decryptLetter,
  decryptVaultItem,
  encryptLetterDualCopy,
  encryptVaultItem,
  type EncryptedLetterPayload,
  type EncryptedVaultPayload,
  type LetterPlaintext,
  type VaultItemPlaintext,
} from './e2ee';
import {
  InMemoryKeySession,
  importUnlockedKeyMaterial,
  unwrapBundleWithPassphrase,
  unwrapBundleWithRecovery,
  type EncryptedUserKeyRecord,
} from './keyStore';
import { parseRecoveryPhrase } from './recoveryPhrase';

export const MANUAL_PLAINTEXT_NULL_NOTE =
  'Encrypted ciphertext is stored and verified by decrypting every migrated item back in memory. Existing plaintext columns are left intact until you confirm decryption on both devices and run the separate manual SQL nulling script.';

export interface RecoveryDrillStep {
  id:
    | 'keys_loaded'
    | 'encrypt_test_item'
    | 'clear_session'
    | 'recover_passphrase'
    | 'recover_phrase'
    | 'record_timestamp';
  label: string;
  passed: boolean;
}

export interface RecoveryDrillResult {
  passed: boolean;
  passedAtIso: string;
  steps: RecoveryDrillStep[];
}

/**
 * Verifies the user's real stored key bundle can encrypt a test item, survive clearing
 * session state, recover via passphrase, and recover via 12-word recovery phrase.
 * Only once all steps pass should recovery_drill_passed_at be persisted.
 */
export async function runRecoveryDrill(params: {
  userId: string;
  record: EncryptedUserKeyRecord;
  passphrase: string;
  recoveryPhrase: string;
  nowIso?: string;
}): Promise<RecoveryDrillResult> {
  const steps: RecoveryDrillStep[] = [];
  const drillSession = new InMemoryKeySession();
  const recoveryEntropy = await parseRecoveryPhrase(params.recoveryPhrase);

  // 1. Unwrap with passphrase and load into a fresh in-memory session
  const initialBundle = await unwrapBundleWithPassphrase(
    params.record.wrapped_priv_passphrase,
    params.passphrase,
    params.userId
  );
  const initialUnlocked = await importUnlockedKeyMaterial(initialBundle);
  drillSession.unlock(initialUnlocked);
  steps.push({ id: 'keys_loaded', label: 'Unlock key bundle', passed: drillSession.isUnlocked() });

  // 2. Encrypt a synthetic test item using the vault key
  const testMeta = { itemId: 'recovery-drill-test-item', ownerId: params.userId };
  const testPlaintext: VaultItemPlaintext = {
    title: 'Recovery check',
    link: null,
    budget: null,
    occasion: 'drill',
    notes: 'Synthetic test payload for key recovery verification.',
  };
  const encrypted = await encryptVaultItem(initialUnlocked.vaultKey, testPlaintext, testMeta);
  steps.push({ id: 'encrypt_test_item', label: 'Encrypt test item', passed: true });

  // 3. Clear session state completely
  drillSession.lock();
  if (drillSession.isUnlocked()) {
    throw new Error('Session failed to clear during recovery drill.');
  }
  steps.push({ id: 'clear_session', label: 'Clear local key session', passed: true });

  // 4. Recover with passphrase and confirm round-trip decryption
  const passBundle = await unwrapBundleWithPassphrase(
    params.record.wrapped_priv_passphrase,
    params.passphrase,
    params.userId
  );
  const passUnlocked = await importUnlockedKeyMaterial(passBundle);
  const passDecrypted = await decryptVaultItem(passUnlocked.vaultKey, encrypted, testMeta);
  if (JSON.stringify(passDecrypted) !== JSON.stringify(testPlaintext)) {
    throw new Error('Passphrase recovery decrypted mismatched test content.');
  }
  steps.push({ id: 'recover_passphrase', label: 'Recover with passphrase', passed: true });

  // 5. Clear session and recover with 12-word recovery phrase
  drillSession.lock();
  const recBundle = await unwrapBundleWithRecovery(
    params.record.wrapped_priv_recovery,
    recoveryEntropy,
    params.userId
  );
  const recUnlocked = await importUnlockedKeyMaterial(recBundle);
  const recDecrypted = await decryptVaultItem(recUnlocked.vaultKey, encrypted, testMeta);
  if (JSON.stringify(recDecrypted) !== JSON.stringify(testPlaintext)) {
    throw new Error('Recovery phrase decrypted mismatched test content.');
  }
  steps.push({ id: 'recover_phrase', label: 'Recover with 12-word phrase', passed: true });

  const passedAtIso = params.nowIso ?? new Date().toISOString();
  steps.push({ id: 'record_timestamp', label: 'Mark recovery drill passed', passed: true });

  return {
    passed: true,
    passedAtIso,
    steps,
  };
}

export interface PartnerKeyCheckResult {
  changed: boolean;
  previousSafetyNumber: string | null;
  currentSafetyNumber: string;
}

export function detectPartnerKeyChange(
  previousSafetyNumber: string | null,
  currentSafetyNumber: string
): PartnerKeyCheckResult {
  if (!previousSafetyNumber) {
    return {
      changed: false,
      previousSafetyNumber: null,
      currentSafetyNumber,
    };
  }
  return {
    changed: previousSafetyNumber !== currentSafetyNumber,
    previousSafetyNumber,
    currentSafetyNumber,
  };
}

function partnerSafetyStorageKey(coupleId: string, partnerId: string): string {
  return `aeorbound_safety_num_${coupleId}_${partnerId}`;
}

export function readStoredPartnerSafetyNumber(coupleId: string, partnerId: string): string | null {
  try {
    return globalThis.localStorage?.getItem(partnerSafetyStorageKey(coupleId, partnerId)) ?? null;
  } catch {
    return null;
  }
}

export function saveStoredPartnerSafetyNumber(
  coupleId: string,
  partnerId: string,
  safetyNumber: string
): void {
  try {
    globalThis.localStorage?.setItem(partnerSafetyStorageKey(coupleId, partnerId), safetyNumber);
  } catch {
    // Ignore storage write failures in restricted browsing modes.
  }
}

export interface PlainVaultItemForMigration {
  id: string;
  owner_id: string;
  title: string | null;
  link: string | null;
  budget: string | null;
  occasion: string | null;
  notes: string | null;
  encrypted?: boolean | null;
}

export interface VaultItemMigrationUpdate {
  id: string;
  payload: EncryptedVaultPayload;
}

/**
 * Encrypts unencrypted Private Drawer items and verifies round-trip decryption
 * before returning ciphertext updates. Plaintext columns are intentionally NOT nulled.
 */
export async function encryptExistingVaultItems(
  items: ReadonlyArray<PlainVaultItemForMigration>,
  vaultKey: CryptoKey,
  ownerId: string
): Promise<VaultItemMigrationUpdate[]> {
  const updates: VaultItemMigrationUpdate[] = [];
  for (const item of items) {
    if (item.owner_id !== ownerId || item.encrypted) continue;
    const plaintext: VaultItemPlaintext = {
      title: item.title ?? '',
      link: item.link,
      budget: item.budget,
      occasion: item.occasion,
      notes: item.notes,
    };
    const meta = { itemId: item.id, ownerId };
    const payload = await encryptVaultItem(vaultKey, plaintext, meta);
    const verified = await decryptVaultItem(vaultKey, payload, meta);
    if (JSON.stringify(verified) !== JSON.stringify(plaintext)) {
      throw new Error(`Round-trip verification failed for Private Drawer item ${item.id}.`);
    }
    updates.push({ id: item.id, payload });
  }
  return updates;
}

export interface PlainLetterForMigration {
  id: string;
  sender_id: string;
  title: string | null;
  body: string | null;
  unlock_date: string;
  encrypted?: boolean | null;
}

export interface LetterMigrationUpdate {
  id: string;
  payload: EncryptedLetterPayload;
}

/**
 * Encrypts unencrypted letters sent by the current user using dual-copy hybrid ECDH
 * and verifies round-trip decryption with the sender private key before returning updates.
 * Plaintext columns are intentionally NOT nulled.
 */
export async function encryptExistingSentLetters(
  letters: ReadonlyArray<PlainLetterForMigration>,
  params: {
    senderId: string;
    recipientId: string;
    senderPublicJwk: JsonWebKey;
    senderPrivateKey: CryptoKey;
    recipientPublicJwk: JsonWebKey;
  }
): Promise<LetterMigrationUpdate[]> {
  const updates: LetterMigrationUpdate[] = [];
  for (const letter of letters) {
    if (letter.sender_id !== params.senderId || letter.encrypted) continue;
    const plaintext: LetterPlaintext = {
      title: letter.title ?? '',
      body: letter.body ?? '',
    };
    const meta = {
      letterId: letter.id,
      senderId: params.senderId,
      recipientId: params.recipientId,
      unlockDate: letter.unlock_date,
    };
    const payload = await encryptLetterDualCopy(plaintext, {
      ...meta,
      senderPublicJwk: params.senderPublicJwk,
      recipientPublicJwk: params.recipientPublicJwk,
    });
    const verified = await decryptLetter(payload, params.senderPrivateKey, 'sender', meta);
    if (JSON.stringify(verified) !== JSON.stringify(plaintext)) {
      throw new Error(`Round-trip verification failed for letter ${letter.id}.`);
    }
    updates.push({ id: letter.id, payload });
  }
  return updates;
}
