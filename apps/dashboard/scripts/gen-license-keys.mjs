// Generate the Ed25519 keypair for KH-TECH License Manager signed tokens.
//
//   node apps/dashboard/scripts/gen-license-keys.mjs
//
// Output:
//   LICENSE_SIGNING_KEY  (private, PKCS8 base64) -> set as a Cloudflare
//                        Pages SECRET on kh-tech-dashboard. Never commit.
//   LICENSE_PUBLIC_KEY   (public, SPKI base64)   -> Pages env var AND
//                        embedded in the SDK config of client products.
//
// Rotating keys invalidates outstanding signed tokens; clients simply
// re-validate online and receive fresh tokens (offline grace covers
// the gap for up to 7 days).

const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
const spki = await crypto.subtle.exportKey('spki', pair.publicKey)
const b64 = (buf) => Buffer.from(buf).toString('base64')

console.log('LICENSE_SIGNING_KEY (secret — Pages > Settings > Variables and secrets, type: Secret):')
console.log(b64(pkcs8))
console.log('')
console.log('LICENSE_PUBLIC_KEY (Pages env var + SDK publicKey config):')
console.log(b64(spki))
