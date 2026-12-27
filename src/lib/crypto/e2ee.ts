import { base64ToBytes, bytesToBase64, bytesToHex, randomBytes, utf8Decode, utf8Encode } from './encoding';

export const ENC_VERSION = 1;

export interface EncryptedVaultPayload {
  ciphertext: string; // base64
  nonce: string; // base64, 12 bytes
  enc_version: number;
}

export interface LetterKeyEnvelope {
  ephemeralPublicJwk: JsonWebKey;
  nonce: string; // base64, 12 bytes
  wrappedCek: string; // base64 AES-256-GCM wrapped 32-byte CEK
  enc_version: number;
}

export interface EncryptedLetterPayload {
  ciphertext: string; // base64
  nonce: string; // base64, 12 bytes
  enc_version: number;
  recipient_envelope: LetterKeyEnvelope;
  sender_envelope: LetterKeyEnvelope;
}

export interface VaultItemPlaintext {
  title: string;
  link: string | null;
  budget: string | null;
  occasion: string | null;
  notes: string | null;
}

export interface LetterPlaintext {
  title: string;
  body: string;
}

export function buildVaultItemAad(params: {
  itemId: string;
  ownerId: string;
  encVersion: number;
}): Uint8Array<ArrayBuffer> {
  return utf8Encode(`aeorbound:vault_items:v${params.encVersion}:${params.itemId}:${params.ownerId}`);
}

export function buildLetterAad(params: {
  letterId: string;
  senderId: string;
  recipientId: string;
  unlockDate: string;
  encVersion: number;
  role: 'content' | 'recipient' | 'sender';
}): Uint8Array<ArrayBuffer> {
  return utf8Encode(
    `aeorbound:sealed_letters:v${params.encVersion}:${params.role}:${params.letterId}:${params.senderId}:${params.recipientId}:${params.unlockDate}`
  );
}

export async function encryptVaultItem(
  vaultKey: CryptoKey,
  plaintext: VaultItemPlaintext,
  meta: { itemId: string; ownerId: string; encVersion?: number }
): Promise<EncryptedVaultPayload> {
  const encVersion = meta.encVersion ?? ENC_VERSION;
  if (encVersion !== ENC_VERSION) {
    throw new Error(`Unsupported vault encryption version: ${encVersion}`);
  }
  const nonce = randomBytes(12);
  const aad = buildVaultItemAad({ itemId: meta.itemId, ownerId: meta.ownerId, encVersion });
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      vaultKey,
      utf8Encode(JSON.stringify(plaintext))
    )
  );
  return {
    ciphertext: bytesToBase64(ct),
    nonce: bytesToBase64(nonce),
    enc_version: encVersion,
  };
}

export async function decryptVaultItem(
  vaultKey: CryptoKey,
  payload: EncryptedVaultPayload,
  meta: { itemId: string; ownerId: string }
): Promise<VaultItemPlaintext> {
  if (payload.enc_version !== ENC_VERSION) {
    throw new Error(`Unsupported vault encryption version: ${payload.enc_version}`);
  }
  const aad = buildVaultItemAad({
    itemId: meta.itemId,
    ownerId: meta.ownerId,
    encVersion: payload.enc_version,
  });
  const pt = new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(payload.nonce), additionalData: aad },
      vaultKey,
      base64ToBytes(payload.ciphertext)
    )
  );
  return JSON.parse(utf8Decode(pt)) as VaultItemPlaintext;
}

async function wrapCekForPublicKey(
  rawCek: Uint8Array<ArrayBuffer>,
  recipientPublicJwk: JsonWebKey,
  aad: Uint8Array<ArrayBuffer>,
  encVersion: number
): Promise<LetterKeyEnvelope> {
  const ephemeral = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const recipientKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    recipientPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await globalThis.crypto.subtle.deriveBits(
    { name: 'ECDH', public: recipientKey },
    ephemeral.privateKey,
    256
  );
  const hkdfKey = await globalThis.crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, [
    'deriveKey',
  ]);
  const wrapKey = await globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      salt: new Uint8Array(new ArrayBuffer(16)),
      hash: 'SHA-256',
      info: aad,
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const nonce = randomBytes(12);
  const wrapped = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      wrapKey,
      rawCek
    )
  );
  const ephemeralPublicJwk = await globalThis.crypto.subtle.exportKey('jwk', ephemeral.publicKey);
  return {
    ephemeralPublicJwk,
    nonce: bytesToBase64(nonce),
    wrappedCek: bytesToBase64(wrapped),
    enc_version: encVersion,
  };
}

async function unwrapCekWithPrivateKey(
  envelope: LetterKeyEnvelope,
  privateKey: CryptoKey,
  aad: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  if (envelope.enc_version !== ENC_VERSION) {
    throw new Error(`Unsupported letter envelope version: ${envelope.enc_version}`);
  }
  const ephemeralPublic = await globalThis.crypto.subtle.importKey(
    'jwk',
    envelope.ephemeralPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await globalThis.crypto.subtle.deriveBits(
    { name: 'ECDH', public: ephemeralPublic },
    privateKey,
    256
  );
  const hkdfKey = await globalThis.crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, [
    'deriveKey',
  ]);
  const wrapKey = await globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      salt: new Uint8Array(new ArrayBuffer(16)),
      hash: 'SHA-256',
      info: aad,
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const rawCek = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(envelope.nonce), additionalData: aad },
    wrapKey,
    base64ToBytes(envelope.wrappedCek)
  );
  return globalThis.crypto.subtle.importKey('raw', rawCek, { name: 'AES-GCM', length: 256 }, false, [
    'decrypt',
  ]);
}

export async function encryptLetterDualCopy(
  plaintext: LetterPlaintext,
  meta: {
    letterId: string;
    senderId: string;
    recipientId: string;
    unlockDate: string;
    senderPublicJwk: JsonWebKey;
    recipientPublicJwk: JsonWebKey;
    encVersion?: number;
  }
): Promise<EncryptedLetterPayload> {
  const encVersion = meta.encVersion ?? ENC_VERSION;
  if (encVersion !== ENC_VERSION) {
    throw new Error(`Unsupported letter encryption version: ${encVersion}`);
  }
  const cek = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
  ]);
  const rawCek = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', cek));

  const contentNonce = randomBytes(12);
  const contentAad = buildLetterAad({ ...meta, encVersion, role: 'content' });
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: contentNonce, additionalData: contentAad },
      cek,
      utf8Encode(JSON.stringify(plaintext))
    )
  );

  const recipientAad = buildLetterAad({ ...meta, encVersion, role: 'recipient' });
  const senderAad = buildLetterAad({ ...meta, encVersion, role: 'sender' });

  const [recipientEnvelope, senderEnvelope] = await Promise.all([
    wrapCekForPublicKey(rawCek, meta.recipientPublicJwk, recipientAad, encVersion),
    wrapCekForPublicKey(rawCek, meta.senderPublicJwk, senderAad, encVersion),
  ]);

  return {
    ciphertext: bytesToBase64(ct),
    nonce: bytesToBase64(contentNonce),
    enc_version: encVersion,
    recipient_envelope: recipientEnvelope,
    sender_envelope: senderEnvelope,
  };
}

export async function decryptLetter(
  payload: EncryptedLetterPayload,
  privateKey: CryptoKey,
  role: 'recipient' | 'sender',
  meta: {
    letterId: string;
    senderId: string;
    recipientId: string;
    unlockDate: string;
  }
): Promise<LetterPlaintext> {
  if (payload.enc_version !== ENC_VERSION) {
    throw new Error(`Unsupported letter encryption version: ${payload.enc_version}`);
  }
  const envelope = role === 'recipient' ? payload.recipient_envelope : payload.sender_envelope;
  const envAad = buildLetterAad({ ...meta, encVersion: payload.enc_version, role });
  const cek = await unwrapCekWithPrivateKey(envelope, privateKey, envAad);
  const contentAad = buildLetterAad({ ...meta, encVersion: payload.enc_version, role: 'content' });
  const pt = new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(payload.nonce), additionalData: contentAad },
      cek,
      base64ToBytes(payload.ciphertext)
    )
  );
  return JSON.parse(utf8Decode(pt)) as LetterPlaintext;
}

/**
 * Deterministic short safety-number fingerprint of an ECDH P-256 public key
 * for in-person comparison between partners.
 */
export async function computeSafetyNumber(publicKeyJwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({
    crv: publicKeyJwk.crv ?? '',
    kty: publicKeyJwk.kty ?? '',
    x: publicKeyJwk.x ?? '',
    y: publicKeyJwk.y ?? '',
  });
  const digest = new Uint8Array(
    await globalThis.crypto.subtle.digest('SHA-256', utf8Encode(canonical))
  );
  const hex = bytesToHex(digest.slice(0, 10)).toUpperCase();
  return hex.match(/.{1,4}/g)?.join(' ') ?? hex;
}

export type ChatMessageKind =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'file'
  | 'ransom'
  | 'call_event';

export interface ChatAttachmentMeta {
  attachmentId: string;
  fileKey: string; // base64 raw 32-byte AES-256-GCM key
  filename: string;
  mimeType: string;
  sizeBytes: number;
  encryptedSizeBytes: number;
  durationSec?: number | null;
}

export interface ChatMessagePlaintext {
  text: string;
  attachment?: ChatAttachmentMeta;
}

export interface EncryptedChatMessagePayload {
  ciphertext: string; // base64
  iv: string; // base64, 12 bytes
  key_version: number;
  sender_envelope: LetterKeyEnvelope;
  recipient_envelope: LetterKeyEnvelope;
}

export function buildChatMessageAad(params: {
  messageId: string;
  coupleId: string;
  senderId: string;
  recipientId: string;
  kind: ChatMessageKind;
  keyVersion: number;
  role: 'content' | 'recipient' | 'sender';
}): Uint8Array<ArrayBuffer> {
  return utf8Encode(
    `aeorbound:messages:v${params.keyVersion}:${params.role}:${params.messageId}:${params.coupleId}:${params.senderId}:${params.recipientId}:${params.kind}`
  );
}

/**
 * Encrypts a disappearing chat message with a random per-message AES-256-GCM CEK
 * wrapped via ephemeral ECDH P-256 + HKDF-SHA256 for both sender and recipient.
 * Domain-separated AAD binds messageId, coupleId, participants, kind, and keyVersion.
 */
export async function encryptChatMessage(
  plaintext: ChatMessagePlaintext,
  meta: {
    messageId: string;
    coupleId: string;
    senderId: string;
    recipientId: string;
    kind?: ChatMessageKind;
    senderPublicJwk: JsonWebKey;
    recipientPublicJwk: JsonWebKey;
    keyVersion?: number;
  }
): Promise<EncryptedChatMessagePayload> {
  const keyVersion = meta.keyVersion ?? ENC_VERSION;
  if (keyVersion !== ENC_VERSION) {
    throw new Error(`Unsupported chat encryption version: ${keyVersion}`);
  }
  const kind: ChatMessageKind = meta.kind ?? 'text';
  const cek = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
  ]);
  const rawCek = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', cek));

  const iv = randomBytes(12);
  const contentAad = buildChatMessageAad({ ...meta, kind, keyVersion, role: 'content' });
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: contentAad },
      cek,
      utf8Encode(JSON.stringify(plaintext))
    )
  );

  const recipientAad = buildChatMessageAad({ ...meta, kind, keyVersion, role: 'recipient' });
  const senderAad = buildChatMessageAad({ ...meta, kind, keyVersion, role: 'sender' });

  const [recipientEnvelope, senderEnvelope] = await Promise.all([
    wrapCekForPublicKey(rawCek, meta.recipientPublicJwk, recipientAad, keyVersion),
    wrapCekForPublicKey(rawCek, meta.senderPublicJwk, senderAad, keyVersion),
  ]);

  return {
    ciphertext: bytesToBase64(ct),
    iv: bytesToBase64(iv),
    key_version: keyVersion,
    sender_envelope: senderEnvelope,
    recipient_envelope: recipientEnvelope,
  };
}

export async function decryptChatMessage(
  payload: EncryptedChatMessagePayload,
  privateKey: CryptoKey,
  role: 'recipient' | 'sender',
  meta: {
    messageId: string;
    coupleId: string;
    senderId: string;
    recipientId: string;
    kind?: ChatMessageKind;
  }
): Promise<ChatMessagePlaintext> {
  if (payload.key_version !== ENC_VERSION) {
    throw new Error(`Unsupported chat encryption version: ${payload.key_version}`);
  }
  const kind: ChatMessageKind = meta.kind ?? 'text';
  const envelope = role === 'recipient' ? payload.recipient_envelope : payload.sender_envelope;
  const envAad = buildChatMessageAad({ ...meta, kind, keyVersion: payload.key_version, role });
  const cek = await unwrapCekWithPrivateKey(envelope, privateKey, envAad);
  const contentAad = buildChatMessageAad({
    ...meta,
    kind,
    keyVersion: payload.key_version,
    role: 'content',
  });
  const pt = new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(payload.iv), additionalData: contentAad },
      cek,
      base64ToBytes(payload.ciphertext)
    )
  );
  return JSON.parse(utf8Decode(pt)) as ChatMessagePlaintext;
}

export interface EncryptedAttachmentResult {
  ciphertextBytes: Uint8Array<ArrayBuffer>;
  iv: string; // base64, 12 bytes
  fileKey: string; // base64, 32 bytes
  keyVersion: number;
}

export function buildAttachmentAad(params: {
  attachmentId: string;
  messageId: string;
  coupleId: string;
  keyVersion?: number;
}): Uint8Array<ArrayBuffer> {
  const keyVersion = params.keyVersion ?? ENC_VERSION;
  return utf8Encode(
    `aeorbound:attachments:v${keyVersion}:${params.attachmentId}:${params.messageId}:${params.coupleId}`
  );
}

/**
 * Encrypts raw file bytes directly with a fresh random 256-bit AES-GCM key and
 * fresh 12-byte IV. Outputs raw Uint8Array ciphertext (never base64-encoded).
 * Domain-separated AAD binds attachmentId, messageId, coupleId, and keyVersion.
 */
export async function encryptAttachmentBytes(
  plaintextBytes: Uint8Array<ArrayBuffer>,
  meta: {
    attachmentId: string;
    messageId: string;
    coupleId: string;
    keyVersion?: number;
  }
): Promise<EncryptedAttachmentResult> {
  const keyVersion = meta.keyVersion ?? ENC_VERSION;
  if (keyVersion !== ENC_VERSION) {
    throw new Error(`Unsupported attachment encryption version: ${keyVersion}`);
  }
  const fileKeyObj = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt']
  );
  const rawKey = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', fileKeyObj));
  const iv = randomBytes(12);
  const aad = buildAttachmentAad({ ...meta, keyVersion });
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    fileKeyObj,
    plaintextBytes
  );
  return {
    ciphertextBytes: new Uint8Array(ciphertext),
    iv: bytesToBase64(iv),
    fileKey: bytesToBase64(rawKey),
    keyVersion,
  };
}

/**
 * Decrypts raw AES-256-GCM encrypted attachment bytes using the per-file key
 * unwrapped from the parent message's E2EE payload and verifies AAD binding.
 */
export async function decryptAttachmentBytes(
  ciphertextBytes: Uint8Array<ArrayBuffer>,
  params: {
    fileKey: string;
    iv: string;
    attachmentId: string;
    messageId: string;
    coupleId: string;
    keyVersion?: number;
  }
): Promise<Uint8Array<ArrayBuffer>> {
  const keyVersion = params.keyVersion ?? ENC_VERSION;
  if (keyVersion !== ENC_VERSION) {
    throw new Error(`Unsupported attachment encryption version: ${keyVersion}`);
  }
  const rawKey = base64ToBytes(params.fileKey);
  const fileKeyObj = await globalThis.crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const aad = buildAttachmentAad({
    attachmentId: params.attachmentId,
    messageId: params.messageId,
    coupleId: params.coupleId,
    keyVersion,
  });
  const pt = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(params.iv), additionalData: aad },
    fileKeyObj,
    ciphertextBytes
  );
  return new Uint8Array(pt);
}


