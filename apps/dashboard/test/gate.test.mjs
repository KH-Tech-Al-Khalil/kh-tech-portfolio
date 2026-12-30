// Mocked-fetch tests for the Cloudflare Pages login gate.
// Run: node test/gate.test.mjs   (bundles functions/_lib/gate.ts with esbuild)
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const outfile = '/tmp/kh-gate-bundle.mjs'
await build({
  entryPoints: [fileURLToPath(new URL('../functions/_lib/gate.ts', import.meta.url))],
  bundle: true, format: 'esm', outfile, logLevel: 'silent',
})
const gate = await import(outfile)

const env = { ALLOWED_LOGINS: 'khalilSarme,EsmaeelDev', GITHUB_REPO: 'KH-Tech-Al-Khalil/kh-tech-portfolio' }
const ORIGIN = 'https://kh-tech-dashboard.pages.dev'

// Fake Cache API: stores response bodies by key.
function fakeCache() {
  const store = new Map()
  return {
    store,
    async match(key) {
      const hit = store.get(String(key))
      return hit ? new Response(hit.body, { headers: hit.headers }) : undefined
    },
    async put(key, response) {
      store.set(String(key), { body: await response.text(), headers: Object.fromEntries(response.headers) })
    },
    async delete(key) { return store.delete(String(key)) },
  }
}

// Mock GitHub: token -> login / repo permissions.
const TOKENS = {
  'pat-khalil': { login: 'khalilSarme', push: true },
  'pat-esmaeel': { login: 'esmaeeldev', push: true }, // case differs from allowlist on purpose
  'pat-outsider': { login: 'someone-else', push: true },
  'pat-readonly': { login: 'EsmaeelDev', push: false },
  'pat-unscoped': { login: 'khalilSarme', repoStatus: 404 },
  'pat-mobile': { login: 'mobile-dev', push: true },
  'pat-ratelimited': { login: 'khalilSarme', repoStatus: 403, repoHeaders: { 'x-ratelimit-remaining': '0' } },
}
// Owner-managed allowlist.json served from raw.githubusercontent.com.
// null = 404 (not committed yet), 'fail' = network error, array = logins.
let repoAllowlist = null
let githubCalls = []
const mockFetch = async (url, init = {}) => {
  const u = new URL(url)
  const token = (init.headers?.Authorization ?? '').replace('Bearer ', '')
  githubCalls.push({ host: u.hostname, path: u.pathname, token, hasSignal: !!init.signal })
  if (u.hostname === 'raw.githubusercontent.com') {
    if (repoAllowlist === 'fail') throw new Error('network down')
    if (!repoAllowlist) return new Response('404: Not Found', { status: 404 })
    return new Response(JSON.stringify({ logins: repoAllowlist }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })
  }
  const record = TOKENS[token]
  const respond = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  if (u.pathname === '/user') {
    if (!record) return respond(401, { message: 'Bad credentials' })
    return respond(200, { login: record.login })
  }
  if (u.pathname === '/repos/KH-Tech-Al-Khalil/kh-tech-portfolio') {
    if (!record) return respond(401, { message: 'Bad credentials' })
    if (record.repoStatus) return new Response(JSON.stringify({ message: 'Forbidden' }), {
      status: record.repoStatus, headers: { 'Content-Type': 'application/json', ...(record.repoHeaders ?? {}) },
    })
    return respond(200, { permissions: { push: record.push, pull: true } })
  }
  return respond(404, { message: 'Not Found' })
}

const deps = (cache, now) => ({ fetchFn: mockFetch, cache, waitUntil: (p) => p, ...(now ? { now } : {}) })
const next = async () => new Response('dashboard', { status: 200 })
const nav = (path, cookie) => new Request(ORIGIN + path, {
  headers: { Accept: 'text/html', ...(cookie ? { Cookie: cookie } : {}) },
})
const asset = (path, cookie) => new Request(ORIGIN + path, {
  headers: { Accept: '*/*', ...(cookie ? { Cookie: cookie } : {}) },
})
const loginJson = (token, ip = '1.2.3.4') => new Request(ORIGIN + '/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'cf-connecting-ip': ip },
  body: JSON.stringify({ token }),
})

// 1) unauthenticated navigation -> redirect to /login; asset -> 401
{
  const cache = fakeCache()
  const res = await gate.handleMiddleware(nav('/'), env, next, deps(cache))
  assert.equal(res.status, 302)
  assert.equal(res.headers.get('location'), '/login')
  const res2 = await gate.handleMiddleware(asset('/assets/index-abc.js'), env, next, deps(cache))
  assert.equal(res2.status, 401)
  // public paths pass through untouched
  for (const p of ['/login', '/auth/login', '/manifest.webmanifest', '/icons/icon-1024.png']) {
    const r = await gate.handleMiddleware(asset(p), env, next, deps(cache))
    assert.equal(r.status, 200, p)
  }
  console.log('ok 1 unauthenticated redirect / 401 / public paths')
}

// 2) bad token -> 401, no cookie set
{
  const res = await gate.handleLogin(loginJson('pat-nope'), env, deps(fakeCache()))
  assert.equal(res.status, 401)
  assert.equal(res.headers.get('set-cookie'), null)
  assert.equal((await res.json()).error, 'invalid-token')
  console.log('ok 2 bad token 401')
}

// 3) valid token but not allowlisted -> 403; allowlisted but no push -> 403; unscoped -> 403
{
  const cache = fakeCache()
  let res = await gate.handleLogin(loginJson('pat-outsider'), env, deps(cache))
  assert.equal(res.status, 403)
  assert.equal((await res.json()).error, 'not-allowlisted')
  res = await gate.handleLogin(loginJson('pat-readonly'), env, deps(cache))
  assert.equal(res.status, 403)
  assert.equal((await res.json()).error, 'no-repo-access')
  res = await gate.handleLogin(loginJson('pat-unscoped'), env, deps(cache))
  assert.equal(res.status, 403)
  assert.equal((await res.json()).error, 'no-repo-access')
  // Browser form posts keep the two 403 causes distinct in the redirect,
  // so the login page can say exactly what to fix.
  const loginForm = (token) => {
    const form = new FormData()
    form.set('token', token)
    return new Request(ORIGIN + '/auth/login', { method: 'POST', body: form })
  }
  res = await gate.handleLogin(loginForm('pat-outsider'), env, deps(cache))
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/login?error=not-allowlisted')
  res = await gate.handleLogin(loginForm('pat-readonly'), env, deps(cache))
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/login?error=no-repo-access')
  console.log('ok 3 non-allowlist / no-push / unscoped 403')
}

// 4) allowlisted + push -> cookie set (HttpOnly, Secure, SameSite=Strict, 30d), token not in body
{
  const cache = fakeCache()
  const res = await gate.handleLogin(loginJson('pat-esmaeel'), env, deps(cache))
  assert.equal(res.status, 200)
  const cookie = res.headers.get('set-cookie')
  assert.match(cookie, /^__Host-kh_auth=pat-esmaeel;/)
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /Secure/)
  assert.match(cookie, /SameSite=Strict/)
  assert.match(cookie, /Max-Age=2592000/)
  const body = await res.text()
  assert.ok(!body.includes('pat-esmaeel'), 'token must not appear in body')
  assert.equal(JSON.parse(body).login, 'esmaeeldev')

  // form post variant -> 303 to / with cookie
  const form = new FormData()
  form.set('token', 'pat-khalil')
  const res2 = await gate.handleLogin(new Request(ORIGIN + '/auth/login', { method: 'POST', body: form }), env, deps(cache))
  assert.equal(res2.status, 303)
  assert.equal(res2.headers.get('location'), '/')
  assert.match(res2.headers.get('set-cookie'), /^__Host-kh_auth=pat-khalil;/)
  console.log('ok 4 login success sets cookie')
}

// 5) middleware with valid cookie passes; validation cached (no GitHub calls on 2nd request)
{
  const cache = fakeCache()
  githubCalls = []
  const cookie = '__Host-kh_auth=pat-khalil'
  const apiCalls = () => githubCalls.filter((c) => c.host === 'api.github.com').length
  let res = await gate.handleMiddleware(nav('/', cookie), env, next, deps(cache))
  assert.equal(res.status, 200)
  assert.equal(apiCalls(), 2) // /user + /repos (allowlist.json 404 -> env fallback)
  res = await gate.handleMiddleware(asset('/assets/index-abc.js', cookie), env, next, deps(cache))
  assert.equal(res.status, 200)
  assert.equal(apiCalls(), 2, 'second request must use the validation cache')
  // cached entry stores login only, never the token
  for (const [key, value] of cache.store) {
    assert.ok(!key.includes('pat-khalil') && !value.body.includes('pat-khalil'))
  }
  // removing a member from the allowlist takes effect despite warm cache
  // (the owner himself is always allowed — fail-safe, see test 12)
  res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-esmaeel'), env, next, deps(cache))
  assert.equal(res.status, 200)
  res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-esmaeel'), { ...env, ALLOWED_LOGINS: 'khalilSarme' }, next, deps(cache))
  assert.equal(res.status, 302)
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/)
  console.log('ok 5 cached validation + allowlist removal')
}

// 6) invalid cookie -> redirect + cookie cleared
{
  const res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-nope'), env, next, deps(fakeCache()))
  assert.equal(res.status, 302)
  assert.match(res.headers.get('set-cookie'), /^__Host-kh_auth=;.*Max-Age=0/)
  console.log('ok 6 invalid cookie cleared')
}

// 7) logout clears cookie and drops cached validation
{
  const cache = fakeCache()
  await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-khalil'), env, next, deps(cache))
  assert.equal(cache.store.size, 1)
  const res = await gate.handleLogout(new Request(ORIGIN + '/auth/logout', {
    method: 'POST', headers: { Accept: 'application/json', Cookie: '__Host-kh_auth=pat-khalil' },
  }), env, deps(cache))
  assert.equal(res.status, 200)
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal(cache.store.size, 0)
  console.log('ok 7 logout clears cookie + cache')
}

// 8) rate limit: 11th attempt from same IP -> 429
{
  const cache = fakeCache()
  let res
  for (let i = 0; i < 11; i++) res = await gate.handleLogin(loginJson('pat-nope', '9.9.9.9'), env, deps(cache))
  assert.equal(res.status, 429)
  // a different IP is unaffected
  res = await gate.handleLogin(loginJson('pat-khalil', '8.8.8.8'), env, deps(cache))
  assert.equal(res.status, 200)
  console.log('ok 8 rate limit')
}

// 9) login page: English only, self-contained, error message, no-store
{
  const res = gate.loginPage(new Request(ORIGIN + '/login?error=invalid'))
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const html = await res.text()
  assert.match(html, /KH-/)
  assert.match(html, /Sign in/)
  assert.ok(!/[\u0600-\u06FF]/.test(html), 'no Arabic text on login page')
  assert.match(html, /not accepted by GitHub/)
  assert.match(html, /action="\/auth\/login"/)
  // The two 403 causes get separate, actionable messages (never combined).
  const notAllowlisted = await gate.loginPage(new Request(ORIGIN + '/login?error=not-allowlisted')).text()
  assert.match(notAllowlisted, /This GitHub account is not on the KH-TECH team list\./)
  assert.ok(!notAllowlisted.includes('no write access'), 'allowlist message must not mention repo access')
  const noRepoAccess = await gate.loginPage(new Request(ORIGIN + '/login?error=no-repo-access')).text()
  assert.match(noRepoAccess, /This token has no write access to KH-Tech-Al-Khalil\/kh-tech-portfolio\./)
  assert.match(noRepoAccess, /Repository access must be Only select repositories with kh-tech-portfolio selected/)
  assert.match(noRepoAccess, /Repository permissions Contents = Read and write \(plus Pull requests = Read and write\)\./)
  assert.ok(!noRepoAccess.includes('not on the KH-TECH team list'), 'repo-access message must not mention the team list')
  assert.ok(!/src="https?:/.test(html), 'no external assets')
  console.log('ok 9 login page')
}

// 10) repo allowlist.json grants a member not in env (owner-managed list)
{
  repoAllowlist = ['khalilSarme', 'Mobile-Dev']
  const envOwnerOnly = { ALLOWED_LOGINS: 'khalilSarme', GITHUB_REPO: env.GITHUB_REPO }
  const cache = fakeCache()
  const res = await gate.handleLogin(loginJson('pat-mobile'), envOwnerOnly, deps(cache))
  assert.equal(res.status, 200)
  assert.equal((await res.json()).login, 'mobile-dev')
  // allowlist was fetched from raw.githubusercontent.com and cached
  assert.ok(githubCalls.some((c) => c.host === 'raw.githubusercontent.com' && c.path.endsWith('/main/allowlist.json')))
  console.log('ok 10 repo allowlist.json grants member')
}

// 11) removal from allowlist.json denies after the ~60s allowlist cache expires
{
  const envOwnerOnly = { ALLOWED_LOGINS: 'khalilSarme', GITHUB_REPO: env.GITHUB_REPO }
  const cache = fakeCache()
  let nowMs = 1_000_000
  const now = () => nowMs
  repoAllowlist = ['khalilSarme', 'mobile-dev']
  let res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-mobile'), envOwnerOnly, next, deps(cache, now))
  assert.equal(res.status, 200)
  // Owner removes the member; within the cache window the old list still applies…
  repoAllowlist = ['khalilSarme']
  res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-mobile'), envOwnerOnly, next, deps(cache, now))
  assert.equal(res.status, 200)
  // …and after ~60s the gate re-fetches and denies, despite warm validation cache.
  nowMs += 61_000
  res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-mobile'), envOwnerOnly, next, deps(cache, now))
  assert.equal(res.status, 302)
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/)
  console.log('ok 11 allowlist removal effective after cache expiry')
}

// 12) allowlist fetch failure falls back to env + owner (never lock Khalil out)
{
  repoAllowlist = 'fail'
  // env member still gets in
  let res = await gate.handleLogin(loginJson('pat-esmaeel'), env, deps(fakeCache()))
  assert.equal(res.status, 200)
  // owner gets in even if env list is wrong/empty of him
  res = await gate.handleLogin(loginJson('pat-khalil'), { ALLOWED_LOGINS: 'someone-else', GITHUB_REPO: env.GITHUB_REPO }, deps(fakeCache()))
  assert.equal(res.status, 200)
  // a member only in the (unreachable) repo list is denied, not let in
  res = await gate.handleLogin(loginJson('pat-mobile'), { ALLOWED_LOGINS: 'khalilSarme', GITHUB_REPO: env.GITHUB_REPO }, deps(fakeCache()))
  assert.equal(res.status, 403)
  repoAllowlist = null
  console.log('ok 12 fetch failure falls back to env + owner')
}

// 13) public paths: exact icons/license endpoints only; encoding rejected
{
  for (const p of ['/login', '/auth/login', '/auth/logout', '/manifest.webmanifest', '/favicon.ico',
    '/icons/icon-1024.png', '/icons/maskable-1024.png', '/icons/apple-touch-icon.png',
    '/api/license/activate', '/api/license/validate', '/api/license/public-key', '/api/contact']) {
    assert.equal(gate.isPublicPath(p), true, p)
  }
  for (const p of ['/icons/', '/icons/evil.png', '/icons/icon-1024.png/extra', '/icons/../index.html',
    '/api/license/', '/api/license/admin', '/api/license/activate/extra', '/api/admin/licenses', '/api/contact/extra', '/api/contactx',
    '/auth/evil', '/login/extra', '/%2e%2e/index.html', '/icons/%69con-1024.png',
    '/icons\\icon-1024.png', '/api/license/%61ctivate', '/manifest.webmanifest%00', '/INDEX.HTML', '/']) {
    assert.equal(gate.isPublicPath(p), false, p)
  }
  // unauthenticated unknown icon/api paths never get the shell
  const cache = fakeCache()
  for (const p of ['/icons/evil.png', '/api/license/nope', '/api/admin/licenses']) {
    const r = await gate.handleMiddleware(asset(p), env, next, deps(cache))
    assert.equal(r.status, 401, p)
  }
  console.log('ok 13 exact public paths + encoding rejected')
}

// 14) cookie name is __Host- prefixed; old kh_auth cookie no longer works
{
  assert.equal(gate.COOKIE_NAME, '__Host-kh_auth')
  const res = await gate.handleMiddleware(nav('/', 'kh_auth=pat-khalil'), env, next, deps(fakeCache()))
  assert.equal(res.status, 302)
  console.log('ok 14 __Host- cookie name')
}

// 15) rate limit counts FAILED logins only; x-forwarded-for cannot bypass
{
  const cache = fakeCache()
  // 15 successful logins from one IP: never rate-limited
  for (let i = 0; i < 15; i++) {
    const r = await gate.handleLogin(loginJson('pat-khalil', '5.5.5.5'), env, deps(cache))
    assert.equal(r.status, 200, `success ${i}`)
  }
  // failures with spoofed, rotating x-forwarded-for (no cf-connecting-ip
  // variation: same cf IP) still hit the limit on the 11th attempt
  let res
  for (let i = 0; i < 11; i++) {
    res = await gate.handleLogin(new Request(ORIGIN + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'cf-connecting-ip': '6.6.6.6', 'x-forwarded-for': `10.0.0.${i}` },
      body: JSON.stringify({ token: 'pat-nope' }),
    }), env, deps(cache))
  }
  assert.equal(res.status, 429)
  console.log('ok 15 failures-only rate limit, xff ignored')
}

// 16) Login has no origin check (token in body is the credential;
// mobile webviews/PWAs may send cross-site/mismatched Origin).
// Logout (cookie-authenticated) keeps the origin check.
{
  const cache = fakeCache()
  const post = (path, headers) => new Request(ORIGIN + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify({ token: 'pat-khalil' }),
  })
  let res = await gate.handleLogin(post('/auth/login', { Origin: 'https://evil.example' }), env, deps(cache))
  assert.equal(res.status, 200, 'login with mismatched Origin + valid token succeeds')
  res = await gate.handleLogin(post('/auth/login', { 'Sec-Fetch-Site': 'cross-site' }), env, deps(cache))
  assert.equal(res.status, 200, 'cross-site login with valid token succeeds')
  res = await gate.handleLogin(post('/auth/login', { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin' }), env, deps(cache))
  assert.equal(res.status, 200)
  res = await gate.handleLogout(post('/auth/logout', { Origin: 'https://evil.example' }), env, deps(cache))
  assert.equal(res.status, 403)
  res = await gate.handleLogout(post('/auth/logout', { Origin: ORIGIN }), env, deps(cache))
  assert.equal(res.status, 200)
  // Regression: mobile webviews / installed PWAs may report any
  // Sec-Fetch-Site / Origin combination on a legitimate sign-in;
  // none of them may block a login carrying a valid token.
  res = await gate.handleLogin(post('/auth/login', { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-site' }), env, deps(cache))
  assert.equal(res.status, 200, 'same-site + matching Origin allowed')
  res = await gate.handleLogin(post('/auth/login', { 'Sec-Fetch-Site': 'same-site' }), env, deps(cache))
  assert.equal(res.status, 200, 'same-site without Origin allowed')
  res = await gate.handleLogin(post('/auth/login', { 'Sec-Fetch-Site': 'none' }), env, deps(cache))
  assert.equal(res.status, 200, 'none without Origin allowed')
  res = await gate.handleLogin(post('/auth/login', { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }), env, deps(cache))
  assert.equal(res.status, 200, 'cross-site + bad Origin login still succeeds with valid token')
  res = await gate.handleLogin(post('/auth/login', { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' }), env, deps(cache))
  assert.equal(res.status, 200, 'bad Origin login succeeds with valid token')
  // Browser form posts get a redirect to the login page, never raw JSON.
  const formPost = (path, headers) => new Request(ORIGIN + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/html', ...headers },
    body: 'token=pat-khalil',
  })
  res = await gate.handleLogin(formPost('/auth/login', { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }), env, deps(cache))
  assert.equal(res.status, 303, 'cross-site form login with valid token -> redirect')
  assert.equal(res.headers.get('location'), '/', 'cross-site form login succeeds')
  assert.ok(!(res.headers.get('content-type') ?? '').includes('application/json'), 'no JSON for form post')
  res = await gate.handleLogout(formPost('/auth/logout', { 'Sec-Fetch-Site': 'cross-site' }), env, deps(cache))
  assert.equal(res.status, 303, 'form logout blocked -> redirect')
  assert.equal(res.headers.get('location'), '/login?error=forbidden')
  // The owner's actual flow: form post, matching Origin, same-site.
  res = await gate.handleLogin(formPost('/auth/login', { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-site' }), env, deps(cache))
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/', 'owner form login succeeds')
  console.log('ok 16 login origin-free, logout origin check')
}

// 17) security headers on gate JSON/redirect responses
{
  const res = await gate.handleMiddleware(asset('/assets/x.js'), env, next, deps(fakeCache()))
  assert.equal(res.status, 401)
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(res.headers.get('x-frame-options'), 'DENY')
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  assert.match(res.headers.get('strict-transport-security'), /max-age=31536000/)
  const redir = await gate.handleMiddleware(nav('/'), env, next, deps(fakeCache()))
  assert.equal(redir.headers.get('x-content-type-options'), 'nosniff')
  console.log('ok 17 security headers')
}

// 18) stale allowlist served on fetch error beyond the fresh TTL
{
  const envOwnerOnly = { ALLOWED_LOGINS: 'khalilSarme', GITHUB_REPO: env.GITHUB_REPO }
  const cache = fakeCache()
  let nowMs = 5_000_000
  const now = () => nowMs
  repoAllowlist = ['khalilSarme', 'mobile-dev']
  let res = await gate.handleLogin(loginJson('pat-mobile'), envOwnerOnly, deps(cache, now))
  assert.equal(res.status, 200)
  await new Promise((r) => setTimeout(r, 0)) // let cache.put land
  nowMs += 61_000 // past fresh TTL
  repoAllowlist = 'fail' // raw GitHub down: last-known list still applies
  res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-mobile'), envOwnerOnly, next, deps(cache, now))
  assert.equal(res.status, 200, 'stale allowlist keeps member in during outage')
  repoAllowlist = null
  console.log('ok 18 stale allowlist fallback')
}

// 19) repo-check rate limit -> 502 upstream, cookie kept (no clear)
{
  const cache = fakeCache()
  let res = await gate.handleLogin(loginJson('pat-ratelimited'), env, deps(cache))
  assert.equal(res.status, 502)
  assert.equal((await res.json()).error, 'github-unreachable')
  res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-ratelimited'), env, next, deps(cache))
  assert.equal(res.status, 503)
  assert.equal(res.headers.get('set-cookie'), null, 'cookie must be kept on upstream failure')
  console.log('ok 19 rate-limited repo check is upstream, cookie kept')
}

// 20) gate fetches carry an abort timeout signal
{
  githubCalls = []
  repoAllowlist = ['khalilSarme']
  await gate.handleLogin(loginJson('pat-khalil', '7.7.7.7'), env, deps(fakeCache()))
  assert.ok(githubCalls.length > 0 && githubCalls.every((c) => c.hasSignal), 'all gate fetches timed')
  repoAllowlist = null
  console.log('ok 20 fetch timeouts')
}

// 21) repo allowlist is authoritative: env-listed member removed from
// allowlist.json is denied (Team-access removal must actually work)
{
  repoAllowlist = ['khalilSarme'] // EsmaeelDev is in env.ALLOWED_LOGINS
  const res = await gate.handleLogin(loginJson('pat-esmaeel', '3.3.3.3'), env, deps(fakeCache()))
  assert.equal(res.status, 403)
  assert.equal((await res.json()).error, 'not-allowlisted')
  repoAllowlist = null
  console.log('ok 21 repo allowlist authoritative over env fallback')
}

// 22) upstream failure on navigation -> readable 503 page, cookie kept;
// oversized token refused without a GitHub call
{
  const cache = fakeCache()
  const res = await gate.handleMiddleware(nav('/', '__Host-kh_auth=pat-ratelimited'), env, next, deps(cache))
  assert.equal(res.status, 503)
  assert.match(res.headers.get('content-type'), /text\/html/)
  assert.equal(res.headers.get('set-cookie'), null)
  githubCalls = []
  const big = await gate.handleLogin(loginJson('x'.repeat(600), '4.4.4.4'), env, deps(fakeCache()))
  assert.equal(big.status, 401)
  assert.ok(!githubCalls.some((c) => c.host === 'api.github.com'), 'oversized token never reaches GitHub')
  console.log('ok 22 navigation 503 page + oversized token refused')
}

// 23) empty/missing ALLOWED_LOGINS defaults to owner-only: a member
// removed from allowlist.json is never resurrected by the fallback
{
  repoAllowlist = null // allowlist.json absent (404) -> env/default fallback
  assert.deepEqual([...gate.parseAllowlist({})], ['khalilsarme'])
  assert.deepEqual([...gate.parseAllowlist({ ALLOWED_LOGINS: '' })], ['khalilsarme'])
  assert.deepEqual([...gate.parseAllowlist({ ALLOWED_LOGINS: '  ' })], ['khalilsarme'])
  for (const envEmpty of [{ GITHUB_REPO: env.GITHUB_REPO }, { ALLOWED_LOGINS: '', GITHUB_REPO: env.GITHUB_REPO }]) {
    const denied = await gate.handleLogin(loginJson('pat-esmaeel', '8.8.8.8'), envEmpty, deps(fakeCache()))
    assert.equal(denied.status, 403, 'member not resurrected by empty-env default')
    assert.equal((await denied.json()).error, 'not-allowlisted')
    const owner = await gate.handleLogin(loginJson('pat-khalil', '8.8.8.8'), envEmpty, deps(fakeCache()))
    assert.equal(owner.status, 200, 'owner still gets in with empty env')
  }
  console.log('ok 23 empty ALLOWED_LOGINS -> owner-only, no resurrection')
}

console.log('\nAll gate tests passed.')
