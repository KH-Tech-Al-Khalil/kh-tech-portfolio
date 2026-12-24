// Mocked-D1 tests for the KH-TECH License Manager API.
// Run: node test/license.test.mjs   (bundles functions/_lib/license.ts)
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const outfile = '/tmp/kh-license-bundle.mjs'
await build({
  entryPoints: [fileURLToPath(new URL('../functions/_lib/license.ts', import.meta.url))],
  bundle: true, format: 'esm', outfile, logLevel: 'silent',
})
const lic = await import(outfile)

/* ---------------- in-memory fake D1 ---------------- */
function fakeDb() {
  const licenses = new Map()
  const activations = []
  const audit = []
  const settings = new Map()
  const prepare = (sql) => {
    let binds = []
    const stmt = {
      bind: (...v) => { binds = v; return stmt },
      async run() {
        if (/^CREATE/.test(sql)) return {}
        if (sql.startsWith('INSERT INTO licenses')) {
          const [id, key_hash, key_prefix, client_name, project_name, plan, status,
            expires_at, max_activations, bound_domain, notes, created_at, updated_at] = binds
          licenses.set(id, { id, key_hash, key_prefix, client_name, project_name, plan, status, expires_at, max_activations, bound_domain, notes, created_at, updated_at })
          return {}
        }
        if (sql.startsWith('INSERT INTO activations')) {
          const [id, license_id, device_id, domain, first_seen, last_seen] = binds
          activations.push({ id, license_id, device_id, domain, first_seen, last_seen })
          return {}
        }
        if (sql.startsWith('INSERT OR IGNORE INTO settings')) {
          const [key, value, updated_at] = binds
          if (!settings.has(key)) settings.set(key, { key, value, updated_at })
          return {}
        }
        if (sql.startsWith('INSERT INTO audit_log')) {
          const [id, actor, event, license_id, detail, created_at] = binds
          audit.push({ id, actor, event, license_id, detail, created_at })
          return {}
        }
        if (sql.startsWith('UPDATE activations')) {
          const [last_seen, domain, id] = binds
          const a = activations.find((x) => x.id === id)
          if (a) { a.last_seen = last_seen; a.domain = domain ?? a.domain }
          return {}
        }
        if (sql.startsWith('UPDATE licenses SET status = ?, plan')) {
          const [status, plan, expires_at, updated_at, id] = binds
          Object.assign(licenses.get(id), { status, plan, expires_at, updated_at })
          return {}
        }
        if (sql.startsWith('UPDATE licenses SET status')) {
          const [status, updated_at, id] = binds
          Object.assign(licenses.get(id), { status, updated_at })
          return {}
        }
        if (sql.startsWith('DELETE FROM activations')) {
          for (let i = activations.length - 1; i >= 0; i--) if (activations[i].license_id === binds[0]) activations.splice(i, 1)
          return {}
        }
        if (sql.startsWith('DELETE FROM licenses')) { licenses.delete(binds[0]); return {} }
        throw new Error(`fakeDb run: unhandled SQL: ${sql}`)
      },
      async first() {
        if (sql.includes('FROM settings WHERE key')) return settings.get(binds[0]) ?? null
        if (sql.includes('FROM licenses WHERE key_hash')) {
          return [...licenses.values()].find((l) => l.key_hash === binds[0]) ?? null
        }
        if (sql.includes('COUNT(*) AS n FROM activations')) {
          return { n: activations.filter((a) => a.license_id === binds[0]).length }
        }
        if (sql.includes('FROM activations WHERE license_id = ? AND device_id')) {
          const a = activations.find((x) => x.license_id === binds[0] && x.device_id === binds[1])
          return a ? { id: a.id } : null
        }
        if (sql.includes('COUNT(a.id)')) { // single-license admin fetch
          const row = licenses.get(binds[0])
          return row ? withCounts(row) : null
        }
        if (sql.includes('FROM licenses WHERE id')) return licenses.get(binds[0]) ?? null
        throw new Error(`fakeDb first: unhandled SQL: ${sql}`)
      },
      async all() {
        if (sql.includes('COUNT(a.id)')) {
          return { results: [...licenses.values()].map(withCounts) }
        }
        throw new Error(`fakeDb all: unhandled SQL: ${sql}`)
      },
    }
    return stmt
  }
  const withCounts = (row) => {
    const mine = activations.filter((a) => a.license_id === row.id)
    return {
      ...row,
      activations_count: mine.length,
      last_seen_at: mine.length ? mine.map((a) => a.last_seen).sort().at(-1) : null,
    }
  }
  return { prepare, licenses, activations, audit, settings }
}

/* ---------------- fixtures ---------------- */
const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
const signingKey = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')
const publicKey = Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64')

const TOKENS = { 'pat-owner': 'khalilSarme', 'pat-member': 'EsmaeelDev' }
const mockFetch = async (url, init = {}) => {
  const u = new URL(url)
  const token = (init.headers?.Authorization ?? '').replace('Bearer ', '')
  const respond = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  if (u.hostname === 'raw.githubusercontent.com') return respond(404, {})
  if (u.pathname === '/user') return TOKENS[token] ? respond(200, { login: TOKENS[token] }) : respond(401, {})
  if (u.pathname === '/repos/khalilSarme/kh-tech-portfolio') {
    return TOKENS[token] ? respond(200, { permissions: { push: true } }) : respond(401, {})
  }
  return respond(404, {})
}

const db = fakeDb()
const env = {
  ALLOWED_LOGINS: 'khalilSarme,EsmaeelDev',
  GITHUB_REPO: 'khalilSarme/kh-tech-portfolio',
  DB: db,
  LICENSE_SIGNING_KEY: signingKey,
  LICENSE_PUBLIC_KEY: publicKey,
}
let now = Date.parse('2026-12-24T12:00:00Z')
const deps = { fetchFn: mockFetch, cache: null, now: () => now, waitUntil: (p) => p }
const ORIGIN = 'https://kh-tech-dashboard.pages.dev'
const adminReq = (path, method, token, body) => new Request(ORIGIN + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...(token ? { Cookie: `kh_auth=${token}` } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
})
const publicReq = (path, body) => new Request(ORIGIN + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

let passed = 0
const check = (name, cond) => { assert.ok(cond, name); passed++; console.log(`ok - ${name}`) }

/* 1. Admin auth: anonymous 401, member 403, owner ok */
{
  const anon = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'GET'), env, deps)
  check('admin anonymous -> 401', anon.status === 401)
  const member = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'GET', 'pat-member'), env, deps)
  check('admin member -> 403 owner-only', member.status === 403 && (await member.json()).error === 'owner-only')
}

/* 2. Issue trial -> key format, hash-only storage */
let trialKey, trialId
{
  const res = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'POST', 'pat-owner', {
    clientName: 'Acme', projectName: 'Acme site', plan: 'trial', maxActivations: 2, boundDomain: 'https://www.acme.com/',
  }), env, deps)
  check('issue -> 201', res.status === 201)
  const data = await res.json()
  trialKey = data.key
  trialId = data.license.id
  check('key format KHT-XXXX-XXXX-XXXX-XXXX', /^KHT-[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(trialKey))
  check('trial defaults to 14 days', Math.round((Date.parse(data.license.expiresAt) - now) / 86400000) === 14)
  check('domain normalized', data.license.boundDomain === 'acme.com')
  const stored = [...db.licenses.values()][0]
  check('plaintext key never stored', !JSON.stringify(stored).includes(trialKey) && stored.key_hash.length === 64)
  check('key prefix only', stored.key_prefix === trialKey.slice(0, 8))
}

/* 3. Activate + validate -> signed token verifies with public key */
{
  const res = await lic.handlePublicLicense(publicReq('/api/license/activate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'acme.com', product: 'acme-site',
  }), env, deps)
  check('activate -> 200', res.status === 200)
  const data = await res.json()
  check('validate payload ok/active/trial', data.ok && data.status === 'active' && data.plan === 'trial')
  const [payloadB64, sigB64] = data.token.split('.')
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString())
  check('token payload fields', payload.license_id === trialId && payload.device_id === 'browser-1' && payload.domain === 'acme.com')
  check('offline grace is 7 days from validation', payload.grace_until === payload.iat + 7 * 86400 && payload.grace_until <= payload.expires_at)
  const verifyKey = await crypto.subtle.importKey('spki', Buffer.from(publicKey, 'base64'), { name: 'Ed25519' }, false, ['verify'])
  const valid = await crypto.subtle.verify('Ed25519', verifyKey, Buffer.from(sigB64, 'base64url'), Buffer.from(payloadB64, 'base64url'))
  check('token signature verifies', valid)
  const again = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey.toLowerCase(), deviceId: 'browser-1', domain: 'www.acme.com',
  }), env, deps)
  check('heartbeat same device ok (key case-insensitive)', again.status === 200)
  check('no duplicate activation', db.activations.length === 1)
}

/* 4. Domain mismatch + activation limit + invalid key */
{
  const wrong = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-2', domain: 'evil.com',
  }), env, deps)
  check('domain mismatch -> 403', wrong.status === 403 && (await wrong.json()).error === 'domain-mismatch')
  await lic.handlePublicLicense(publicReq('/api/license/validate', { licenseKey: trialKey, deviceId: 'browser-2', domain: 'acme.com' }), env, deps)
  const third = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-3', domain: 'acme.com',
  }), env, deps)
  check('activation limit -> 403', third.status === 403 && (await third.json()).error === 'activation-limit')
  const bogus = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: 'KHT-0000-0000-0000-0000', deviceId: 'x', domain: 'acme.com',
  }), env, deps)
  check('invalid key -> 403 generic', bogus.status === 403 && (await bogus.json()).error === 'invalid-key')
}

/* 5. Revoke -> denied; reactivate -> ok; renew converts trial */
{
  await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${trialId}/revoke`, 'POST', 'pat-owner', {}), env, deps)
  const denied = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'acme.com',
  }), env, deps)
  check('revoked -> 403 revoked', denied.status === 403 && (await denied.json()).error === 'revoked')
  await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${trialId}/reactivate`, 'POST', 'pat-owner', {}), env, deps)
  const renewed = await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${trialId}/renew`, 'POST', 'pat-owner', { days: 365 }), env, deps)
  const renewedData = await renewed.json()
  check('renew converts trial to subscription', renewedData.license.plan === 'subscription' && renewedData.license.status === 'active')
  const ok = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'acme.com',
  }), env, deps)
  check('validate ok after renew', ok.status === 200)
}

/* 6. Expiry */
{
  const issued = await lic.issueLicense(db, { clientName: 'Beta', projectName: 'Beta app', plan: 'trial', durationDays: 14 }, 'khalilSarme', now)
  now += 15 * 86400000
  const res = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: issued.key, deviceId: 'dev-1',
  }), env, deps)
  check('expired trial -> 403 expired', res.status === 403 && (await res.json()).error === 'expired')
  const list = await (await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'GET', 'pat-owner'), env, deps)).json()
  check('list shows effective expired status', list.licenses.some((l) => l.id === issued.license.id && l.status === 'expired'))
  check('list includes activation counts', list.licenses.find((l) => l.id === trialId).activationsCount === 2)
  now -= 15 * 86400000
}

/* 7. Perpetual + delete + audit */
{
  const issued = await lic.issueLicense(db, { clientName: 'Gamma', projectName: 'Gamma tool', plan: 'perpetual' }, 'khalilSarme', now)
  check('perpetual has no expiry', issued.license.expiresAt === null)
  const del = await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${issued.license.id}`, 'DELETE', 'pat-owner'), env, deps)
  check('delete -> 200', del.status === 200)
  const res = await lic.handlePublicLicense(publicReq('/api/license/validate', { licenseKey: issued.key, deviceId: 'd' }), env, deps)
  check('deleted key -> invalid-key', (await res.json()).error === 'invalid-key')
  check('audit log recorded events', db.audit.some((a) => a.event === 'license.issued') && db.audit.some((a) => a.event === 'license.revoked'))
}

/* 8. Missing D1 -> clear 503; env keypair still overrides */
{
  const noDb = await lic.handlePublicLicense(publicReq('/api/license/validate', { licenseKey: trialKey, deviceId: 'x' }), { ...env, DB: undefined }, { ...deps, db: undefined })
  check('missing D1 binding -> 503 config', noDb.status === 503 && (await noDb.json()).error === 'license-server-not-configured')
  const noDbKey = await lic.handleLicensePublicKey(new Request(ORIGIN + '/api/license/public-key'), { ...env, DB: undefined, LICENSE_SIGNING_KEY: '', LICENSE_PUBLIC_KEY: '' }, { ...deps, db: undefined })
  check('public-key without D1 or env -> 503', noDbKey.status === 503)
  const envKey = await lic.handleLicensePublicKey(new Request(ORIGIN + '/api/license/public-key'), env, deps)
  const envKeyData = await envKey.json()
  check('env override serves env public key', envKey.status === 200 && envKeyData.public_key === publicKey)
  check('env override never leaks private key', !JSON.stringify(envKeyData).includes(signingKey))
  const preflight = await lic.handlePublicLicense(new Request(ORIGIN + '/api/license/validate', { method: 'OPTIONS' }), env, deps)
  check('CORS preflight -> 204', preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === '*')
}

/* 9. Auto-provisioned keypair: no env secret, stored in D1 settings */
{
  const autoDb = fakeDb()
  const autoEnv = { ALLOWED_LOGINS: env.ALLOWED_LOGINS, GITHUB_REPO: env.GITHUB_REPO, DB: autoDb }
  const autoDeps = { ...deps, db: autoDb }
  const issued = await lic.issueLicense(autoDb, { clientName: 'Delta', projectName: 'Delta site', plan: 'trial' }, 'khalilSarme', now)
  check('no keypair stored before first use', autoDb.settings.size === 0)
  const res = await lic.handlePublicLicense(publicReq('/api/license/activate', {
    licenseKey: issued.key, deviceId: 'dev-auto',
  }), autoEnv, autoDeps)
  check('validate works with no signing secret configured', res.status === 200)
  const data = await res.json()
  check('keypair auto-provisioned into settings', autoDb.settings.has('signing_keypair'))
  const storedPair = JSON.parse(autoDb.settings.get('signing_keypair').value)
  check('validate returns the provisioned public key', data.publicKey === storedPair.publicKey)
  check('private key absent from validate response', !JSON.stringify(data).includes(storedPair.privateKey))
  const [payloadB64, sigB64] = data.token.split('.')
  const verifyKey = await crypto.subtle.importKey('spki', Buffer.from(storedPair.publicKey, 'base64'), { name: 'Ed25519' }, false, ['verify'])
  check('token verifies with provisioned public key',
    await crypto.subtle.verify('Ed25519', verifyKey, Buffer.from(sigB64, 'base64url'), Buffer.from(payloadB64, 'base64url')))

  const keyRes = await lic.handleLicensePublicKey(new Request(ORIGIN + '/api/license/public-key'), autoEnv, autoDeps)
  const keyData = await keyRes.json()
  check('GET public-key -> { public_key }', keyRes.status === 200 && keyData.public_key === storedPair.publicKey)
  check('public-key endpoint never leaks private key', !JSON.stringify(keyData).includes(storedPair.privateKey))
  const keyAgain = await (await lic.handleLicensePublicKey(new Request(ORIGIN + '/api/license/public-key'), autoEnv, autoDeps)).json()
  check('public key stable across calls (no regeneration)', keyAgain.public_key === storedPair.publicKey)
  const wrongMethod = await lic.handleLicensePublicKey(publicReq('/api/license/public-key', {}), autoEnv, autoDeps)
  check('public-key POST -> 405', wrongMethod.status === 405)

  const list = await (await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'GET', 'pat-owner'), autoEnv, autoDeps)).json()
  check('admin list configured without secret + exposes public key only',
    list.configured === true && list.publicKey === storedPair.publicKey && !JSON.stringify(list).includes(storedPair.privateKey))
}

console.log(`\nAll ${passed} license checks passed.`)
