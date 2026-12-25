import { describe, expect, it } from 'vitest';
import { createEncryptedUserKeyRecord, computeSafetyNumber, decryptLetter, decryptVaultItem } from './index';
import { RECOVERY_WORDLIST } from './wordlist';
import {
  evaluatePassphraseStrength,
  generateRecoveryPhrase,
  parseRecoveryPhrase,
  pickConfirmationIndices,
} from './recoveryPhrase';
import {
  detectPartnerKeyChange,
  encryptExistingSentLetters,
  encryptExistingVaultItems,
  runRecoveryDrill,
} from './migration';

const TEST_ITERATIONS = 600_000;

describe('Stage 2.6.4 key onboarding, recovery drill, and migration', () => {
  it('ships a 2048-word unique lowercase ASCII wordlist for 12-word phrases', () => {
    expect(RECOVERY_WORDLIST).toHaveLength(2048);
    expect(new Set(RECOVERY_WORDLIST).size).toBe(2048);
    for (const word of RECOVERY_WORDLIST) {
      expect(word).toMatch(/^[a-z]+$/);
    }
  });

  it('round-trips 128-bit entropy through 12 words and rejects typos or bad checksums', async () => {
    const generated = await generateRecoveryPhrase();
    expect(generated.words).toHaveLength(12);
    expect(generated.entropy).toHaveLength(16);

    const parsed = await parseRecoveryPhrase(`  ${generated.phrase.toUpperCase()}  `);
    expect(Array.from(parsed)).toEqual(Array.from(generated.entropy));

    const indices = pickConfirmationIndices();
    expect(indices).toHaveLength(3);
    expect(new Set(indices).size).toBe(3);
    expect(indices[0]).toBeLessThan(indices[1]);
    expect(indices[1]).toBeLessThan(indices[2]);

    const badWords = [...generated.words];
    badWords[0] = 'zzzzunknownword';
    await expect(parseRecoveryPhrase(badWords.join(' '))).rejects.toThrow(/not in the recovery word list/i);

    const badChecksum = [...generated.words];
    const lastIdx = RECOVERY_WORDLIST.indexOf(badChecksum[11]);
    badChecksum[11] = RECOVERY_WORDLIST[lastIdx ^ 1];
    await expect(parseRecoveryPhrase(badChecksum.join(' '))).rejects.toThrow(/checksum/i);
  });

  it('enforces passphrase minimum length of 12 characters', () => {
    expect(evaluatePassphraseStrength('short').valid).toBe(false);
    expect(evaluatePassphraseStrength('elevenchars').valid).toBe(false);
    expect(evaluatePassphraseStrength('twelve-chars').valid).toBe(true);
    expect(evaluatePassphraseStrength('cedar river lantern morning').score).toBe('strong');
  });

  it('runs the full recovery drill and rejects wrong passphrase or recovery phrase', async () => {
    const rec = await generateRecoveryPhrase();
    const { record } = await createEncryptedUserKeyRecord(
      'user-drill',
      'cedar river lantern morning',
      rec.entropy,
      TEST_ITERATIONS
    );

    const result = await runRecoveryDrill({
      userId: 'user-drill',
      record,
      passphrase: 'cedar river lantern morning',
      recoveryPhrase: rec.phrase,
      nowIso: '2026-12-25T16:00:00.000Z',
    });

    expect(result.passed).toBe(true);
    expect(result.passedAtIso).toBe('2026-12-25T16:00:00.000Z');
    expect(result.steps.map((s) => s.id)).toEqual([
      'keys_loaded',
      'encrypt_test_item',
      'clear_session',
      'recover_passphrase',
      'recover_phrase',
      'record_timestamp',
    ]);
    expect(result.steps.every((s) => s.passed)).toBe(true);

    await expect(
      runRecoveryDrill({
        userId: 'user-drill',
        record,
        passphrase: 'wrong passphrase here',
        recoveryPhrase: rec.phrase,
      })
    ).rejects.toThrow();

    const wrongRec = await generateRecoveryPhrase();
    await expect(
      runRecoveryDrill({
        userId: 'user-drill',
        record,
        passphrase: 'cedar river lantern morning',
        recoveryPhrase: wrongRec.phrase,
      })
    ).rejects.toThrow();
  });

  it('detects partner public key changes via safety number fingerprint', async () => {
    const recA = await generateRecoveryPhrase();
    const recB = await generateRecoveryPhrase();
    const a = await createEncryptedUserKeyRecord('u-a', 'alpha beta gamma delta', recA.entropy, TEST_ITERATIONS);
    const b = await createEncryptedUserKeyRecord('u-b', 'epsilon zeta eta theta', recB.entropy, TEST_ITERATIONS);

    const fpA = await computeSafetyNumber(a.record.public_key);
    const fpB = await computeSafetyNumber(b.record.public_key);

    expect(detectPartnerKeyChange(null, fpA).changed).toBe(false);
    expect(detectPartnerKeyChange(fpA, fpA).changed).toBe(false);
    expect(detectPartnerKeyChange(fpA, fpB).changed).toBe(true);
  });

  it('migrates only unencrypted own items and verifies round-trip decryption', async () => {
    const recA = await generateRecoveryPhrase();
    const recB = await generateRecoveryPhrase();
    const sender = await createEncryptedUserKeyRecord('u-sender', 'sender pass phrase one', recA.entropy, TEST_ITERATIONS);
    const recipient = await createEncryptedUserKeyRecord('u-recip', 'recip pass phrase two', recB.entropy, TEST_ITERATIONS);

    const vaultUpdates = await encryptExistingVaultItems(
      [
        {
          id: 'v-plain',
          owner_id: 'u-sender',
          title: 'Wool scarf',
          link: null,
          budget: '2000',
          occasion: 'Winter',
          notes: 'Deep green',
          encrypted: false,
        },
        {
          id: 'v-already',
          owner_id: 'u-sender',
          title: null,
          link: null,
          budget: null,
          occasion: null,
          notes: null,
          encrypted: true,
        },
        {
          id: 'v-other',
          owner_id: 'u-recip',
          title: 'Other user',
          link: null,
          budget: null,
          occasion: null,
          notes: null,
          encrypted: false,
        },
      ],
      sender.unlocked.vaultKey,
      'u-sender'
    );
    expect(vaultUpdates).toHaveLength(1);
    expect(vaultUpdates[0].id).toBe('v-plain');
    const decryptedVault = await decryptVaultItem(sender.unlocked.vaultKey, vaultUpdates[0].payload, {
      itemId: 'v-plain',
      ownerId: 'u-sender',
    });
    expect(decryptedVault.title).toBe('Wool scarf');
    expect(decryptedVault.notes).toBe('Deep green');

    const letterUpdates = await encryptExistingSentLetters(
      [
        {
          id: 'l-plain',
          sender_id: 'u-sender',
          title: 'For next spring',
          body: 'Meet me by the lake.',
          unlock_date: '2027-03-01',
          encrypted: false,
        },
        {
          id: 'l-already',
          sender_id: 'u-sender',
          title: null,
          body: null,
          unlock_date: '2027-04-01',
          encrypted: true,
        },
      ],
      {
        senderId: 'u-sender',
        recipientId: 'u-recip',
        senderPublicJwk: sender.record.public_key,
        senderPrivateKey: sender.unlocked.identityPrivateKey,
        recipientPublicJwk: recipient.record.public_key,
      }
    );
    expect(letterUpdates).toHaveLength(1);
    const decryptedByRecipient = await decryptLetter(
      letterUpdates[0].payload,
      recipient.unlocked.identityPrivateKey,
      'recipient',
      {
        letterId: 'l-plain',
        senderId: 'u-sender',
        recipientId: 'u-recip',
        unlockDate: '2027-03-01',
      }
    );
    expect(decryptedByRecipient.title).toBe('For next spring');
    expect(decryptedByRecipient.body).toBe('Meet me by the lake.');
  });
});
