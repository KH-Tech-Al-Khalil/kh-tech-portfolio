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
const sdk = await import(new URL('../../../packages/license-sdk/kh-license.js', import.meta.url))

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
          // Atomic form: INSERT ... SELECT ... WHERE status/expiry/cap
          // ON CONFLICT (license_id, device_id) DO UPDATE last_seen.
          const [id, device_id, domain, first_seen, last_seen, license_id, nowIso] = binds
          const licRow = licenses.get(license_id)
          const mine = activations.filter((a) => a.license_id === license_id)
          const existingAct = mine.find((a) => a.device_id === device_id)
          const allowed = licRow && licRow.status === 'active'
            && (!licRow.expires_at || licRow.expires_at > nowIso)
            && (existingAct || mine.length < licRow.max_activations)
          if (!allowed) return { meta: { changes: 0 } }
          if (existingAct) {
            existingAct.last_seen = last_seen
            existingAct.domain = domain ?? existingAct.domain
          } else {
            activations.push({ id, license_id, device_id, domain, first_seen, last_seen })
          }
          return { meta: { changes: 1 } }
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
  if (u.pathname === '/repos/KH-Tech-Al-Khalil/kh-tech-portfolio') {
    return TOKENS[token] ? respond(200, { permissions: { push: true } }) : respond(401, {})
  }
  return respond(404, {})
}

const db = fakeDb()
const env = {
  ALLOWED_LOGINS: 'khalilSarme,EsmaeelDev',
  GITHUB_REPO: 'KH-Tech-Al-Khalil/kh-tech-portfolio',
  DB: db,
  LICENSE_SIGNING_KEY: signingKey,
  LICENSE_PUBLIC_KEY: publicKey,
}
let now = Date.parse('2026-12-24T12:00:00Z')
const deps = { fetchFn: mockFetch, cache: null, now: () => now, waitUntil: (p) => p }
const ORIGIN = 'https://kh-tech-dashboard.pages.dev'
const adminReq = (path, method, token, body, extraHeaders = {}) => new Request(ORIGIN + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...(token ? { Cookie: `__Host-kh_auth=${token}` } : {}), ...extraHeaders },
  ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
})
const publicReq = (path, body, extraHeaders = {}) => new Request(ORIGIN + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...extraHeaders },
  body: typeof body === 'string' ? body : JSON.stringify(body),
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


/* 10. Domain normalization + wildcard binding */
{
  check('normalize: URL + www + trailing dot + port',
    lic.normalizeDomain('https://www.Acme.com.:8443/path') === 'acme.com')
  check('normalize: punycode', lic.normalizeDomain('münchen.de') === 'xn--mnchen-3ya.de')
  check('normalize: localhost allowed', lic.normalizeDomain('http://localhost:5173') === 'localhost')
  check('normalize: invalid labels rejected',
    lic.parseDomain('-bad-.com').invalid && lic.parseDomain('bad_domain.com').invalid
    && lic.parseDomain('nodot').invalid && lic.parseDomain('a..com').invalid)
  check('normalize: empty is not invalid',
    lic.parseDomain('').domain === null && !lic.parseDomain('').invalid
    && lic.parseDomain(null).domain === null && !lic.parseDomain(null).invalid)
  check('wildcard: preserved for bound domains only',
    lic.normalizeDomain('*.Example.com', { allowWildcard: true }) === '*.example.com'
    && lic.parseDomain('*.example.com').invalid
    && lic.parseDomain('*.com', { allowWildcard: true }).invalid
    && lic.parseDomain('foo.*.example.com', { allowWildcard: true }).invalid)
  check('wildcard match: one label only',
    lic.domainMatches('*.example.com', 'app.example.com')
    && !lic.domainMatches('*.example.com', 'example.com')
    && !lic.domainMatches('*.example.com', 'a.b.example.com')
    && !lic.domainMatches('*.example.com', 'appexample.com'))

  const wild = await lic.issueLicense(db, {
    clientName: 'Wild', projectName: 'Wild app', plan: 'subscription', boundDomain: '*.wild.example.com',
  }, 'khalilSarme', now)
  const sub = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: wild.key, deviceId: 'w1', domain: 'app.wild.example.com',
  }), env, deps)
  check('wildcard bound: subdomain validates', sub.status === 200)
  const subData = await sub.json()
  const subPayload = JSON.parse(Buffer.from(subData.token.split('.')[0], 'base64url').toString())
  check('wildcard token claim is concrete subdomain', subPayload.domain === 'app.wild.example.com')
  const apex = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: wild.key, deviceId: 'w2', domain: 'wild.example.com',
  }), env, deps)
  check('wildcard bound: apex mismatch', apex.status === 403 && (await apex.json()).error === 'domain-mismatch')

  const badBound = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'POST', 'pat-owner', {
    clientName: 'Bad', projectName: 'Bad', plan: 'trial', boundDomain: 'not a domain!',
  }), env, deps)
  check('invalid bound domain -> 400, never silently unbound',
    badBound.status === 400 && (await badBound.json()).error === 'invalid-domain')
}

/* 11. Origin header domain overrides body domain */
{
  const spoof = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'acme.com',
  }, { Origin: 'https://evil.com' }), env, deps)
  check('Origin mismatch beats body domain -> domain-mismatch',
    spoof.status === 403 && (await spoof.json()).error === 'domain-mismatch')
  const honest = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'evil.com',
  }, { Origin: 'https://www.acme.com' }), env, deps)
  check('Origin match wins over wrong body domain', honest.status === 200)
  const noOrigin = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'acme.com',
  }), env, deps)
  check('no Origin (curl) still uses body domain', noOrigin.status === 200)
  const badOrigin = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'acme.com',
  }, { Origin: 'null' }), env, deps)
  check('unparseable Origin -> 400', badOrigin.status === 400)
}

/* 12. Body/field caps + invalid keys write no audit row */
{
  const auditBefore = db.audit.length
  const bogus = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: 'KHT-1111-1111-1111-1111', deviceId: 'x', domain: 'acme.com',
  }), env, deps)
  check('invalid key still 403', bogus.status === 403)
  check('invalid key writes no audit row', db.audit.length === auditBefore)

  const big = await lic.handlePublicLicense(publicReq('/api/license/validate',
    JSON.stringify({ licenseKey: trialKey, deviceId: 'browser-1', pad: 'x'.repeat(5000) })), env, deps)
  check('oversized body -> 413', big.status === 413 && (await big.json()).error === 'body-too-large')
  const longKey = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: 'K'.repeat(200), deviceId: 'browser-1',
  }), env, deps)
  check('overlong licenseKey -> 400', longKey.status === 400 && (await longKey.json()).error === 'field-too-long')
  const longDevice = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'd'.repeat(201),
  }), env, deps)
  check('overlong deviceId -> 400', longDevice.status === 400)
  const badDomain = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: trialKey, deviceId: 'browser-1', domain: 'bad_domain!',
  }), env, deps)
  check('invalid body domain -> 400', badDomain.status === 400 && (await badDomain.json()).error === 'invalid-domain')
}

/* 13. Atomic activation: concurrent devices cannot exceed the cap, no 500 */
{
  const one = await lic.issueLicense(db, {
    clientName: 'Race', projectName: 'Race app', plan: 'trial', maxActivations: 1,
  }, 'khalilSarme', now)
  const results = await Promise.all(['race-1', 'race-2', 'race-3'].map((deviceId) =>
    lic.handlePublicLicense(publicReq('/api/license/activate', { licenseKey: one.key, deviceId }), env, deps)))
  const statuses = results.map((r) => r.status).sort()
  check('concurrent activations: exactly one wins, rest 403 (no 500)',
    JSON.stringify(statuses) === JSON.stringify([200, 403, 403]))
  check('activation count never exceeds cap',
    db.activations.filter((a) => a.license_id === one.license.id).length === 1)
  const winner = db.activations.find((a) => a.license_id === one.license.id).device_id
  const sameDevice = await Promise.all([1, 2].map(() =>
    lic.handlePublicLicense(publicReq('/api/license/validate', { licenseKey: one.key, deviceId: winner }), env, deps)))
  check('concurrent same-device heartbeat: both ok, one row',
    sameDevice.every((r) => r.status === 200)
    && db.activations.filter((a) => a.license_id === one.license.id).length === 1)
}

/* 14. Admin: CSRF origin check, NaN guards, audit snapshots */
{
  const crossOrigin = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'POST', 'pat-owner', {
    clientName: 'CSRF', projectName: 'CSRF', plan: 'trial',
  }, { Origin: 'https://evil.example.com' }), env, deps)
  check('admin mutation cross-origin -> 403', crossOrigin.status === 403
    && (await crossOrigin.json()).error === 'cross-origin-forbidden')
  const crossSite = await lic.handleAdminLicenses(
    adminReq(`/api/admin/licenses/${trialId}/revoke`, 'POST', 'pat-owner', {}, { 'Sec-Fetch-Site': 'cross-site' }), env, deps)
  check('admin mutation Sec-Fetch-Site cross-site -> 403', crossSite.status === 403)
  const sameOrigin = await lic.handleAdminLicenses(
    adminReq(`/api/admin/licenses/${trialId}/reactivate`, 'POST', 'pat-owner', {},
      { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin' }), env, deps)
  check('admin mutation same-origin ok', sameOrigin.status === 200)

  for (const [field, body] of [
    ['durationDays', { clientName: 'N', projectName: 'N', plan: 'trial', durationDays: 'abc' }],
    ['maxActivations', { clientName: 'N', projectName: 'N', plan: 'trial', maxActivations: 'many' }],
  ]) {
    const res = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'POST', 'pat-owner', body), env, deps)
    check(`admin issue non-numeric ${field} -> 400`, res.status === 400)
  }
  const badRenew = await lic.handleAdminLicenses(
    adminReq(`/api/admin/licenses/${trialId}/renew`, 'POST', 'pat-owner', { days: 'forever' }), env, deps)
  check('admin renew non-numeric days -> 400', badRenew.status === 400)
  let nanThrew = false
  try {
    await lic.issueLicense(db, { clientName: 'N', projectName: 'N', plan: 'trial', durationDays: NaN }, 'khalilSarme', now)
  } catch (e) { nanThrew = e instanceof RangeError }
  check('issueLicense NaN duration throws', nanThrew)
  try {
    await lic.issueLicense(db, { clientName: 'N', projectName: 'N', plan: 'trial', maxActivations: Infinity }, 'khalilSarme', now)
    nanThrew = false
  } catch (e) { nanThrew = e instanceof RangeError }
  check('issueLicense Infinity maxActivations throws', nanThrew)

  const snap = await lic.issueLicense(db, {
    clientName: 'Snap Co', projectName: 'Snap App', plan: 'trial',
  }, 'khalilSarme', now)
  await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${snap.license.id}/revoke`, 'POST', 'pat-owner',
    { reason: 'non-payment' }), env, deps)
  const revokeAudit = db.audit.find((a) => a.event === 'license.revoked' && a.license_id === snap.license.id)
  check('revoke audit snapshots client/project/prefix + reason',
    revokeAudit && revokeAudit.detail.includes('Snap Co') && revokeAudit.detail.includes('Snap App')
    && revokeAudit.detail.includes(snap.key.slice(0, 8)) && revokeAudit.detail.includes('non-payment'))
  await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${snap.license.id}`, 'DELETE', 'pat-owner'), env, deps)
  const deleteAudit = db.audit.find((a) => a.event === 'license.deleted' && a.license_id === snap.license.id)
  check('delete audit snapshots client/project/prefix',
    deleteAudit && deleteAudit.detail.includes('Snap Co') && deleteAudit.detail.includes('Snap App')
    && deleteAudit.detail.includes(snap.key.slice(0, 8)))
}

/* 15. Malformed stored keypair -> loud 503, no divergent regeneration */
{
  const badDb = fakeDb()
  badDb.settings.set('signing_keypair', { key: 'signing_keypair', value: '{"privateKey":123}', updated_at: '' })
  const badEnv = { ALLOWED_LOGINS: env.ALLOWED_LOGINS, GITHUB_REPO: env.GITHUB_REPO, DB: badDb }
  const badDeps = { ...deps, db: badDb }
  const issued = await lic.issueLicense(badDb, { clientName: 'BadKey', projectName: 'BadKey', plan: 'trial' }, 'khalilSarme', now)
  const res = await lic.handlePublicLicense(publicReq('/api/license/validate', {
    licenseKey: issued.key, deviceId: 'd1',
  }), badEnv, badDeps)
  check('malformed settings keypair -> 503', res.status === 503
    && (await res.json()).error === 'license-server-not-configured')
  check('malformed keypair not overwritten with a divergent pair',
    badDb.settings.get('signing_keypair').value === '{"privateKey":123}')
  const keyRes = await lic.handleLicensePublicKey(new Request(ORIGIN + '/api/license/public-key'), badEnv, badDeps)
  check('public-key with malformed keypair -> 503', keyRes.status === 503)
  const listRes = await lic.handleAdminLicenses(adminReq('/api/admin/licenses', 'GET', 'pat-owner'), badEnv, badDeps)
  check('admin list with malformed keypair -> 503', listRes.status === 503)
}

/* 15b. Audit regressions: malformed JSON, reactivate-expired, no
 * activation consumed when signing is misconfigured */
{
  const badJson = await lic.handlePublicLicense(publicReq('/api/license/validate', '{not json'), env, deps)
  check('malformed JSON -> 400 invalid-json', badJson.status === 400
    && (await badJson.json()).error === 'invalid-json')

  const expDb = fakeDb()
  const expEnv = { ...env, DB: expDb }
  const expDeps = { ...deps, db: expDb }
  const issued = await lic.issueLicense(expDb, { clientName: 'Old', projectName: 'Old', plan: 'trial', durationDays: 1 }, 'khalilSarme', now)
  await lic.handleAdminLicenses(adminReq(`/api/admin/licenses/${issued.license.id}/revoke`, 'POST', 'pat-owner', {}), expEnv, expDeps)
  const laterDeps = { ...expDeps, now: () => now + 2 * 86400000 }
  const reactivate = await lic.handleAdminLicenses(
    adminReq(`/api/admin/licenses/${issued.license.id}/reactivate`, 'POST', 'pat-owner', {}), expEnv, laterDeps)
  check('reactivate expired -> 409 with renew guidance', reactivate.status === 409
    && (await reactivate.json()).error === 'license-expired')

  const badDb2 = fakeDb()
  badDb2.settings.set('signing_keypair', { key: 'signing_keypair', value: '{"privateKey":123}', updated_at: '' })
  const badEnv2 = { ALLOWED_LOGINS: env.ALLOWED_LOGINS, GITHUB_REPO: env.GITHUB_REPO, DB: badDb2 }
  const issued2 = await lic.issueLicense(badDb2, { clientName: 'NoSign', projectName: 'NoSign', plan: 'trial' }, 'khalilSarme', now)
  const res2 = await lic.handlePublicLicense(publicReq('/api/license/activate', {
    licenseKey: issued2.key, deviceId: 'd1',
  }), badEnv2, { ...deps, db: badDb2 })
  check('signing failure -> 503 without consuming an activation',
    res2.status === 503 && badDb2.activations.length === 0)
}

/* 16. SDK: verified-token evaluation (tamper, placeholder, claims, clock) */
{
  const nowSec = Math.floor(now / 1000)
  const payload = {
    license_id: 'lic_test', plan: 'trial', expires_at: nowSec + 14 * 86400,
    domain: 'acme.com', device_id: 'browser-1', iat: nowSec, grace_until: nowSec + 7 * 86400,
  }
  const sign = async (p) => {
    const bytes = new TextEncoder().encode(JSON.stringify(p))
    const sig = await crypto.subtle.sign('Ed25519', pair.privateKey, bytes)
    return `${Buffer.from(bytes).toString('base64url')}.${Buffer.from(sig).toString('base64url')}`
  }
  const good = await sign(payload)
  const okEval = await sdk.evaluateVerifiedToken(good, publicKey, now,
    { expectedDomain: 'www.acme.com', expectedDeviceId: 'browser-1' })
  check('SDK verified token unlocks', okEval.active && okEval.reason === 'ok')

  // Tampered cached token: payload edited to extend grace, old signature.
  const [payloadB64, sigB64] = good.split('.')
  const tamperedPayload = { ...JSON.parse(Buffer.from(payloadB64, 'base64url').toString()), grace_until: nowSec + 3650 * 86400, expires_at: null }
  const tampered = `${Buffer.from(JSON.stringify(tamperedPayload)).toString('base64url')}.${sigB64}`
  const tamperEval = await sdk.evaluateVerifiedToken(tampered, publicKey, now, {})
  check('SDK tampered cached token does not unlock', !tamperEval.active && tamperEval.reason === 'invalid-token')

  const placeholderEval = await sdk.evaluateVerifiedToken(good, 'REPLACE_WITH_BASE64_SPKI_ED25519_PUBLIC_KEY', now, {})
  check('SDK placeholder public key fails closed (config-error)',
    !placeholderEval.active && placeholderEval.reason === 'config-error')
  const missingKeyEval = await sdk.evaluateVerifiedToken(good, undefined, now, {})
  check('SDK missing public key fails closed (config-error)',
    !missingKeyEval.active && missingKeyEval.reason === 'config-error')
  check('SDK verifyTokenSignature placeholder -> false',
    (await sdk.verifyTokenSignature(good, 'REPLACE_ME')) === false)

  for (const field of ['license_id', 'iat', 'grace_until']) {
    const incomplete = { ...payload }
    delete incomplete[field]
    const evald = await sdk.evaluateVerifiedToken(await sign(incomplete), publicKey, now, {})
    check(`SDK token missing ${field} rejected`, !evald.active && evald.reason === 'invalid-token')
  }

  // Grace comes from the signed claim only: a recent lastOkAt must not extend it.
  const gracePast = sdk.evaluateToken(
    { ...payload, grace_until: nowSec - 3600 }, now, { lastOkAtMs: now, graceDays: 7 })
  check('SDK lastOkAt does not extend signed grace', !gracePast.active && gracePast.reason === 'grace-expired')
  const graceCapped = sdk.evaluateToken(
    { ...payload, expires_at: nowSec + 86400, grace_until: nowSec + 30 * 86400 }, now, {})
  check('SDK grace capped at expiry', graceCapped.graceUntilMs === (nowSec + 86400) * 1000)

  const wrongDomain = await sdk.evaluateVerifiedToken(good, publicKey, now, { expectedDomain: 'evil.com' })
  check('SDK domain claim mismatch locks', !wrongDomain.active && wrongDomain.reason === 'domain-mismatch')
  const wrongDevice = await sdk.evaluateVerifiedToken(good, publicKey, now, { expectedDeviceId: 'other-device' })
  check('SDK device claim mismatch locks', !wrongDevice.active && wrongDevice.reason === 'device-mismatch')

  const rolledBack = await sdk.evaluateVerifiedToken(good, publicKey, now,
    { maxSeenAtMs: now + 3 * 86400000 })
  check('SDK large clock rollback locks', !rolledBack.active && rolledBack.reason === 'clock-rollback')
  const smallDrift = await sdk.evaluateVerifiedToken(good, publicKey, now,
    { maxSeenAtMs: now + 3600000 })
  check('SDK small clock drift still unlocks', smallDrift.active)

  check('SDK https apiUrl required except localhost',
    sdk.isSecureApiUrl('https://kh-tech-dashboard.pages.dev/api/license')
    && !sdk.isSecureApiUrl('http://kh-tech-dashboard.pages.dev/api/license')
    && sdk.isSecureApiUrl('http://localhost:8788/api/license')
    && sdk.isSecureApiUrl('http://127.0.0.1:8788/api/license')
    && !sdk.isSecureApiUrl('not a url'))
}

console.log(`\nAll ${passed} license checks passed.`)
