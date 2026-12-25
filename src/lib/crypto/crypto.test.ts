import { describe, expect, it, vi } from 'vitest';
import {
  InMemoryKeySession,
  base64ToBytes,
  bytesToBase64,
  computeSafetyNumber,
  createEncryptedUserKeyRecord,
  decryptLetter,
  decryptVaultItem,
  encryptLetterDualCopy,
  encryptVaultItem,
  importUnlockedKeyMaterial,
  randomBytes,
  unwrapBundleWithPassphrase,
  unwrapBundleWithRecovery,
  wrapBundleWithPassphrase,
} from './index';

function flipOneByte(b64: string): string {
  const bytes = base64ToBytes(b64);
  bytes[Math.floor(bytes.length / 2)] ^= 0x01;
  return bytesToBase64(bytes);
}

describe('Web Crypto E2EE core (Task 2.6.3)', () => {
  it('wraps and unwraps unified key bundle with passphrase and recovery secret, and supports re-wrap', async () => {
    const recovery = randomBytes(16);
    const { record, unlocked } = await createEncryptedUserKeyRecord(
      'user-1',
      'correct horse battery staple',
      recovery
    );

    const fromPass = await unwrapBundleWithPassphrase(
      record.wrapped_priv_passphrase,
      'correct horse battery staple',
      'user-1'
    );
    const fromRec = await unwrapBundleWithRecovery(
      record.wrapped_priv_recovery,
      recovery,
      'user-1'
    );
    expect(fromPass).toEqual(unlocked.bundle);
    expect(fromRec).toEqual(unlocked.bundle);

    await expect(
      unwrapBundleWithPassphrase(record.wrapped_priv_passphrase, 'wrong passphrase', 'user-1')
    ).rejects.toThrow();

    await expect(
      unwrapBundleWithRecovery(record.wrapped_priv_recovery, randomBytes(16), 'user-1')
    ).rejects.toThrow();

    // Passphrase change re-wraps without changing keys.
    const rewrapped = await wrapBundleWithPassphrase(fromPass, 'new strong passphrase 2026', 'user-1');
    const afterRewrap = await unwrapBundleWithPassphrase(rewrapped, 'new strong passphrase 2026', 'user-1');
    expect(afterRewrap).toEqual(fromPass);

    // Weak PBKDF2 iterations rejected.
    await expect(wrapBundleWithPassphrase(fromPass, 'valid passphrase', 'user-1', 10_000)).rejects.toThrow();
  }, 20_000);

  it('encrypts/decrypts Private Drawer items with domain-separated AAD and detects single-byte tampering', async () => {
    const { unlocked } = await createEncryptedUserKeyRecord('u-owner', 'strong-pass-phrase', randomBytes(16));
    const enc = await encryptVaultItem(
      unlocked.vaultKey,
      { title: 'Wool scarf', link: null, budget: '2500', occasion: 'Winter', notes: 'Slate grey' },
      { itemId: 'item-1', ownerId: 'u-owner' }
    );

    const dec = await decryptVaultItem(unlocked.vaultKey, enc, { itemId: 'item-1', ownerId: 'u-owner' });
    expect(dec.title).toBe('Wool scarf');
    expect(dec.notes).toBe('Slate grey');

    // Tampered ciphertext fails.
    await expect(
      decryptVaultItem(
        unlocked.vaultKey,
        { ...enc, ciphertext: flipOneByte(enc.ciphertext) },
        { itemId: 'item-1', ownerId: 'u-owner' }
      )
    ).rejects.toThrow();

    // Swapped itemId or ownerId AAD fails.
    await expect(
      decryptVaultItem(unlocked.vaultKey, enc, { itemId: 'item-2', ownerId: 'u-owner' })
    ).rejects.toThrow();
    await expect(
      decryptVaultItem(unlocked.vaultKey, enc, { itemId: 'item-1', ownerId: 'other-user' })
    ).rejects.toThrow();

    // Unsupported version rejected.
    await expect(
      decryptVaultItem(unlocked.vaultKey, { ...enc, enc_version: 99 }, { itemId: 'item-1', ownerId: 'u-owner' })
    ).rejects.toThrow(/version/i);
  }, 20_000);

  it('encrypts Letters with dual-copy hybrid ECDH so both sender and recipient decrypt and AAD binds unlockDate', async () => {
    const sender = await createEncryptedUserKeyRecord('sender-1', 'sender-pass-1234', randomBytes(16));
    const recipient = await createEncryptedUserKeyRecord('recip-1', 'recip-pass-1234', randomBytes(16));
    const meta = {
      letterId: 'letter-1',
      senderId: 'sender-1',
      recipientId: 'recip-1',
      unlockDate: '2027-01-15',
    };

    const encrypted = await encryptLetterDualCopy(
      { title: 'Next winter', body: 'Meet by the bridge at dusk.' },
      {
        ...meta,
        senderPublicJwk: sender.record.public_key,
        recipientPublicJwk: recipient.record.public_key,
      }
    );

    const asRecipient = await decryptLetter(encrypted, recipient.unlocked.identityPrivateKey, 'recipient', meta);
    const asSender = await decryptLetter(encrypted, sender.unlocked.identityPrivateKey, 'sender', meta);
    expect(asRecipient).toEqual({ title: 'Next winter', body: 'Meet by the bridge at dusk.' });
    expect(asSender).toEqual(asRecipient);

    // Changing unlockDate breaks AAD verification.
    await expect(
      decryptLetter(encrypted, recipient.unlocked.identityPrivateKey, 'recipient', {
        ...meta,
        unlockDate: '2027-01-14',
      })
    ).rejects.toThrow();

    // Sender cannot open recipient envelope and vice versa.
    await expect(
      decryptLetter(encrypted, sender.unlocked.identityPrivateKey, 'recipient', meta)
    ).rejects.toThrow();

    // Safety number changes if public key changes.
    const fp1 = await computeSafetyNumber(recipient.record.public_key);
    const fp2 = await computeSafetyNumber(sender.record.public_key);
    expect(fp1).not.toBe(fp2);
    expect(fp1).toMatch(/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/);
  }, 20_000);

  it('produces unique nonces across repeated encryptions and auto-locks in-memory session on timeout', async () => {
    vi.useFakeTimers();
    const { unlocked } = await createEncryptedUserKeyRecord('u-n', 'unique-nonce-pass', randomBytes(16));
    const reimported = await importUnlockedKeyMaterial(unlocked.bundle);

    const nonces = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const e = await encryptVaultItem(reimported.vaultKey, { title: `Item ${i}`, link: null, budget: null, occasion: null, notes: null }, { itemId: `i-${i}`, ownerId: 'u-n' });
      nonces.add(e.nonce);
    }
    expect(nonces.size).toBe(40);

    const session = new InMemoryKeySession(5_000);
    session.unlock(unlocked);
    expect(session.isUnlocked()).toBe(true);
    session.scheduleBackgroundLock();
    vi.advanceTimersByTime(5_001);
    expect(session.isUnlocked()).toBe(false);
    expect(session.getKeys()).toBeNull();
    vi.useRealTimers();
  }, 20_000);
});
