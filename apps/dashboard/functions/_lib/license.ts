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
    const material: SigningMaterial = {
      key: await importSigningKey(raw),
      publicKey: (env.LICENSE_PUBLIC_KEY ?? '').trim() || null,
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
    if (!row?.value) return null
    try {
      const parsed = JSON.parse(row.value) as { privateKey?: string; publicKey?: string }
      return parsed.privateKey && parsed.publicKey
        ? { privateKey: parsed.privateKey, publicKey: parsed.publicKey }
        : null
    } catch { return null }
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
    stored = (await readStored()) ?? generated
  }
  const material: SigningMaterial = {
    key: await importSigningKey(stored.privateKey),
    publicKey: stored.publicKey,
  }
  dbSigningCache.set(db, material)
  return material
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

export function normalizeDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let d = raw.trim().toLowerCase()
  if (!d) return null
  d = d.replace(/^https?:\/\//, '').split('/')[0].split(':')[0]
  if (d.startsWith('www.')) d = d.slice(4)
  return d || null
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
    bound_domain: normalizeDomain(input.boundDomain ?? null),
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
  input: { licenseKey: string; deviceId: string; domain?: string | null; product?: string },
  now: number, event: 'activate' | 'validate' = 'validate',
): Promise<ValidateResult> {
  await ensureSchema(db)
  const keyHash = await hashLicenseKey(input.licenseKey)
  const row = await db.prepare('SELECT * FROM licenses WHERE key_hash = ?').bind(keyHash).first<LicenseRow>()
  if (!row) {
    await audit(db, 'public', 'validate.invalid-key', null, `domain=${normalizeDomain(input.domain) ?? '-'}`, now)
    return { ok: false, httpStatus: 403, error: 'invalid-key' }
  }

  const status = effectiveStatus(row, now)
  if (status !== 'active') {
    await audit(db, 'public', `validate.${status}`, row.id, '', now)
    return { ok: false, httpStatus: 403, error: status }
  }

  const domain = normalizeDomain(input.domain)
  if (row.bound_domain && domain !== row.bound_domain) {
    await audit(db, 'public', 'validate.domain-mismatch', row.id, `got=${domain ?? '-'} want=${row.bound_domain}`, now)
    return { ok: false, httpStatus: 403, error: 'domain-mismatch' }
  }

  const deviceId = input.deviceId.trim().slice(0, 200) || 'unknown-device'
  const existing = await db.prepare(
    'SELECT id FROM activations WHERE license_id = ? AND device_id = ?',
  ).bind(row.id, deviceId).first<{ id: string }>()

  if (!existing) {
    const countRow = await db.prepare(
      'SELECT COUNT(*) AS n FROM activations WHERE license_id = ?',
    ).bind(row.id).first<{ n: number }>()
    if ((countRow?.n ?? 0) >= row.max_activations) {
      await audit(db, 'public', 'validate.activation-limit', row.id, `device=${deviceId}`, now)
      return { ok: false, httpStatus: 403, error: 'activation-limit' }
    }
    await db.prepare(
      'INSERT INTO activations (id, license_id, device_id, domain, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(uid('act'), row.id, deviceId, domain, new Date(now).toISOString(), new Date(now).toISOString()).run()
    await audit(db, 'public', `license.${event}`, row.id, `device=${deviceId} domain=${domain ?? '-'}`, now)
  } else {
    await db.prepare(
      'UPDATE activations SET last_seen = ?, domain = COALESCE(?, domain) WHERE id = ?',
    ).bind(new Date(now).toISOString(), domain, existing.id).run()
  }

  const expiresSec = row.expires_at ? Math.floor(Date.parse(row.expires_at) / 1000) : null
  const graceUntilSec = Math.floor(now / 1000) + GRACE_DAYS * 86400
  const token = await signLicenseToken({
    license_id: row.id,
    plan: row.plan,
    expires_at: expiresSec,
    domain: row.bound_domain ?? domain,
    device_id: deviceId,
    iat: Math.floor(now / 1000),
    // Offline grace never extends past the license expiry itself.
    grace_until: expiresSec === null ? graceUntilSec : Math.min(graceUntilSec, expiresSec),
  }, env, db)
  if (!token) return { ok: false, httpStatus: 503, error: 'license-server-not-configured' }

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

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function publicRateLimited(request: Request, deps: LicenseDeps): Promise<boolean> {
  const cache = deps.cache === undefined
    ? (globalThis as { caches?: { default?: GateDeps['cache'] } }).caches?.default ?? null
    : deps.cache
  if (!cache) return false
  const now = (deps.now ?? Date.now)()
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const key = `https://kh-license.cache/rate/${ip}`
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

  const body = await readJson(request)
  const licenseKey = typeof body.licenseKey === 'string' ? body.licenseKey : ''
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
  if (!licenseKey || !deviceId) {
    return json({ ok: false, error: 'missing-fields', detail: 'licenseKey and deviceId are required.' }, 400, CORS_HEADERS)
  }

  const now = (deps.now ?? Date.now)()
  const event = new URL(request.url).pathname.endsWith('/activate') ? 'activate' : 'validate'
  try {
    const result = await validateLicense(resolveDb(env, deps)!, env, {
      licenseKey,
      deviceId,
      domain: typeof body.domain === 'string' ? body.domain : null,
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
  } catch {
    return json({ ok: false, error: 'license-server-error' }, 500, CORS_HEADERS)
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
  } catch {
    return json({ ok: false, error: 'license-server-error' }, 500, CORS_HEADERS)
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
  if (!result.ok) return json({ ok: false, error: 'unauthorized' }, 401)
  if (result.login.toLowerCase() !== ownerLogin(env)) {
    return json({ ok: false, error: 'owner-only', detail: 'License management is restricted to the owner.' }, 403)
  }
  return { login: result.login }
}

export async function handleAdminLicenses(
  request: Request, env: LicenseEnv, deps: LicenseDeps = {},
): Promise<Response> {
  const auth = await requireOwner(request, env, deps)
  if (auth instanceof Response) return auth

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
      const body = await readJson(request)
      const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : ''
      const projectName = typeof body.projectName === 'string' ? body.projectName.trim() : ''
      const plan = body.plan as LicensePlan
      if (!clientName || !projectName) return json({ ok: false, error: 'missing-fields', detail: 'clientName and projectName are required.' }, 400)
      if (!['trial', 'subscription', 'perpetual'].includes(plan)) return json({ ok: false, error: 'invalid-plan' }, 400)
      const issued = await issueLicense(db, {
        clientName,
        projectName,
        plan,
        durationDays: typeof body.durationDays === 'number' ? body.durationDays : null,
        maxActivations: typeof body.maxActivations === 'number' ? body.maxActivations : undefined,
        boundDomain: typeof body.boundDomain === 'string' ? body.boundDomain : null,
        notes: typeof body.notes === 'string' ? body.notes : '',
      }, auth.login, now)
      // Full key is returned exactly once, here. Only its hash is stored.
      return json({ ok: true, license: issued.license, key: issued.key }, 201)
    }

    if (id && request.method === 'DELETE' && !action) {
      const row = await db.prepare('SELECT id FROM licenses WHERE id = ?').bind(id).first()
      if (!row) return json({ ok: false, error: 'not-found' }, 404)
      await db.prepare('DELETE FROM activations WHERE license_id = ?').bind(id).run()
      await db.prepare('DELETE FROM licenses WHERE id = ?').bind(id).run()
      await audit(db, auth.login, 'license.deleted', id, '', now)
      return json({ ok: true }, 200)
    }

    if (id && request.method === 'POST' && action) {
      const row = await db.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first<LicenseRow>()
      if (!row) return json({ ok: false, error: 'not-found' }, 404)
      const body = await readJson(request)
      const nowIso = new Date(now).toISOString()

      if (action === 'revoke') {
        await db.prepare('UPDATE licenses SET status = ?, updated_at = ? WHERE id = ?').bind('revoked', nowIso, id).run()
        await audit(db, auth.login, 'license.revoked', id, typeof body.reason === 'string' ? body.reason : '', now)
      } else if (action === 'reactivate') {
        await db.prepare('UPDATE licenses SET status = ?, updated_at = ? WHERE id = ?').bind('active', nowIso, id).run()
        await audit(db, auth.login, 'license.reactivated', id, '', now)
      } else if (action === 'renew') {
        const days = Math.max(1, Math.min(3650, Math.floor(typeof body.days === 'number' ? body.days : 365)))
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
  } catch {
    return json({ ok: false, error: 'license-server-error' }, 500)
  }
}
