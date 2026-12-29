# KH-TECH License Manager

Issue, renew and revoke licenses for client products from the gated
dashboard. Client products validate against a public API and lock
themselves when a license is revoked or expired.

- **Admin UI:** dashboard → **Licenses**, and the standalone mobile
  app's Licenses section (both owner only; team members never see the
  section, and the API returns 403 for them).
- **Public API:** `POST https://kh-tech-dashboard.pages.dev/api/license/activate`
  and `.../validate` (same payload; activate is just the first call), plus
  `GET .../api/license/public-key` → `{ public_key }`.
- **SDK:** `packages/license-sdk/` — drop into each client web product.

Defaults: trial **14 days**, offline grace **7 days** (never past
expiry), validation on every product load plus a daily heartbeat while
open — revocation reaches an online product at its next load, or
within 24 hours for a page left open; a product inside its offline
grace keeps working until that grace ends.

## One-time setup (done — no secrets to manage)

The D1 database **`kh-tech-licenses`** is bound as **`DB`** in
`apps/dashboard/wrangler.jsonc` (production only — there is deliberately
no `preview_database_id`, so preview deployments never share the
production licenses or signing keypair; the license API answers 503
there). Because that
file manages the Pages config, bindings/secrets cannot be edited in the
Cloudflare dashboard UI — config changes go through the repo. Tables
are created automatically on first use;
`apps/dashboard/migrations/0001_licenses.sql` documents the schema.

The Ed25519 signing keypair **auto-provisions on first use**: the server
generates it and stores it in the D1 `settings` table (server-side
only; the private key is never returned by any API). Fetch the public
half once and embed it in each client product's SDK config:

```sh
curl https://kh-tech-dashboard.pages.dev/api/license/public-key
# { "ok": true, "public_key": "MCowBQYDK2VwAyEA..." }
```

It is also shown in the dashboard's Licenses section. Optional override:
setting env `LICENSE_SIGNING_KEY` (PKCS8 base64 secret) +
`LICENSE_PUBLIC_KEY` (SPKI base64) replaces the stored pair — see
`apps/dashboard/scripts/gen-license-keys.mjs`. Rotating keys invalidates
outstanding signed tokens; clients re-validate online for fresh ones.

If the D1 binding is ever missing, the API answers `503
license-server-not-configured` and the Licenses section shows a setup
warning — nothing else in the dashboard is affected. The same loud 503
is returned if the stored signing keypair is ever malformed: the server
never silently generates a replacement pair that would diverge from the
public key embedded in client products.

## Client workflow

1. Demo on a KH-TECH staging URL. Issue a **Trial** license (14 days),
   optionally bound to the demo/client domain.
2. Integrate the SDK into the product with the license key and the
   public key from `GET /api/license/public-key` (see
   `packages/license-sdk/README.md`).
3. Client pays → **Convert to 1-year subscription** (or Renew) in the
   Licenses section. Same key, no re-delivery.
4. Client does not pay / breaks the agreement → **Revoke**. The product
   locks at its next validation with a professional lock screen; client
   data is never deleted. **Reactivate** undoes it — unless the license
   has also expired, in which case **Renew** (365 days added to the
   current expiry, or to today if already expired; trial converts to
   subscription) is the way back.
5. Lost key: only a SHA-256 hash is stored, so revoke and issue a new
   license. The full key is shown exactly once, at issue time.

## API

`POST /api/license/validate` (CORS open, rate-limited per IP):

```json
{ "licenseKey": "KHT-XXXX-XXXX-XXXX-XXXX", "deviceId": "stable-id",
  "domain": "client.com", "product": "client-site" }
```

- `200 { ok, status: "active", plan, expiresAt, token, graceUntil }` —
  `token` is `base64url(payload).base64url(ed25519-signature)`; the SDK
  verifies it offline with the public key and may run until
  `graceUntil` (7 days, never past expiry) without a connection.
- `403 { ok: false, error }` — `invalid-key`, `revoked`, `expired`,
  `domain-mismatch`, or `activation-limit`.
- `400` — missing/overlong fields, an invalid domain, or an unparseable
  `Origin` header; `413` — body over ~4 KB.
- `503 license-server-not-configured` — D1 binding missing (setup above)
  or a malformed signing keypair.

Domain binding: bound domains are normalized (URL-parsed hostname,
punycode, no `www.`/trailing dot) and validated at issue time — an
invalid bound domain is a `400`, never silently unbound. A wildcard
binding `*.example.com` matches exactly one subdomain label
(`app.example.com`, not `example.com` or `a.b.example.com`). When the
browser sends an `Origin` header, its hostname is authoritative for the
domain check and the body's `domain` field is ignored, so a page cannot
claim another site's domain; non-browser callers without `Origin` (curl,
desktop) use the body domain. Activation caps are enforced atomically
in a single SQL statement, invalid keys write no audit rows, and the
endpoint stays rate-limited per IP.

`GET /api/license/public-key` → `200 { ok, public_key }` (SPKI DER
base64). Public by design; the private key never leaves the server.

Licenses are **not bound to a product**: the `product` field the SDK
sends is logged/namespaces storage only, so any valid key validates in
any product embedding the same public key. Keep clients apart with
per-client keys and domain binding. There is also no per-device
deactivation: a customer who exhausts activations (each browser
profile counts once; clearing site data counts again) needs a raised
limit or a new key.

Admin API (`/api/admin/licenses`, gate cookie + owner check):
`GET` list, `POST` issue (returns the full key once),
`POST /:id/revoke|reactivate|renew`, `DELETE /:id`. Mutations must be
same-origin (`Origin` / `Sec-Fetch-Site` are checked when present),
numeric fields (`durationDays`, `maxActivations`, `days`) must be finite
numbers, and revoke/delete audit rows snapshot the client, project, and
key prefix so they stay identifiable afterwards.

## Honest limits

A client-side check is a deterrent and an enforcement tool, not an
absolute lock: a skilled developer holding the source can remove it.
Pair it with milestone payments, a written license agreement, and —
strongest of all — hosting the product at KH-TECH. See the licensing
plan for the full threat model.
