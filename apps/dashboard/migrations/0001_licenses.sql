-- KH-TECH License Manager schema (Cloudflare D1).
-- The Functions also create these tables lazily (CREATE TABLE IF NOT
-- EXISTS), so running this migration manually is optional — it exists
-- for documentation and for `wrangler d1 migrations apply` if preferred.

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  client_name TEXT NOT NULL,
  project_name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'trial',
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TEXT,
  max_activations INTEGER NOT NULL DEFAULT 3,
  bound_domain TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activations (
  id TEXT PRIMARY KEY,
  license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  domain TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE (license_id, device_id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  event TEXT NOT NULL,
  license_id TEXT,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activations_license ON activations (license_id);
CREATE INDEX IF NOT EXISTS idx_audit_license ON audit_log (license_id, created_at);

-- Server-side settings; holds the auto-provisioned Ed25519 signing
-- keypair (single JSON row). The private key must never leave the server.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
