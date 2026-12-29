/*
 * KH-TECH License Manager — server logic (Cloudflare Pages Functions).
 *
 * Public API (client products + SDK):  POST /api/license/activate|validate
 * Admin API (owner only, gate cookie): /api/admin/licenses[/:id[/action]]
 *
 * Storage: Cloudflare D1 binding `DB` (tables created lazily with
 * CREATE TABLE IF NOT EXISTS; see migrations/0001_licenses.sql).
 * License keys are stored only as SHA-256 hashes. Successful validation
 * returns an Ed25519-signed token the SDK can verify offline during the
 * 7-day grace period. Signing keypair: auto-provisioned on first use and
 * stored server-side only in the D1 `settings` table (the private key is
 * never returned by any API; GET /api/license/public-key serves the public
 * half). Env LICENSE_SIGNING_KEY / LICENSE_PUBLIC_KEY override it if set.
 * See docs/license-manager.md.
 */

import {
  COOKIE_NAME, ownerLogin, readCookie, validateToken,
  type GateDeps, type GateEnv,
} from './gate'

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/** Minimal D1 surface used here (injectable fake in tests). */
export interface D1Prepared {
  bind: (...values: unknown[]) => D1Prepared
  first: <T = Record<string, unknown>>() => Promise<T | null>
  all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>
  run: () => Promise<unknown>
}
export interface D1Database {
  prepare: (sql: string) => D1Prepared
}

export interface LicenseEnv extends GateEnv {
  DB?: D1Database
  /** Optional override: Ed25519 private key, PKCS8 DER base64 (secret).
   *  When unset, a keypair is auto-provisioned into D1 `settings`. */
  LICENSE_SIGNING_KEY?: string
  /** Optional override pair: Ed25519 public key, SPKI DER base64. */
  LICENSE_PUBLIC_KEY?: string
}

export type LicensePlan = 'trial' | 'subscription' | 'perpetual'
export type LicenseStatus = 'active' | 'revoked' | 'expired'

export interface LicenseRow {
  id: string
  key_hash: string
  key_prefix: string
  client_name: string
  project_name: string
  plan: LicensePlan
  status: 'active' | 'revoked'
  expires_at: string | null
  max_activations: number
  bound_domain: string | null
  notes: string
  created_at: string
  updated_at: string
  activations_count?: number
  last_seen_at?: string | null
}

export interface LicenseDeps extends GateDeps {
  /** Override D1 (tests). Defaults to env.DB. */
  db?: D1Database | null
}

export const TRIAL_DAYS = 14
export const GRACE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
const PUBLIC_RATE_MAX = 60
const PUBLIC_RATE_WINDOW = 600 // seconds
export const MAX_BODY_BYTES = 4096
const MAX_LICENSE_KEY_LENGTH = 128
const MAX_DEVICE_ID_LENGTH = 200
const MAX_DOMAIN_INPUT_LENGTH = 512
const MAX_PRODUCT_LENGTH = 100

/** Loud configuration failure (malformed signing keypair etc.) -> 503. */
export class LicenseConfigError extends Error {}

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

// Crockford-style alphabet (no I, L, O, U — avoids transcription errors).
const KEY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function generateLicenseKey(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  // 16 chars x 5 bits = 80 bits of entropy, rejection-sampled unbiased.
  let chars = ''
  let i = 0
  while (chars.length < 16) {
    if (i >= bytes.length) crypto.getRandomValues(bytes), (i = 0)
    const b = bytes[i++]
    if (b < 224) chars += KEY_ALPHABET[b % 32]
  }
  const groups = chars.match(/.{4}/g) ?? []
  return `KHT-${groups.join('-')}`
}

/** Uppercase, strip spaces; accept keys pasted with/without dashes. */
export function normalizeLicenseKey(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^0-9A-Z]/g, '')
  if (compact.startsWith('KHT') && compact.length === 19) {
    const body = compact.slice(3)
    return `KHT-${body.match(/.{4}/g)?.join('-') ?? body}`
  }
  return raw.trim().toUpperCase()
}

export async function hashLicenseKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizeLicenseKey(key)))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/* ------------------------------------------------------------------ */
/* Signed tokens (Ed25519 via WebCrypto)                               */
/* ------------------------------------------------------------------ */

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64Encode(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

function base64Decode(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export interface LicenseTokenPayload {
  license_id: string
  plan: LicensePlan
  /** Epoch seconds; null = perpetual. */
  expires_at: number | null
  domain: string | null
  device_id: string
  iat: number
  /** Epoch seconds: SDK may run offline until this moment. */
  grace_until: number
}

interface SigningMaterial {
  key: CryptoKey
  publicKey: string | null
}

let envSigningCache: { raw: string; material: SigningMaterial } | null = null
const dbSigningCache = new WeakMap<object, SigningMaterial>()

const SETTINGS_KEYPAIR = 'signing_keypair'

async function importSigningKey(privateB64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', base64Decode(privateB64) as BufferSource, { name: 'Ed25519' }, false, ['sign'])
}

/**
 * Resolve the signing keypair. Env LICENSE_SIGNING_KEY wins when set.
 * Otherwise the keypair lives in the D1 `settings` table (single JSON row,
 * so concurrent first requests cannot interleave mismatched halves):
 * generated on first use, INSERT OR IGNORE, then re-read so every isolate
 * converges on the stored pair. The private key never leaves the server.
 */
async function resolveSigning(env: LicenseEnv, db: D1Database | null): Promise<SigningMaterial | null> {
  const raw = (env.LICENSE_SIGNING_KEY ?? '').trim()
  if (raw) {
    if (envSigningCache?.raw === raw) return envSigningCache.material
    const envPublic = (env.LICENSE_PUBLIC_KEY ?? '').trim() || null
    const material: SigningMaterial = {
      key: await importSigningKeyChecked(raw, envPublic),
      publicKey: envPublic,
    }
    envSigningCache = { raw, material }
    return material
  }
  if (!db) return null
  const cached = dbSigningCache.get(db)
  if (cached) return cached
  await ensureSchema(db)
  const readStored = async (): Promise<{ privateKey: string; publicKey: string } | null> => {
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?')
      .bind(SETTINGS_KEYPAIR).first<{ value: string }>()
    if (!row) return null
    // A row exists but is malformed: fail loudly (503). Never generate a
    // replacement pair here — that would silently diverge from the public
    // key already embedded in client products.
    let parsed: { privateKey?: unknown; publicKey?: unknown }
    try {
      parsed = JSON.parse(row.value) as { privateKey?: unknown; publicKey?: unknown }
    } catch {
      throw new LicenseConfigError('Stored signing keypair in D1 settings is malformed (invalid JSON). Restore it or clear the row deliberately.')
    }
    if (typeof parsed.privateKey !== 'string' || !parsed.privateKey
      || typeof parsed.publicKey !== 'string' || !parsed.publicKey) {
      throw new LicenseConfigError('Stored signing keypair in D1 settings is malformed (missing privateKey/publicKey). Restore it or clear the row deliberately.')
    }
    return { privateKey: parsed.privateKey, publicKey: parsed.publicKey }
  }
  let stored = await readStored()
  if (!stored) {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair
    const generated = {
      privateKey: base64Encode(new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))),
      publicKey: base64Encode(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))),
    }
    await db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
      .bind(SETTINGS_KEYPAIR, JSON.stringify(generated), new Date().toISOString()).run()
    // Re-read so concurrent first requests converge on the stored pair.
    // If the row still cannot be read, fail loudly instead of signing with
    // an unstored pair that other isolates would not share.
    stored = await readStored()
    if (!stored) {
      throw new LicenseConfigError('Signing keypair could not be stored in D1 settings.')
    }
  }
  const material: SigningMaterial = {
    key: await importSigningKeyChecked(stored.privateKey, stored.publicKey),
    publicKey: stored.publicKey,
  }
  dbSigningCache.set(db, material)
  return material
}

/**
 * Import a private key and, when a public half is known, prove the pair
 * matches by signing and verifying a probe. Any failure is a loud
 * LicenseConfigError (503), never a silent fallback to other keys.
 */
async function importSigningKeyChecked(privateB64: string, publicB64: string | null): Promise<CryptoKey> {
  let key: CryptoKey
  try {
    key = await importSigningKey(privateB64)
  } catch {
    throw new LicenseConfigError('License signing private key is malformed.')
  }
  if (publicB64) {
    try {
      const verifyKey = await crypto.subtle.importKey(
        'spki', base64Decode(publicB64) as BufferSource, { name: 'Ed25519' }, false, ['verify'],
      )
      const probe = new TextEncoder().encode('kh-license-keypair-probe')
      const signature = await crypto.subtle.sign('Ed25519', key, probe as BufferSource)
      const ok = await crypto.subtle.verify('Ed25519', verifyKey, signature, probe as BufferSource)
      if (!ok) throw new Error('mismatch')
    } catch {
      throw new LicenseConfigError('License signing keypair is malformed or the public key does not match the private key.')
    }
  }
  return key
}

/** Public half only — safe to serve and embed in client products. */
export async function getLicensePublicKey(env: LicenseEnv, db: D1Database | null): Promise<string | null> {
  return (await resolveSigning(env, db))?.publicKey ?? null
}

/** Returns `base64url(payload).base64url(signature)`, or null if unconfigured. */
export async function signLicenseToken(
  payload: LicenseTokenPayload, env: LicenseEnv, db: D1Database | null = null,
): Promise<string | null> {
  const material = await resolveSigning(env, db)
  if (!material) return null
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload))
  const signature = await crypto.subtle.sign('Ed25519', material.key, payloadBytes as BufferSource)
  return `${base64UrlEncode(payloadBytes)}.${base64UrlEncode(new Uint8Array(signature))}`
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS licenses (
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
   )`,
  `CREATE TABLE IF NOT EXISTS activations (
     id TEXT PRIMARY KEY,
     license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
     device_id TEXT NOT NULL,
     domain TEXT,
     first_seen TEXT NOT NULL,
     last_seen TEXT NOT NULL,
     UNIQUE (license_id, device_id)
   )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
     id TEXT PRIMARY KEY,
     actor TEXT NOT NULL,
     event TEXT NOT NULL,
     license_id TEXT,
     detail TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_activations_license ON activations (license_id)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_license ON audit_log (license_id, created_at)`,
  // Server-side settings; holds the auto-provisioned signing keypair.
  // The private key in here must never be returned by any API.
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
]

const schemaReady = new WeakSet<object>()

export async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady.has(db)) return
  for (const sql of SCHEMA) await db.prepare(sql).run()
  schemaReady.add(db)
}

function resolveDb(env: LicenseEnv, deps: LicenseDeps): D1Database | null {
  return deps.db === undefined ? (env.DB ?? null) : deps.db
}

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
}

async function audit(db: D1Database, actor: string, event: string, licenseId: string | null, detail: string, now: number): Promise<void> {
  try {
    await db.prepare(
      'INSERT INTO audit_log (id, actor, event, license_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(uid('aud'), actor, event, licenseId, detail.slice(0, 500), new Date(now).toISOString()).run()
  } catch { /* audit must never break the request */ }
}

export function effectiveStatus(row: Pick<LicenseRow, 'status' | 'expires_at'>, now: number): LicenseStatus {
  if (row.status === 'revoked') return 'revoked'
  if (row.expires_at && Date.parse(row.expires_at) <= now) return 'expired'
  return 'active'
}

function publicLicense(row: LicenseRow, now: number) {
  return {
    id: row.id,
    keyPrefix: row.key_prefix,
    clientName: row.client_name,
    projectName: row.project_name,
    plan: row.plan,
    status: effectiveStatus(row, now),
    expiresAt: row.expires_at,
    maxActivations: row.max_activations,
    boundDomain: row.bound_domain,
    notes: row.notes,
    activationsCount: row.activations_count ?? 0,
    lastSeenAt: row.last_seen_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/* ------------------------------------------------------------------ */
/* Domain helpers                                                      */
/* ------------------------------------------------------------------ */

/**
 * Normalize a domain for binding/comparison:
 * - accepts a bare host ("client.com"), a host with port/path, or a full
 *   URL ("https://www.client.com/x"); the hostname is URL-parsed, which
 *   lowercases it and punycodes internationalized names (xn--...)
 * - strips a trailing dot and a leading "www."
 * - validates labels (1-63 chars, letters/digits/hyphens, no leading or
 *   trailing hyphen); a dot is required except for "localhost"
 * - a leading "*." wildcard is preserved when allowWildcard is set
 *   (bound domains only): "*.example.com" matches exactly one subdomain
 *   label ("app.example.com"), not the apex and not deeper names.
 * Returns null for empty input AND for invalid input; use parseDomain()
 * when the distinction matters (a non-empty invalid bound domain must be
 * a 400, never silently treated as unbound).
 */
export function normalizeDomain(raw: unknown, opts: { allowWildcard?: boolean } = {}): string | null {
  return parseDomain(raw, opts).domain
}

export function parseDomain(
  raw: unknown, opts: { allowWildcard?: boolean } = {},
): { domain: string | null; invalid: boolean } {
  if (raw === null || raw === undefined) return { domain: null, invalid: false }
  if (typeof raw !== 'string') return { domain: null, invalid: true }
  let input = raw.trim()
  if (!input) return { domain: null, invalid: false }
  if (input.length > MAX_DOMAIN_INPUT_LENGTH || /\s/.test(input)) return { domain: null, invalid: true }

  let wildcard = false
  if (input.startsWith('*.')) {
    if (!opts.allowWildcard) return { domain: null, invalid: true }
    wildcard = true
    input = input.slice(2)
    if (!input) return { domain: null, invalid: true }
  } else if (input.includes('*')) {
    return { domain: null, invalid: true }
  }

  let hostname: string
  try {
    const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(input)
      ? new URL(input)
      : new URL(`https://${input}`)
    if (url.username || url.password) return { domain: null, invalid: true }
    hostname = url.hostname
  } catch {
    return { domain: null, invalid: true }
  }
  hostname = hostname.toLowerCase().replace(/\.$/, '')
  if (hostname.startsWith('www.')) hostname = hostname.slice(4)
  if (!hostname || hostname.length > 253) return { domain: null, invalid: true }

  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)
  if (isIpv4) {
    if (wildcard || hostname.split('.').some((o) => Number(o) > 255)) return { domain: null, invalid: true }
    return { domain: hostname, invalid: false }
  }
  if (hostname === 'localhost') {
    return wildcard ? { domain: null, invalid: true } : { domain: hostname, invalid: false }
  }
  const labels = hostname.split('.')
  if (labels.length < 2) return { domain: null, invalid: true }
  // A wildcard needs a registrable-looking suffix ("*.example.com", not "*.com").
  if (wildcard && labels.length < 2) return { domain: null, invalid: true }
  for (const label of labels) {
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return { domain: null, invalid: true }
  }
  // All-numeric TLD is not a valid domain (and not a valid IPv4 either).
  if (/^\d+$/.test(labels[labels.length - 1])) return { domain: null, invalid: true }
  return { domain: wildcard ? `*.${hostname}` : hostname, invalid: false }
}

/** Exact match, or single-label wildcard match for "*.example.com". */
export function domainMatches(boundDomain: string, actualDomain: string | null): boolean {
  if (!actualDomain) return false
  if (boundDomain.startsWith('*.')) {
    const suffix = boundDomain.slice(2)
    if (!actualDomain.endsWith(`.${suffix}`)) return false
    const label = actualDomain.slice(0, actualDomain.length - suffix.length - 1)
    return label.length > 0 && !label.includes('.')
  }
  return boundDomain === actualDomain
}

/* ------------------------------------------------------------------ */
/* Core operations                                                     */
/* ------------------------------------------------------------------ */

export interface IssueInput {
  clientName: string
  projectName: string
  plan: LicensePlan
  durationDays?: number | null
  maxActivations?: number
  boundDomain?: string | null
  notes?: string
}

export async function issueLicense(
  db: D1Database, input: IssueInput, actor: string, now: number,
): Promise<{ license: ReturnType<typeof publicLicense>; key: string }> {
  await ensureSchema(db)
  if (input.durationDays !== undefined && input.durationDays !== null && !Number.isFinite(input.durationDays)) {
    throw new RangeError('invalid-duration')
  }
  if (input.maxActivations !== undefined && !Number.isFinite(input.maxActivations)) {
    throw new RangeError('invalid-max-activations')
  }
  const bound = parseDomain(input.boundDomain ?? null, { allowWildcard: true })
  if (bound.invalid) throw new RangeError('invalid-domain')
  const key = generateLicenseKey()
  const days = input.plan === 'perpetual'
    ? null
    : Math.max(1, Math.min(3650, Math.floor(input.durationDays ?? (input.plan === 'trial' ? TRIAL_DAYS : 365))))
  const row: LicenseRow = {
    id: uid('lic'),
    key_hash: await hashLicenseKey(key),
    key_prefix: key.slice(0, 8), // "KHT-XXXX" — safe to display
    client_name: input.clientName.trim().slice(0, 200),
    project_name: input.projectName.trim().slice(0, 200),
    plan: input.plan,
    status: 'active',
    expires_at: days === null ? null : new Date(now + days * DAY_MS).toISOString(),
    max_activations: Math.max(1, Math.min(100, Math.floor(input.maxActivations ?? 3))),
    bound_domain: bound.domain,
    notes: (input.notes ?? '').slice(0, 1000),
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
    activations_count: 0,
    last_seen_at: null,
  }
  await db.prepare(
    `INSERT INTO licenses (id, key_hash, key_prefix, client_name, project_name, plan, status,
       expires_at, max_activations, bound_domain, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    row.id, row.key_hash, row.key_prefix, row.client_name, row.project_name, row.plan, row.status,
    row.expires_at, row.max_activations, row.bound_domain, row.notes, row.created_at, row.updated_at,
  ).run()
  await audit(db, actor, 'license.issued', row.id, `${row.plan} for ${row.client_name} / ${row.project_name}`, now)
  return { license: publicLicense(row, now), key }
}

export type ValidateResult =
  | { ok: true; status: 'active'; plan: LicensePlan; expiresAt: string | null; token: string; graceUntil: string }
  | { ok: false; httpStatus: number; error: string }

export async function validateLicense(
  db: D1Database, env: LicenseEnv,
  input: {
    licenseKey: string; deviceId: string; domain?: string | null; product?: string
    /** Domain derived from the Origin header by the HTTP layer. When set
     *  (including null for an unparseable Origin) it overrides body domain. */
    originDomain?: string | null
  },
  now: number, event: 'activate' | 'validate' = 'validate',
): Promise<ValidateResult> {
  await ensureSchema(db)
  const keyHash = await hashLicenseKey(input.licenseKey)
  let row = await db.prepare('SELECT * FROM licenses WHERE key_hash = ?').bind(keyHash).first<LicenseRow>()
  if (!row) {
    // No audit row for invalid keys: unauthenticated callers must not be
    // able to grow the audit log (rate limiting still applies upstream).
    return { ok: false, httpStatus: 403, error: 'invalid-key' }
  }

  const deviceId = input.deviceId.trim().slice(0, MAX_DEVICE_ID_LENGTH) || 'unknown-device'
  // Origin-derived domain wins over the body value whenever the HTTP layer
  // saw an Origin header; body domain is only for non-browser callers.
  const domain = input.originDomain !== undefined
    ? input.originDomain
    : normalizeDomain(input.domain)

  const checkRow = (r: LicenseRow): Extract<ValidateResult, { ok: false }> | null => {
    const status = effectiveStatus(r, now)
    if (status !== 'active') return { ok: false, httpStatus: 403, error: status }
    if (r.bound_domain) {
      const bound = parseDomain(r.bound_domain, { allowWildcard: true })
      // A stored bound domain that no longer normalizes fails closed.
      if (bound.invalid || !bound.domain || !domainMatches(bound.domain, domain)) {
        return { ok: false, httpStatus: 403, error: 'domain-mismatch' }
      }
    }
    return null
  }

  let failure = checkRow(row)
  if (failure) {
    await audit(db, 'public', `validate.${failure.error}`, row.id,
      failure.error === 'domain-mismatch' ? `got=${domain ?? '-'} want=${row.bound_domain}` : '', now)
    return failure
  }

  // Re-read and re-check immediately before the write, so a revoke/expiry
  // landing between the first read and the activation insert is honored.
  // The INSERT below repeats the status/expiry guard atomically as well.
  const fresh = await db.prepare('SELECT * FROM licenses WHERE id = ?').bind(row.id).first<LicenseRow>()
  if (!fresh) return { ok: false, httpStatus: 403, error: 'invalid-key' }
  row = fresh
  failure = checkRow(row)
  if (failure) {
    await audit(db, 'public', `validate.${failure.error}`, row.id, '', now)
    return failure
  }

  // Sign BEFORE consuming an activation: if the server cannot sign
  // (keypair misconfiguration), the client gets a 503 without burning
  // one of its activation slots.
  const expiresSec = row.expires_at ? Math.floor(Date.parse(row.expires_at) / 1000) : null
  const graceUntilSec = Math.floor(now / 1000) + GRACE_DAYS * 86400
  const boundDomain = row.bound_domain ? parseDomain(row.bound_domain, { allowWildcard: true }).domain : null
  const token = await signLicenseToken({
    license_id: row.id,
    plan: row.plan,
    expires_at: expiresSec,
    // Token claim is the concrete domain the SDK must match. For a
    // wildcard binding that is the actual subdomain, not the pattern.
    domain: boundDomain && !boundDomain.startsWith('*.') ? boundDomain : domain,
    device_id: deviceId,
    iat: Math.floor(now / 1000),
    // Offline grace never extends past the license expiry itself.
    grace_until: expiresSec === null ? graceUntilSec : Math.min(graceUntilSec, expiresSec),
  }, env, db)
  if (!token) return { ok: false, httpStatus: 503, error: 'license-server-not-configured' }

  // Audit-only pre-check (new device vs heartbeat). Correctness does not
  // depend on it: the single statement below enforces the activation cap
  // and the UNIQUE(license_id, device_id) race atomically.
  const existing = await db.prepare(
    'SELECT id FROM activations WHERE license_id = ? AND device_id = ?',
  ).bind(row.id, deviceId).first<{ id: string }>()

  const nowIso = new Date(now).toISOString()
  const writeResult = await db.prepare(
    `INSERT INTO activations (id, license_id, device_id, domain, first_seen, last_seen)
     SELECT ?, l.id, ?, ?, ?, ?
       FROM licenses l
      WHERE l.id = ?
        AND l.status = 'active'
        AND (l.expires_at IS NULL OR l.expires_at > ?)
        AND (
          EXISTS (SELECT 1 FROM activations a WHERE a.license_id = l.id AND a.device_id = ?)
          OR (SELECT COUNT(*) FROM activations a WHERE a.license_id = l.id) < l.max_activations
        )
     ON CONFLICT (license_id, device_id) DO UPDATE SET
       last_seen = excluded.last_seen,
       domain = COALESCE(excluded.domain, activations.domain)`,
  ).bind(
    uid('act'), deviceId, domain, nowIso, nowIso,
    row.id, nowIso, deviceId,
  ).run() as { meta?: { changes?: number } } | undefined

  let changes = writeResult?.meta?.changes
  if (typeof changes !== 'number') {
    // Fallback for drivers that do not report changes: did the row land?
    const landed = await db.prepare(
      'SELECT id FROM activations WHERE license_id = ? AND device_id = ?',
    ).bind(row.id, deviceId).first<{ id: string }>()
    changes = landed ? 1 : 0
  }
  if (changes === 0) {
    // Either the cap was hit by a concurrent activation, or the license
    // stopped being active between the re-check and the write.
    const current = await db.prepare('SELECT * FROM licenses WHERE id = ?').bind(row.id).first<LicenseRow>()
    const currentStatus = current ? effectiveStatus(current, now) : 'revoked'
    if (currentStatus !== 'active') {
      await audit(db, 'public', `validate.${currentStatus}`, row.id, '', now)
      return { ok: false, httpStatus: 403, error: currentStatus }
    }
    await audit(db, 'public', 'validate.activation-limit', row.id, `device=${deviceId}`, now)
    return { ok: false, httpStatus: 403, error: 'activation-limit' }
  }
  if (!existing) {
    await audit(db, 'public', `license.${event}`, row.id, `device=${deviceId} domain=${domain ?? '-'}`, now)
  }

  return {
    ok: true,
    status: 'active',
    plan: row.plan,
    expiresAt: row.expires_at,
    token,
    graceUntil: new Date(Math.min(graceUntilSec, expiresSec ?? graceUntilSec) * 1000).toISOString(),
  }
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  })
}

type JsonBody =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: Response }

/** Read a JSON body with a hard size cap (~4 KB). Oversized -> 413. */
async function readJson(request: Request, cors = false): Promise<JsonBody> {
  const extra = cors ? CORS_HEADERS : {}
  const tooLarge = (): JsonBody => ({
    ok: false,
    response: json({ ok: false, error: 'body-too-large', detail: `Request body must be at most ${MAX_BODY_BYTES} bytes.` }, 413, extra),
  })
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooLarge()
  let text: string
  try {
    text = await request.text()
  } catch {
    return { ok: true, body: {} }
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return tooLarge()
  if (!text.trim()) return { ok: true, body: {} }
  try {
    const parsed = JSON.parse(text) as unknown
    return { ok: true, body: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {} }
  } catch {
    return {
      ok: false,
      response: json({ ok: false, error: 'invalid-json', detail: 'Request body is not valid JSON.' }, 400, extra),
    }
  }
}

/**
 * Domain for a public validate/activate call. When the browser sent an
 * Origin header, its hostname is authoritative and the body domain is
 * ignored entirely (a page cannot claim another site's domain). Without
 * Origin (curl, desktop/mobile callers) the body domain is used.
 * Returns { domain } or { invalidBodyDomain: true } / { invalidOrigin: true }.
 */
export function resolveRequestDomain(
  request: Request, bodyDomain: unknown,
): { domain: string | null } | { error: 'invalid-domain' | 'invalid-origin' } {
  const origin = request.headers.get('origin')
  if (origin !== null) {
    let hostname: string
    try {
      hostname = new URL(origin).hostname
    } catch {
      return { error: 'invalid-origin' }
    }
    const parsed = parseDomain(hostname)
    return parsed.invalid ? { error: 'invalid-origin' } : { domain: parsed.domain }
  }
  const parsed = parseDomain(bodyDomain)
  return parsed.invalid ? { error: 'invalid-domain' } : { domain: parsed.domain }
}

/** Map a thrown error to a response: config problems are a loud 503. */
function errorResponse(err: unknown, cors = false): Response {
  const extra = cors ? CORS_HEADERS : {}
  if (err instanceof LicenseConfigError) {
    return json({ ok: false, error: 'license-server-not-configured', detail: err.message }, 503, extra)
  }
  if (err instanceof RangeError && /^invalid-/.test(err.message)) {
    return json({ ok: false, error: err.message }, 400, extra)
  }
  return json({ ok: false, error: 'license-server-error' }, 500, extra)
}

async function publicRateLimited(request: Request, deps: LicenseDeps): Promise<boolean> {
  const cache = deps.cache === undefined
    ? (globalThis as { caches?: { default?: GateDeps['cache'] } }).caches?.default ?? null
    : deps.cache
  if (!cache) return false
  const now = (deps.now ?? Date.now)()
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const ipDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))
  const ipHash = [...new Uint8Array(ipDigest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  const key = `https://kh-license.cache/rate/${ipHash}`
  const nowSec = Math.floor(now / 1000)
  let count = 0
  let start = nowSec
  try {
    const hit = await cache.match(key)
    if (hit) {
      const data = (await hit.json()) as { count?: number; start?: number }
      if (typeof data.count === 'number' && typeof data.start === 'number' && nowSec - data.start < PUBLIC_RATE_WINDOW) {
        count = data.count
        start = data.start
      }
    }
  } catch { return false }
  count += 1
  const remaining = Math.max(1, PUBLIC_RATE_WINDOW - (nowSec - start))
  const put = cache.put(key, new Response(JSON.stringify({ count, start }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${remaining}` },
  }))
  if (deps.waitUntil) deps.waitUntil(put)
  return count > PUBLIC_RATE_MAX
}

function configError(env: LicenseEnv, deps: LicenseDeps): Response | null {
  if (!resolveDb(env, deps)) {
    return json({ ok: false, error: 'license-server-not-configured', detail: 'D1 binding DB is missing.' }, 503, CORS_HEADERS)
  }
  return null
}

/* ------------------------------------------------------------------ */
/* Public API: /api/license/activate | validate                        */
/* ------------------------------------------------------------------ */

export async function handlePublicLicense(
  request: Request, env: LicenseEnv, deps: LicenseDeps = {},
): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method !== 'POST') return json({ ok: false, error: 'method-not-allowed' }, 405, CORS_HEADERS)

  const cfg = configError(env, deps)
  if (cfg) return cfg
  if (await publicRateLimited(request, deps)) {
    return json({ ok: false, error: 'rate-limited' }, 429, CORS_HEADERS)
  }

  const parsedBody = await readJson(request, true)
  if (!parsedBody.ok) return parsedBody.response
  const body = parsedBody.body
  const licenseKey = typeof body.licenseKey === 'string' ? body.licenseKey : ''
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
  if (!licenseKey || !deviceId) {
    return json({ ok: false, error: 'missing-fields', detail: 'licenseKey and deviceId are required.' }, 400, CORS_HEADERS)
  }
  if (licenseKey.length > MAX_LICENSE_KEY_LENGTH
    || deviceId.length > MAX_DEVICE_ID_LENGTH
    || (typeof body.domain === 'string' && body.domain.length > MAX_DOMAIN_INPUT_LENGTH)
    || (typeof body.product === 'string' && body.product.length > MAX_PRODUCT_LENGTH)) {
    return json({ ok: false, error: 'field-too-long' }, 400, CORS_HEADERS)
  }
  // Origin hostname (browser callers) overrides the body domain entirely.
  const resolved = resolveRequestDomain(request, body.domain)
  if ('error' in resolved) {
    return json({ ok: false, error: resolved.error }, 400, CORS_HEADERS)
  }

  const now = (deps.now ?? Date.now)()
  const event = new URL(request.url).pathname.endsWith('/activate') ? 'activate' : 'validate'
  try {
    const result = await validateLicense(resolveDb(env, deps)!, env, {
      licenseKey,
      deviceId,
      domain: resolved.domain,
      originDomain: request.headers.get('origin') !== null ? resolved.domain : undefined,
      product: typeof body.product === 'string' ? body.product : undefined,
    }, now, event)
    if (!result.ok) return json({ ok: false, error: result.error }, result.httpStatus, CORS_HEADERS)
    return json({
      ok: true,
      status: result.status,
      plan: result.plan,
      expiresAt: result.expiresAt,
      token: result.token,
      graceUntil: result.graceUntil,
      publicKey: (await getLicensePublicKey(env, resolveDb(env, deps))) ?? undefined,
    }, 200, CORS_HEADERS)
  } catch (err) {
    return errorResponse(err, true)
  }
}

/* ------------------------------------------------------------------ */
/* Public API: GET /api/license/public-key                             */
/* Serves ONLY the Ed25519 public key (SPKI DER base64) so the owner   */
/* can fetch it once and embed it in a client product's SDK config.    */
/* ------------------------------------------------------------------ */

export async function handleLicensePublicKey(
  request: Request, env: LicenseEnv, deps: LicenseDeps = {},
): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method !== 'GET') return json({ ok: false, error: 'method-not-allowed' }, 405, CORS_HEADERS)
  const cfg = configError(env, deps)
  if (cfg) return cfg
  if (await publicRateLimited(request, deps)) {
    return json({ ok: false, error: 'rate-limited' }, 429, CORS_HEADERS)
  }
  try {
    const publicKey = await getLicensePublicKey(env, resolveDb(env, deps))
    if (!publicKey) {
      return json({ ok: false, error: 'license-server-not-configured', detail: 'No public key available; set LICENSE_PUBLIC_KEY alongside LICENSE_SIGNING_KEY.' }, 503, CORS_HEADERS)
    }
    return json({ ok: true, public_key: publicKey, publicKey }, 200, CORS_HEADERS)
  } catch (err) {
    return errorResponse(err, true)
  }
}

/* ------------------------------------------------------------------ */
/* Admin API: /api/admin/licenses[/:id[/revoke|reactivate|renew]]      */
/* Owner only — gate cookie must validate to the repo owner.           */
/* ------------------------------------------------------------------ */

async function requireOwner(
  request: Request, env: LicenseEnv, deps: LicenseDeps,
): Promise<{ login: string } | Response> {
  const token = readCookie(request, COOKIE_NAME)
  if (!token) return json({ ok: false, error: 'unauthorized' }, 401)
  const result = await validateToken(token, env, deps)
  if (!result.ok) {
    return result.status === 502
      ? json({ ok: false, error: 'github-unreachable', detail: 'GitHub could not be reached to verify your session. Try again in a moment.' }, 503)
      : json({ ok: false, error: 'unauthorized' }, 401)
  }
  if (result.login.toLowerCase() !== ownerLogin(env)) {
    return json({ ok: false, error: 'owner-only', detail: 'License management is restricted to the owner.' }, 403)
  }
  return { login: result.login }
}

/**
 * CSRF guard for admin mutations (cookie-authenticated): when the browser
 * sends Origin or Sec-Fetch-Site, they must say same-origin. Requests with
 * neither header (curl, tests) still need the owner cookie, so they pass.
 */
function adminMutationOriginOk(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')
  if (secFetchSite && !['same-origin', 'none'].includes(secFetchSite.toLowerCase())) return false
  const origin = request.headers.get('origin')
  if (origin !== null) {
    try {
      return new URL(origin).origin === new URL(request.url).origin
    } catch {
      return false
    }
  }
  return true
}

/**
 * Optional numeric admin field. Absent/null -> undefined (caller default).
 * Anything present must be a finite number: NaN, Infinity, numeric strings
 * and other types are a 400, never silently defaulted or clamped.
 */
function numericField(
  body: Record<string, unknown>, field: string,
): { value: number | undefined } | { error: string } {
  const raw = body[field]
  if (raw === undefined || raw === null) return { value: undefined }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return { error: `invalid-${field}` }
  return { value: raw }
}

/** Audit snapshot so delete/revoke stay identifiable after the row is gone. */
function licenseSnapshot(row: LicenseRow): string {
  return `client=${row.client_name} project=${row.project_name} prefix=${row.key_prefix} plan=${row.plan}`
}

export async function handleAdminLicenses(
  request: Request, env: LicenseEnv, deps: LicenseDeps = {},
): Promise<Response> {
  const auth = await requireOwner(request, env, deps)
  if (auth instanceof Response) return auth
  if (request.method !== 'GET' && !adminMutationOriginOk(request)) {
    return json({ ok: false, error: 'cross-origin-forbidden', detail: 'Admin mutations must be same-origin.' }, 403)
  }

  const db = resolveDb(env, deps)
  if (!db) {
    return json({ ok: false, error: 'license-server-not-configured', detail: 'D1 binding DB is missing. See docs/license-manager.md.' }, 503)
  }
  const now = (deps.now ?? Date.now)()
  const parts = new URL(request.url).pathname.split('/').filter(Boolean) // api, admin, licenses, [id], [action]
  const id = parts[3]
  const action = parts[4]

  try {
    await ensureSchema(db)

    if (!id && request.method === 'GET') {
      const { results } = await db.prepare(
        `SELECT l.*, COUNT(a.id) AS activations_count, MAX(a.last_seen) AS last_seen_at
           FROM licenses l LEFT JOIN activations a ON a.license_id = l.id
          GROUP BY l.id ORDER BY l.created_at DESC`,
      ).all<LicenseRow>()
      return json({
        ok: true,
        // D1 is bound (checked above) and the signing keypair
        // auto-provisions on first use, so the server is configured.
        configured: true,
        publicKey: await getLicensePublicKey(env, db),
        licenses: results.map((r) => publicLicense(r, now)),
      }, 200)
    }

    if (!id && request.method === 'POST') {
      const parsedBody = await readJson(request)
      if (!parsedBody.ok) return parsedBody.response
      const body = parsedBody.body
      const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : ''
      const projectName = typeof body.projectName === 'string' ? body.projectName.trim() : ''
      const plan = body.plan as LicensePlan
      if (!clientName || !projectName) return json({ ok: false, error: 'missing-fields', detail: 'clientName and projectName are required.' }, 400)
      if (!['trial', 'subscription', 'perpetual'].includes(plan)) return json({ ok: false, error: 'invalid-plan' }, 400)
      const duration = numericField(body, 'durationDays')
      if ('error' in duration) return json({ ok: false, error: duration.error }, 400)
      const maxAct = numericField(body, 'maxActivations')
      if ('error' in maxAct) return json({ ok: false, error: maxAct.error }, 400)
      if (body.boundDomain !== undefined && body.boundDomain !== null && typeof body.boundDomain !== 'string') {
        return json({ ok: false, error: 'invalid-domain' }, 400)
      }
      const boundCheck = parseDomain(typeof body.boundDomain === 'string' ? body.boundDomain : null, { allowWildcard: true })
      if (boundCheck.invalid) {
        return json({ ok: false, error: 'invalid-domain', detail: 'Bound domain is not a valid domain or *.subdomain wildcard.' }, 400)
      }
      const issued = await issueLicense(db, {
        clientName,
        projectName,
        plan,
        durationDays: duration.value ?? null,
        maxActivations: maxAct.value,
        boundDomain: typeof body.boundDomain === 'string' ? body.boundDomain : null,
        notes: typeof body.notes === 'string' ? body.notes : '',
      }, auth.login, now)
      // Full key is returned exactly once, here. Only its hash is stored.
      return json({ ok: true, license: issued.license, key: issued.key }, 201)
    }

    if (id && request.method === 'DELETE' && !action) {
      const row = await db.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first<LicenseRow>()
      if (!row) return json({ ok: false, error: 'not-found' }, 404)
      await db.prepare('DELETE FROM activations WHERE license_id = ?').bind(id).run()
      await db.prepare('DELETE FROM licenses WHERE id = ?').bind(id).run()
      await audit(db, auth.login, 'license.deleted', id, licenseSnapshot(row), now)
      return json({ ok: true }, 200)
    }

    if (id && request.method === 'POST' && action) {
      const row = await db.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first<LicenseRow>()
      if (!row) return json({ ok: false, error: 'not-found' }, 404)
      const parsedBody = await readJson(request)
      if (!parsedBody.ok) return parsedBody.response
      const body = parsedBody.body
      const nowIso = new Date(now).toISOString()

      if (action === 'revoke') {
        await db.prepare('UPDATE licenses SET status = ?, updated_at = ? WHERE id = ?').bind('revoked', nowIso, id).run()
        const reason = typeof body.reason === 'string' && body.reason.trim() ? ` reason=${body.reason.trim().slice(0, 200)}` : ''
        await audit(db, auth.login, 'license.revoked', id, `${licenseSnapshot(row)}${reason}`, now)
      } else if (action === 'reactivate') {
        if (row.expires_at && Date.parse(row.expires_at) <= now) {
          return json({
            ok: false, error: 'license-expired',
            detail: 'This license has expired, so reactivating alone would not make it valid. Renew it instead.',
          }, 409)
        }
        await db.prepare('UPDATE licenses SET status = ?, updated_at = ? WHERE id = ?').bind('active', nowIso, id).run()
        await audit(db, auth.login, 'license.reactivated', id, '', now)
      } else if (action === 'renew') {
        const daysField = numericField(body, 'days')
        if ('error' in daysField) return json({ ok: false, error: daysField.error }, 400)
        const days = Math.max(1, Math.min(3650, Math.floor(daysField.value ?? 365)))
        const base = row.expires_at && Date.parse(row.expires_at) > now ? Date.parse(row.expires_at) : now
        const plan: LicensePlan = body.plan === 'perpetual' || body.plan === 'subscription' || body.plan === 'trial'
          ? body.plan
          : (row.plan === 'trial' ? 'subscription' : row.plan)
        const expiresAt = plan === 'perpetual' ? null : new Date(base + days * DAY_MS).toISOString()
        await db.prepare(
          'UPDATE licenses SET status = ?, plan = ?, expires_at = ?, updated_at = ? WHERE id = ?',
        ).bind('active', plan, expiresAt, nowIso, id).run()
        await audit(db, auth.login, 'license.renewed', id, `${plan} +${days}d`, now)
      } else {
        return json({ ok: false, error: 'unknown-action' }, 404)
      }

      const updated = await db.prepare(
        `SELECT l.*, COUNT(a.id) AS activations_count, MAX(a.last_seen) AS last_seen_at
           FROM licenses l LEFT JOIN activations a ON a.license_id = l.id
          WHERE l.id = ? GROUP BY l.id`,
      ).bind(id).first<LicenseRow>()
      return json({ ok: true, license: updated ? publicLicense(updated, now) : null }, 200)
    }

    return json({ ok: false, error: 'not-found' }, 404)
  } catch (err) {
    return errorResponse(err)
  }
}
