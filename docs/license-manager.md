# KH-TECH License Manager

Issue, renew and revoke licenses for client products from the gated
dashboard. Client products validate against a public API and lock
themselves when a license is revoked or expired.

- **Admin UI:** dashboard → **Licenses** (owner only; team members
  never see the section, and the API returns 403 for them).
- **Public API:** `POST /api/license/activate` and `POST /api/license/validate`
  on the private License Manager host (URL supplied by the owner; same
  payload, activate is just the first call), plus
  `GET /api/license/public-key` → `{ public_key }`.
- **SDK:** `packages/license-sdk/` — drop into each client web product.

Defaults: trial **14 days**, offline grace **7 days**, daily heartbeat
validation, revocation reaches an online product within 24 hours.

## One-time setup (done — no secrets to manage)

The D1 database **`kh-tech-licenses`** is bound as **`DB`** in
`apps/dashboard/wrangler.jsonc` (production and preview). Because that
file manages the Pages config, bindings/secrets cannot be edited in the
Cloudflare dashboard UI — config changes go through the repo. Tables
are created automatically on first use;
`apps/dashboard/migrations/0001_licenses.sql` documents the schema.

The Ed25519 signing keypair **auto-provisions on first use**: the server
generates it and stores it in the D1 `settings` table (server-side
only; the private key is never returned by any API). Fetch the public
half once and embed it in each client product's SDK config:

```sh
# <private-host> is supplied by the owner (not published in this repo)
curl https://<private-host>/api/license/public-key
# { "ok": true, "public_key": "MCowBQYDK2VwAyEA..." }
```

It is also shown in the dashboard's Licenses section. Optional override:
setting env `LICENSE_SIGNING_KEY` (PKCS8 base64 secret) +
`LICENSE_PUBLIC_KEY` (SPKI base64) replaces the stored pair — see
`apps/dashboard/scripts/gen-license-keys.mjs`. Rotating keys invalidates
outstanding signed tokens; clients re-validate online for fresh ones.

If the D1 binding is ever missing, the API answers `503
license-server-not-configured` and the Licenses section shows a setup
warning — nothing else in the dashboard is affected.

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
   data is never deleted. **Reactivate** undoes it.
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
- `503 license-server-not-configured` — D1 binding missing (setup above).

`GET /api/license/public-key` → `200 { ok, public_key }` (SPKI DER
base64). Public by design; the private key never leaves the server.

Admin API (`/api/admin/licenses`, gate cookie + owner check):
`GET` list, `POST` issue (returns the full key once),
`POST /:id/revoke|reactivate|renew`, `DELETE /:id`.

## Honest limits

A client-side check is a deterrent and an enforcement tool, not an
absolute lock: a skilled developer holding the source can remove it.
Pair it with milestone payments, a written license agreement, and —
strongest of all — hosting the product at KH-TECH. See the licensing
plan for the full threat model.
