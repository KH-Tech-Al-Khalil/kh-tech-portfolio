# KH-TECH License Manager

Issue, renew and revoke licenses for client products from the gated
dashboard. Client products validate against a public API and lock
themselves when a license is revoked or expired.

- **Admin UI:** dashboard → **Licenses** (owner only; team members
  never see the section, and the API returns 403 for them).
- **Public API:** `POST https://kh-tech-dashboard.pages.dev/api/license/activate`
  and `.../validate` (same payload; activate is just the first call).
- **SDK:** `packages/license-sdk/` — drop into each client web product.

Defaults: trial **14 days**, offline grace **7 days**, daily heartbeat
validation, revocation reaches an online product within 24 hours.

## One-time setup (owner / parent agent)

1. **Create the D1 database** (Cloudflare dashboard → Workers & Pages →
   D1 → Create, name `kh-tech-licenses`, free plan), then bind it to the
   `kh-tech-dashboard` Pages project: Settings → Bindings → Add →
   D1 database, variable name **`DB`**, select `kh-tech-licenses`.
   (Or uncomment `d1_databases` in `apps/dashboard/wrangler.jsonc` and
   fill in the database UUID.) Tables are created automatically on
   first use; `apps/dashboard/migrations/0001_licenses.sql` documents
   the schema.
2. **Generate the signing keypair:**
   `node apps/dashboard/scripts/gen-license-keys.mjs`
3. **Set the secret:** Pages project → Settings → Variables and
   secrets → add **`LICENSE_SIGNING_KEY`** (type: Secret) with the
   private key, and **`LICENSE_PUBLIC_KEY`** (plain variable) with the
   public key. Redeploy.
4. Embed the same public key in each client product's SDK config.

Until steps 1–3 are done, the API answers `503
license-server-not-configured` and the Licenses section shows a setup
warning — nothing else in the dashboard is affected.

## Client workflow

1. Demo on a KH-TECH staging URL. Issue a **Trial** license (14 days),
   optionally bound to the demo/client domain.
2. Integrate the SDK into the product with the license key and public
   key (see `packages/license-sdk/README.md`).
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
- `503 license-server-not-configured` — D1 binding or signing secret
  missing (setup above).

Admin API (`/api/admin/licenses`, gate cookie + owner check):
`GET` list, `POST` issue (returns the full key once),
`POST /:id/revoke|reactivate|renew`, `DELETE /:id`.

## Honest limits

A client-side check is a deterrent and an enforcement tool, not an
absolute lock: a skilled developer holding the source can remove it.
Pair it with milestone payments, a written license agreement, and —
strongest of all — hosting the product at KH-TECH. See the licensing
plan for the full threat model.
