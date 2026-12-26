/**
 * Generates a fresh P-256 VAPID key pair for Web Push and prints it to stdout ONLY.
 * Never writes key files to disk and never commits secrets to the repository.
 *
 * Usage:
 *   node scripts/generate-vapid.mjs
 */
import crypto from 'node:crypto';

function toBase64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function main() {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );

  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const jwkPrivate = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  if (!jwkPrivate.d) {
    throw new Error('Failed to export private VAPID scalar.');
  }

  const publicKey = toBase64Url(rawPublic);
  const privateKey = jwkPrivate.d;

  console.log('VAPID_PUBLIC_KEY=' + publicKey);
  console.log('VAPID_PRIVATE_KEY=' + privateKey);
  console.log('');
  console.log('Next steps (keep VAPID_PRIVATE_KEY secret, never commit it):');
  console.log('1. Set VITE_VAPID_PUBLIC_KEY to the public key above in Vercel and local .env.local.');
  console.log('2. Store secrets in Supabase Edge Functions:');
  console.log('   npx supabase secrets set VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private> VAPID_SUBJECT=mailto:<you@example.com>');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
