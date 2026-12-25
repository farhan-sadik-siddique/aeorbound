import { base64ToBytes, bytesToBase64, randomBytes, utf8Decode, utf8Encode } from './encoding';

export const KEY_BUNDLE_VERSION = 1;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 600_000;
export const DEFAULT_LOCK_TIMEOUT_MS = 10 * 60 * 1_000;

export interface WrappedKeyBlob {
  version: number;
  kdf: 'PBKDF2-HMAC-SHA256' | 'HKDF-SHA256';
  iterations?: number;
  salt: string; // base64, 16 bytes
  nonce: string; // base64, 12 bytes
  ciphertext: string; // base64 AES-256-GCM ciphertext + tag
}

export interface PlaintextKeyBundle {
  version: number;
  identityPrivateJwk: JsonWebKey;
  identityPublicJwk: JsonWebKey;
  vaultKeyBase64: string; // raw 32-byte AES-256-GCM key
}

export interface UnlockedKeyMaterial {
  version: number;
  identityPrivateKey: CryptoKey;
  identityPublicKey: CryptoKey;
  identityPublicJwk: JsonWebKey;
  vaultKey: CryptoKey;
  bundle: PlaintextKeyBundle;
}

export interface EncryptedUserKeyRecord {
  version: number;
  public_key: JsonWebKey;
  wrapped_priv_passphrase: WrappedKeyBlob;
  wrapped_priv_recovery: WrappedKeyBlob;
  kdf_params: {
    kdf: 'PBKDF2-HMAC-SHA256';
    iterations: number;
    salt: string;
    recovery_kdf: 'HKDF-SHA256';
  };
}

function buildKeyBundleAad(purpose: 'passphrase' | 'recovery', userId: string, version: number): Uint8Array<ArrayBuffer> {
  return utf8Encode(`aeorbound:keybundle:v${version}:${purpose}:${userId}`);
}

async function derivePassphraseWrapKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    utf8Encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveRecoveryWrapKey(
  recoveryEntropy: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    recoveryEntropy,
    'HKDF',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      salt,
      hash: 'SHA-256',
      info: utf8Encode('aeorbound-recovery-wrap-v1'),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function generateKeyBundle(): Promise<PlaintextKeyBundle> {
  const ecdhPair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const vaultKey = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const identityPrivateJwk = await globalThis.crypto.subtle.exportKey('jwk', ecdhPair.privateKey);
  const identityPublicJwk = await globalThis.crypto.subtle.exportKey('jwk', ecdhPair.publicKey);
  const vaultKeyRaw = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', vaultKey));

  return {
    version: KEY_BUNDLE_VERSION,
    identityPrivateJwk,
    identityPublicJwk,
    vaultKeyBase64: bytesToBase64(vaultKeyRaw),
  };
}

export async function importUnlockedKeyMaterial(
  bundle: PlaintextKeyBundle
): Promise<UnlockedKeyMaterial> {
  if (bundle.version !== KEY_BUNDLE_VERSION) {
    throw new Error(`Unsupported key bundle version: ${bundle.version}`);
  }
  const identityPrivateKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    bundle.identityPrivateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const identityPublicKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    bundle.identityPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
  const vaultKey = await globalThis.crypto.subtle.importKey(
    'raw',
    base64ToBytes(bundle.vaultKeyBase64),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  return {
    version: bundle.version,
    identityPrivateKey,
    identityPublicKey,
    identityPublicJwk: bundle.identityPublicJwk,
    vaultKey,
    bundle,
  };
}

export async function wrapBundleWithPassphrase(
  bundle: PlaintextKeyBundle,
  passphrase: string,
  userId: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<WrappedKeyBlob> {
  if (iterations < MIN_PBKDF2_ITERATIONS) {
    throw new Error(`PBKDF2 iterations must be at least ${MIN_PBKDF2_ITERATIONS}.`);
  }
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const wrapKey = await derivePassphraseWrapKey(passphrase, salt, iterations);
  const aad = buildKeyBundleAad('passphrase', userId, bundle.version);
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      wrapKey,
      utf8Encode(JSON.stringify(bundle))
    )
  );
  return {
    version: bundle.version,
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ct),
  };
}

export async function unwrapBundleWithPassphrase(
  blob: WrappedKeyBlob,
  passphrase: string,
  userId: string
): Promise<PlaintextKeyBundle> {
  if (blob.version !== KEY_BUNDLE_VERSION) {
    throw new Error(`Unsupported wrapped key version: ${blob.version}`);
  }
  const iterations = blob.iterations ?? 0;
  if (iterations < MIN_PBKDF2_ITERATIONS) {
    throw new Error(`Refusing weak PBKDF2 iteration count: ${iterations}`);
  }
  const wrapKey = await derivePassphraseWrapKey(passphrase, base64ToBytes(blob.salt), iterations);
  const aad = buildKeyBundleAad('passphrase', userId, blob.version);
  const pt = new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(blob.nonce), additionalData: aad },
      wrapKey,
      base64ToBytes(blob.ciphertext)
    )
  );
  return JSON.parse(utf8Decode(pt)) as PlaintextKeyBundle;
}

export async function wrapBundleWithRecovery(
  bundle: PlaintextKeyBundle,
  recoveryEntropy: Uint8Array<ArrayBuffer>,
  userId: string
): Promise<WrappedKeyBlob> {
  if (recoveryEntropy.byteLength !== 16) {
    throw new Error('Recovery entropy must be exactly 16 bytes (128 bits).');
  }
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const wrapKey = await deriveRecoveryWrapKey(recoveryEntropy, salt);
  const aad = buildKeyBundleAad('recovery', userId, bundle.version);
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      wrapKey,
      utf8Encode(JSON.stringify(bundle))
    )
  );
  return {
    version: bundle.version,
    kdf: 'HKDF-SHA256',
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ct),
  };
}

export async function unwrapBundleWithRecovery(
  blob: WrappedKeyBlob,
  recoveryEntropy: Uint8Array<ArrayBuffer>,
  userId: string
): Promise<PlaintextKeyBundle> {
  if (blob.version !== KEY_BUNDLE_VERSION) {
    throw new Error(`Unsupported wrapped key version: ${blob.version}`);
  }
  const wrapKey = await deriveRecoveryWrapKey(recoveryEntropy, base64ToBytes(blob.salt));
  const aad = buildKeyBundleAad('recovery', userId, blob.version);
  const pt = new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(blob.nonce), additionalData: aad },
      wrapKey,
      base64ToBytes(blob.ciphertext)
    )
  );
  return JSON.parse(utf8Decode(pt)) as PlaintextKeyBundle;
}

export async function createEncryptedUserKeyRecord(
  userId: string,
  passphrase: string,
  recoveryEntropy: Uint8Array<ArrayBuffer>,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<{ record: EncryptedUserKeyRecord; unlocked: UnlockedKeyMaterial }> {
  const bundle = await generateKeyBundle();
  const [wrappedPass, wrappedRec] = await Promise.all([
    wrapBundleWithPassphrase(bundle, passphrase, userId, iterations),
    wrapBundleWithRecovery(bundle, recoveryEntropy, userId),
  ]);
  const unlocked = await importUnlockedKeyMaterial(bundle);
  return {
    record: {
      version: bundle.version,
      public_key: bundle.identityPublicJwk,
      wrapped_priv_passphrase: wrappedPass,
      wrapped_priv_recovery: wrappedRec,
      kdf_params: {
        kdf: 'PBKDF2-HMAC-SHA256',
        iterations,
        salt: wrappedPass.salt,
        recovery_kdf: 'HKDF-SHA256',
      },
    },
    unlocked,
  };
}

/**
 * Holds unlocked E2EE keys strictly in memory with a background lock timeout.
 * Cleared on manual lock, timeout expiry, sign-out, or SIGNED_OUT event.
 */
export class InMemoryKeySession {
  private material: UnlockedKeyMaterial | null = null;
  private lockTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly lockTimeoutMs: number;

  constructor(lockTimeoutMs = DEFAULT_LOCK_TIMEOUT_MS) {
    this.lockTimeoutMs = lockTimeoutMs;
  }

  isUnlocked(): boolean {
    return this.material !== null;
  }

  getKeys(): UnlockedKeyMaterial | null {
    return this.material;
  }

  unlock(material: UnlockedKeyMaterial): void {
    this.clearTimer();
    this.material = material;
  }

  scheduleBackgroundLock(): void {
    if (!this.material) return;
    this.clearTimer();
    this.lockTimer = setTimeout(() => {
      this.lock();
    }, this.lockTimeoutMs);
  }

  cancelBackgroundLock(): void {
    this.clearTimer();
  }

  lock(): void {
    this.clearTimer();
    this.material = null;
  }

  private clearTimer(): void {
    if (this.lockTimer !== null) {
      clearTimeout(this.lockTimer);
      this.lockTimer = null;
    }
  }
}

export const activeKeySession = new InMemoryKeySession();
