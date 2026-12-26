import { randomBytes } from './encoding';
import { RECOVERY_WORDLIST } from './wordlist';

export const RECOVERY_WORD_COUNT = 12;
export const MIN_PASSPHRASE_LENGTH = 12;

const WORD_INDEX = new Map<string, number>(
  RECOVERY_WORDLIST.map((word, index) => [word, index])
);

export interface GeneratedRecoveryPhrase {
  phrase: string;
  words: string[];
  entropy: Uint8Array<ArrayBuffer>;
}

export interface PassphraseEvaluation {
  valid: boolean;
  minLengthMet: boolean;
  score: 'too_short' | 'fair' | 'strong';
  hint: string;
}

async function computeChecksumNibble(entropy: Uint8Array<ArrayBuffer>): Promise<number> {
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', entropy));
  return (digest[0] >> 4) & 0x0f;
}

/**
 * Generates 128 bits of random entropy and encodes it as 12 words with a 4-bit SHA-256 checksum.
 */
export async function generateRecoveryPhrase(): Promise<GeneratedRecoveryPhrase> {
  if (RECOVERY_WORDLIST.length !== 2048) {
    throw new Error('Recovery wordlist must contain exactly 2048 words.');
  }
  const entropy = randomBytes(16);
  const checksum = await computeChecksumNibble(entropy);

  // Pack 128 entropy bits + 4 checksum bits = 132 bits = 12 * 11-bit indices.
  let bitBuffer = 0;
  let bitCount = 0;
  const words: string[] = [];

  for (let i = 0; i < entropy.length; i += 1) {
    bitBuffer = (bitBuffer << 8) | entropy[i];
    bitCount += 8;
    while (bitCount >= 11) {
      bitCount -= 11;
      const index = (bitBuffer >> bitCount) & 0x7ff;
      words.push(RECOVERY_WORDLIST[index]);
    }
  }

  // Remaining 7 entropy bits + 4 checksum bits = final 11-bit word index.
  bitBuffer = (bitBuffer << 4) | checksum;
  bitCount += 4;
  const finalIndex = bitBuffer & 0x7ff;
  if (bitCount !== 11) {
    throw new Error('Unexpected bit alignment while encoding recovery phrase.');
  }
  words.push(RECOVERY_WORDLIST[finalIndex]);

  return {
    phrase: words.join(' '),
    words,
    entropy,
  };
}

/**
 * Parses and checksum-verifies a 12-word recovery phrase back into 16 bytes of entropy.
 */
export async function parseRecoveryPhrase(rawPhrase: string): Promise<Uint8Array<ArrayBuffer>> {
  const words = rawPhrase
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length !== RECOVERY_WORD_COUNT) {
    throw new Error(`Enter all ${RECOVERY_WORD_COUNT} recovery words separated by spaces.`);
  }

  const indices: number[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const idx = WORD_INDEX.get(words[i]);
    if (idx === undefined) {
      throw new Error(`Word ${i + 1} ("${words[i]}") is not in the recovery word list.`);
    }
    indices.push(idx);
  }

  let bitBuffer = 0;
  let bitCount = 0;
  const entropy = new Uint8Array(new ArrayBuffer(16));
  let bytePos = 0;

  for (const idx of indices) {
    bitBuffer = (bitBuffer << 11) | idx;
    bitCount += 11;
    while (bitCount >= 8 && bytePos < 16) {
      bitCount -= 8;
      entropy[bytePos] = (bitBuffer >> bitCount) & 0xff;
      bytePos += 1;
    }
  }

  if (bytePos !== 16 || bitCount !== 4) {
    throw new Error('Recovery phrase alignment failed.');
  }

  const providedChecksum = bitBuffer & 0x0f;
  const expectedChecksum = await computeChecksumNibble(entropy);
  if (providedChecksum !== expectedChecksum) {
    throw new Error('Recovery phrase checksum did not match. Check word order and spelling.');
  }

  return entropy;
}

/**
 * Selects 3 distinct sorted 0-based indices for the 3-word recovery confirmation prompt.
 */
export function pickConfirmationIndices(): [number, number, number] {
  const pool = Array.from({ length: RECOVERY_WORD_COUNT }, (_, i) => i);
  const bytes = randomBytes(3);
  const chosen: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    const pick = bytes[i] % pool.length;
    chosen.push(pool.splice(pick, 1)[0]);
  }
  chosen.sort((a, b) => a - b);
  return [chosen[0], chosen[1], chosen[2]];
}

export function evaluatePassphraseStrength(passphrase: string): PassphraseEvaluation {
  const length = passphrase.length;
  if (length < MIN_PASSPHRASE_LENGTH) {
    return {
      valid: false,
      minLengthMet: false,
      score: 'too_short',
      hint: `Use at least ${MIN_PASSPHRASE_LENGTH} characters. Four unrelated words work well.`,
    };
  }

  let classes = 0;
  if (/[a-z]/.test(passphrase)) classes += 1;
  if (/[A-Z]/.test(passphrase)) classes += 1;
  if (/\d/.test(passphrase)) classes += 1;
  if (/[^a-zA-Z0-9\s]/.test(passphrase)) classes += 1;
  const hasSpaces = /\s+/.test(passphrase.trim());

  if (length >= 18 || (length >= 14 && (classes >= 3 || hasSpaces))) {
    return {
      valid: true,
      minLengthMet: true,
      score: 'strong',
      hint: 'Strong length. Keep this passphrase separate from your login password.',
    };
  }

  return {
    valid: true,
    minLengthMet: true,
    score: 'fair',
    hint: 'Acceptable length. Adding a few more words or characters makes it stronger.',
  };
}
