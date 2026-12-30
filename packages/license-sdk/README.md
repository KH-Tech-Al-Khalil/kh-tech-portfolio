# KH-TECH License SDK (web)

Dependency-free browser SDK for KH-TECH License Manager. It validates a
license against the License Manager API, caches the signed token so the app
keeps working offline for a grace period, shows a full-screen lock overlay
when the license is not active, and warns before expiry. English UI,
Lucide-style inline SVG icons, no build step, no dependencies.

Files:

- `kh-license.js` - the SDK (ES module, also sets `window.KHLicense`)
- `demo.html` - runnable demo with a mocked API and a real-API mode
- `package.json` - package metadata (`@kh-tech/license-sdk`, private)

## Quick start

Copy `kh-license.js` into your app (or serve it from a stable URL) and
initialize it once, as early as possible on page load:

```html
<script type="module">
  import { initLicense } from './kh-license.js';

  const status = await initLicense({
    apiUrl: 'https://kh-tech-dashboard.pages.dev/api/license',
    licenseKey: 'KHT-XXXX-XXXX-XXXX-XXXX', // the customer's key
    product: 'my-app',               // product id (storage namespace; see below)
    publicKey: 'MCowBQYDK2VwAyEA...', // from GET /api/license/public-key (required)
    contact: 'support@your-domain.com',
    onStatus: (s) => {
      // React to changes: enable/disable features, show plan info, etc.
      console.log('license', s.active, s.reason, s.plan, s.expiresAt);
    },
  });

  if (!status.active) {
    // The lock overlay is already on screen. Your app data is untouched.
  }
</script>
```

Prefer the global? Load the SDK as a module once, then use
`window.KHLicense` from any later script:

```html
<script type="module" src="./kh-license.js"></script>
<script type="module">
  const status = await window.KHLicense.initLicense({ /* same config */ });
  window.KHLicense.getStatus();
  await window.KHLicense.revalidate();
</script>
```

Note: the file uses ES module `export` syntax, so it must be loaded with
`type="module"` either way; a classic script tag cannot parse it.

The resolved status object (also passed to `onStatus` on every change, and
dispatched as a `kh-license-status` window event) looks like:

```js
{
  active: true,
  reason: 'ok',            // or revoked / expired / domain-mismatch /
                           // activation-limit / invalid-key / missing-key /
                           // invalid-token / grace-expired / offline /
                           // config-error / clock-rollback / device-mismatch
  plan: 'trial',           // plan from the server/token, or null
  expiresAt: '2027-01-07T00:00:00.000Z', // ISO string or null (perpetual)
  graceUntil: '2027-01-01T00:00:00.000Z',
  offline: false,          // true when running on cached grace
  product: 'my-app',
  deviceId: '...',         // stable per-browser id sent to the API
  revalidate: async () => { /* force a server check now */ },
  destroy: () => { /* stop timers, remove overlay/banner */ },
}
```

## Configuration

| Option       | Type     | Default                                              | Description |
|--------------|----------|------------------------------------------------------|-------------|
| `apiUrl`     | string   | `https://kh-tech-dashboard.pages.dev/api/license`    | License API base URL. Must be HTTPS (plain HTTP is accepted only for `localhost` development); otherwise the SDK locks with `config-error`. A full `.../validate` or `.../activate` URL is also accepted and normalized. |
| `licenseKey` | string   | none                                                 | The customer's license key. If omitted, the lock overlay asks for one. A key entered in the overlay overrides this value and is remembered in `localStorage`. |
| `product`    | string   | `kh-tech-app`                                        | Product identifier. Namespaces this SDK's storage keys (several licensed apps can share one origin) and is sent to the API for logging. **Licenses are not bound to a product server-side**: any valid key validates in any product embedding the same public key, so use per-client keys and domain binding to keep products apart. |
| `publicKey`  | string   | **required**                                         | Base64-encoded SPKI (DER) Ed25519 public key used to verify token signatures. Missing, placeholder, or malformed values fail closed with `config-error` — the app never unlocks. See "Embedding the public key" below. |
| `graceDays`  | number   | ignored                                              | Deprecated. Offline grace comes only from the signed token's `grace_until` claim (server-issued, 7 days, never past expiry). |
| `contact`    | string   | none                                                 | Support contact shown on the lock screen: an email address (rendered as a `mailto:` link) or an `https://` URL. |
| `onStatus`   | function | none                                                 | Called with the status object on startup and on every change. |

## Behavior

- **Device id.** A random id is generated once and kept in `localStorage`
  (`kh-license:deviceId`), then sent with every request so the server can
  enforce activation limits per device.
- **First run vs. later runs.** With no cached token the SDK calls
  `POST {apiUrl}/activate`; with a cached token it calls
  `POST {apiUrl}/validate`. Both send JSON
  `{ licenseKey, deviceId, domain, product }`, where `domain` is
  `window.location.hostname`. Entering a new key in the lock overlay always
  calls `/activate`.
- **Stored keys.** The license key entered in the overlay is remembered
  in `localStorage` (`kh-license:<product>:licenseKey`, plaintext — it is
  a bearer credential for this product, so treat same-origin script
  access accordingly), alongside the cached token, the clock guard
  (`...:maxSeenAt`) and the banner dismissal day.
- **Token caching.** On success the signed token
  (`base64url(payloadJson).base64url(ed25519Signature)`, payload
  `{ license_id, plan, expires_at, domain, device_id, iat, grace_until }`
  in epoch seconds) is cached in `localStorage` under
  `kh-license:<product>:token`. The SDK also stores the largest timestamp
  it has ever seen (`...:maxSeenAt`) for the clock-rollback guard below.
- **Signature check (fail closed).** The Ed25519 signature is verified with
  WebCrypto before a token is trusted or cached — on a fresh server
  response AND for the cached token at startup/offline, since
  `localStorage` is attacker-controlled. A token that fails verification
  locks the app with reason `invalid-token`; editing the cached payload
  (for example to extend grace) therefore never unlocks. The signature is
  checked over the raw payload JSON bytes, falling back to the base64url
  payload segment, so either server signing convention verifies. If
  `publicKey` is missing, an obvious placeholder (for example
  `REPLACE_WITH_...`), malformed, or the browser's WebCrypto has no
  Ed25519 support, the SDK locks with reason `config-error` and a clear
  message — verification is never skipped. Status fields (plan, expiry,
  grace) always come from the verified payload, never from the unsigned
  JSON fields around the token. Tokens missing `license_id`, `iat`, or
  `grace_until` claims are rejected, and the token's `domain` / `device_id`
  claims must match this page's hostname and this browser's device id
  when present.
- **Offline grace (signed, 7 days).** If the request fails (network
  error, timeout after 10 seconds, or a 5xx response), the app stays usable
  only while the current time is before the signed token's `grace_until`.
  Nothing in local storage can extend grace. Grace never extends the
  license itself: past `expires_at` the app locks as `expired` even offline.
  A 14-day trial therefore works fully offline for up to 7 days after its
  last successful check, but not past day 14.
- **Clock-rollback guard.** If the device clock is set back more than
  24 hours behind the largest timestamp the SDK has ever seen, offline
  evaluation locks with reason `clock-rollback` instead of stretching
  grace. A fresh online validation re-anchors the guard from the signed
  token's `iat`, so correcting the clock and reconnecting recovers.
- **Definitive answers lock immediately.** A response with
  `{ ok: false, error: 'revoked' | 'expired' | 'domain-mismatch' |
  'activation-limit' | 'invalid-key' }` locks the app at once, even inside
  the grace period, and the cached token is discarded so a later offline
  visit cannot resurrect it. Other 4xx answers (invalid domain/origin,
  rate limiting, oversized body) are treated as transient/configuration
  problems and fall back to the verified offline grace instead of
  discarding the token or misreporting an invalid key.
- **Lock overlay.** Full-screen solid dark overlay with KH-TECH branding, a
  reason-specific English explanation, product/domain/plan details, a
  license key field to swap keys, a retry button, and the support contact.
  Page scrolling is paused while locked. The SDK only ever removes its own
  `kh-license:*` storage entries; it never deletes application data.
- **Expiry warning.** When an active license (including a trial) expires
  within 7 days, a dismissible banner shows the remaining days. Dismissal is
  remembered per calendar day, so it returns the next day.
- **Revalidation.** The license is checked on every page load, then at
  least every 24 hours while the page stays open, when the tab becomes
  visible after 24+ hours, and at the moment the license expires or the
  offline grace ends (so an open page locks on time). Revocation
  therefore reaches an online product at its next load, or within
  24 hours for a page left open. Call `status.revalidate()` (or
  `KHLicense.revalidate()`) to force a check, for example after a
  renewal payment. Note the promise returned by `initLicense` resolves
  after that first server check settles (up to the 10-second fetch
  timeout when offline), even though a verified cached token unlocks
  the UI immediately via `onStatus`.
- **Verified startup.** On load the cached token is signature-verified
  first; only a verified, still-in-grace token unlocks while the server
  check runs in the background. A tampered, expired, or past-grace cached
  token locks immediately and unlocks again if the server now accepts the
  key (for example after renewal).

## Embedding the public key

The License Manager signs tokens with an Ed25519 private key that never
leaves the server (the keypair auto-provisions server-side on first
use). Embed only the matching public key, as base64-encoded SPKI (DER) -
the same form WebCrypto's `importKey('spki', ...)` expects. Fetch it
once from the License Manager and paste it into the SDK config:

```sh
curl https://kh-tech-dashboard.pages.dev/api/license/public-key
# { "ok": true, "public_key": "MCowBQYDK2VwAyEA..." }
```

It is also displayed in the dashboard's Licenses section. Fetch it at
build/integration time and embed the value in the client — do not fetch
it at runtime, or a substituted response could swap the trust anchor.

The public key is not a secret; it is safe to ship in client code. Rotating
the signing key means shipping an SDK config update with the new public key,
so plan rotations together with app releases.

## Demo

Serve this folder over HTTP (ES modules do not load from `file://` in most
browsers), for example:

```sh
npx serve packages/license-sdk
# then open http://localhost:3000/demo.html
```

The demo defaults to a mocked API returning an active trial with 5 days
left (lock-free, expiry banner visible). The mock generates a throwaway
Ed25519 keypair in the page and signs its tokens for real, because the SDK
fails closed on a placeholder public key. Links on the page switch to
mocked revoked / expired / offline states - on a lock screen, enter
`DEMO-ACTIVE` to unlock - or to the real API, which ships with a
placeholder public key and therefore locks with a configuration error
until the real KH-TECH public key (and a real license key) are pasted in.

## Honest limits

This SDK is a deterrent, not a vault:

- Anyone with browser dev tools can delete the overlay, edit the script, or
  fake API responses. Client-side checks keep honest customers honest and
  stop casual copying; they do not stop a determined attacker.
- The signature check proves a token was issued by KH-TECH and prevents
  forging or extending tokens in `localStorage`, but it cannot stop someone
  from removing the check itself.
- Protect anything valuable (paid data, premium features, downloads)
  server-side: require the license key or token on your API and verify it
  there, where the user cannot reach the code.
- `localStorage` can be cleared by the user; that forces a fresh
  activation under a new device id, which counts against the server's
  activation limit. There is no per-device deactivation: raising the
  limit or issuing a new key is the remedy when a customer exhausts
  activations by clearing site data or switching browsers.

## Exported helpers

For tests and advanced integrations the module also exports pure helpers:
`parseToken`, `evaluateToken`, `evaluateVerifiedToken` (the only
unlocking evaluation: signature first, then claims),
`verifyTokenSignature`, `normalizeApiUrl`, `isSecureApiUrl`,
`isPlaceholderPublicKey`, `toEpochMs`, and `REASON_TEXT`.
