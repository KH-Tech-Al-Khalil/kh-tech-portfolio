// OPTIONAL override keypair for KH-TECH License Manager signed tokens.
// Normally unnecessary: the server auto-provisions a keypair into D1
// `settings` on first use, and GET /api/license/public-key serves the
// public half. Use this only to pin/rotate keys via env vars.
//
//   node apps/dashboard/scripts/gen-license-keys.mjs
//
// Output:
//   LICENSE_SIGNING_KEY  (private, PKCS8 base64) -> env secret override.
//                        Never commit.
//   LICENSE_PUBLIC_KEY   (public, SPKI base64)   -> env var override AND
//                        embedded in the SDK config of client products.
//
// Rotating keys invalidates outstanding signed tokens; clients simply
// re-validate online and receive fresh tokens (offline grace covers
// the gap for up to 7 days).

const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
const spki = await crypto.subtle.exportKey('spki', pair.publicKey)
const b64 = (buf) => Buffer.from(buf).toString('base64')

console.log('LICENSE_SIGNING_KEY (env secret override — never commit):')
console.log(b64(pkcs8))
console.log('')
console.log('LICENSE_PUBLIC_KEY (env var override + SDK publicKey config):')
console.log(b64(spki))
