// Mocked-fetch tests for the portfolio contact-form relay (Resend).
// Run: node test/contact.test.mjs   (bundles functions/_lib/contact.ts)
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const outfile = '/tmp/kh-contact-bundle.mjs'
await build({
  entryPoints: [fileURLToPath(new URL('../functions/_lib/contact.ts', import.meta.url))],
  bundle: true, format: 'esm', outfile, logLevel: 'silent',
})
const contact = await import(outfile)

const ORIGIN = 'https://kh-tech-al-khalil.github.io'
const URL_ = 'https://kh-tech-dashboard.pages.dev/api/contact'
const env = { RESEND_API_KEY: 're_test_key', CONTACT_TO_EMAIL: 'owner@example.com' }
const NOW = 1_800_000_000_000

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

let resendCalls = []
let resendStatus = 200
let turnstileSuccess = true
const mockFetch = async (url, init = {}) => {
  if (String(url).includes('challenges.cloudflare.com/turnstile')) {
    resendCalls.push({ url: String(url), init, turnstile: true })
    return new Response(JSON.stringify({ success: turnstileSuccess }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })
  }
  resendCalls.push({ url: String(url), init })
  return new Response(JSON.stringify(resendStatus === 200 ? { id: 'email_1' } : { message: 'provider detail' }), {
    status: resendStatus, headers: { 'Content-Type': 'application/json' },
  })
}
const deps = (cache = fakeCache()) => ({ fetchFn: mockFetch, cache, now: () => NOW, waitUntil: (p) => p })

const post = (body, headers = {}) => new Request(URL_, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'cf-connecting-ip': '1.2.3.4', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})
const valid = (extra = {}) => ({
  name: 'Jane <Smith>', email: 'jane@company.com',
  message: 'We need a mobile app interface.\nBudget is ready.',
  website: '', startedAt: NOW - 30_000, ...extra,
})

// 1) happy path: Resend called correctly, HTML escaped, reply_to visitor
{
  resendCalls = []; resendStatus = 200
  const res = await contact.handleContact(post(valid()), env, deps())
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN)
  assert.equal(resendCalls.length, 1)
  const call = resendCalls[0]
  assert.equal(call.url, 'https://api.resend.com/emails')
  assert.equal(call.init.headers.Authorization, 'Bearer re_test_key')
  assert.ok(call.init.headers['User-Agent'])
  const payload = JSON.parse(call.init.body)
  assert.deepEqual(payload.to, ['owner@example.com'])
  assert.equal(payload.reply_to, 'jane@company.com')
  assert.equal(payload.from, 'KH-TECH Website <onboarding@resend.dev>')
  assert.ok(payload.subject.includes('Jane <Smith>'))
  assert.ok(payload.text.includes('We need a mobile app interface.'))
  assert.ok(payload.html.includes('Jane &lt;Smith&gt;'))
  assert.ok(!payload.html.includes('Jane <Smith>'))
  console.log('ok 1 success via Resend, escaped HTML, reply_to')
}

// 2) CORS: foreign/missing origin rejected, preflight only for portfolio
{
  resendCalls = []
  let res = await contact.handleContact(post(valid(), { Origin: 'https://evil.example' }), env, deps())
  assert.equal(res.status, 403)
  res = await contact.handleContact(new Request(URL_, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(valid()),
  }), env, deps())
  assert.equal(res.status, 403)
  res = await contact.handleContact(new Request(URL_, {
    method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' },
  }), env, deps())
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN)
  assert.equal(resendCalls.length, 0)
  // foreign origin gets no ACAO header at all
  res = await contact.handleContact(post(valid(), { Origin: 'https://evil.example' }), env, deps())
  assert.equal(res.status, 403)
  assert.equal(res.headers.get('access-control-allow-origin'), null)
  // second default origin (Cloudflare Pages portfolio) is echoed
  const PAGES_ORIGIN = 'https://kh-tech-portfolio.pages.dev'
  res = await contact.handleContact(post(valid(), { Origin: PAGES_ORIGIN }), env, deps())
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('access-control-allow-origin'), PAGES_ORIGIN)
  res = await contact.handleContact(new Request(URL_, {
    method: 'OPTIONS', headers: { Origin: PAGES_ORIGIN, 'Access-Control-Request-Method': 'POST' },
  }), env, deps())
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), PAGES_ORIGIN)
  // comma-separated CONTACT_ALLOWED_ORIGIN replaces the defaults
  const listEnv = { ...env, CONTACT_ALLOWED_ORIGIN: 'https://one.example, https://two.example/' }
  res = await contact.handleContact(post(valid(), { Origin: 'https://two.example' }), listEnv, deps())
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://two.example')
  res = await contact.handleContact(post(valid(), { Origin: ORIGIN }), listEnv, deps())
  assert.equal(res.status, 403)
  assert.equal(res.headers.get('access-control-allow-origin'), null)
  console.log('ok 2 CORS origin enforced + preflight + multi-origin')
}

// 3) validation + guards: fields, content-type, size, method, bad JSON
{
  resendCalls = []
  const cases = [
    [post(valid({ name: '' })), 400],
    [post(valid({ name: 'x'.repeat(101) })), 400],
    [post(valid({ email: 'not-an-email' })), 400],
    [post(valid({ message: 'short' })), 400],
    [post(valid({ message: 'x'.repeat(5001) })), 400],
    [post('not json'), 400],
    [post(valid(), { 'Content-Type': 'text/plain' }), 415],
    [new Request(URL_, { method: 'GET', headers: { Origin: ORIGIN } }), 405],
    [post(JSON.stringify(valid({ message: 'x'.repeat(20000) }))), 413],
  ]
  for (const [req, status] of cases) {
    const res = await contact.handleContact(req, env, deps())
    assert.equal(res.status, status)
  }
  assert.equal(resendCalls.length, 0)
  console.log('ok 3 validation and request guards')
}

// 4) honeypot + impossibly fast: fake success, nothing sent
{
  resendCalls = []
  let res = await contact.handleContact(post(valid({ website: 'https://spam.example' })), env, deps())
  assert.equal(res.status, 200)
  res = await contact.handleContact(post(valid({ startedAt: NOW - 100 })), env, deps())
  assert.equal(res.status, 200)
  assert.equal(resendCalls.length, 0)
  console.log('ok 4 honeypot/timing bots get fake success')
}

// 5) missing config -> honest 503, nothing sent
{
  resendCalls = []
  for (const badEnv of [{}, { RESEND_API_KEY: 're_x' }, { CONTACT_TO_EMAIL: 'owner@example.com' }]) {
    const res = await contact.handleContact(post(valid()), badEnv, deps())
    assert.equal(res.status, 503)
    assert.equal((await res.json()).error, 'contact-not-configured')
  }
  assert.equal(resendCalls.length, 0)
  console.log('ok 5 unconfigured -> 503')
}

// 6) provider failure -> generic 502 (no provider detail); safe server log
{
  const logs = []
  const origError = console.error
  console.error = (...args) => logs.push(args.join(' '))
  try {
    resendStatus = 401
    const res = await contact.handleContact(post(valid()), env, deps())
    assert.equal(res.status, 502)
    const body = await res.json()
    assert.equal(body.error, 'send-failed')
    assert.equal(body.detail, undefined, 'no provider detail leaked to visitors')
    assert.ok(!JSON.stringify(body).includes('401'))
    assert.ok(!JSON.stringify(body).includes('provider detail'))
    assert.ok(!JSON.stringify(body).includes('re_test_key'))
    // Server log carries status + provider message, never key/visitor data
    assert.ok(logs.some((l) => l.includes('401') && l.includes('provider detail')))
    assert.ok(!logs.join(' ').includes('re_test_key'))
    assert.ok(!logs.join(' ').includes('jane@company.com'))
    assert.ok(!logs.join(' ').includes('mobile app interface'))
    resendStatus = 200
    const throwing = { ...deps(), fetchFn: async () => { throw new Error('network') } }
    const res2 = await contact.handleContact(post(valid()), env, throwing)
    assert.equal(res2.status, 502)
    const body2 = await res2.json()
    assert.equal(body2.error, 'send-failed')
    assert.equal(body2.detail, undefined, 'no network detail leaked to visitors')
    assert.ok(!JSON.stringify(body2).includes('network'))
  } finally {
    console.error = origError
  }
  console.log('ok 6 provider failure -> generic 502, safe log')
}

// 7) rate limit: 5/hour/IP, 6th is 429; other IP unaffected
{
  resendCalls = []
  const cache = fakeCache()
  for (let i = 0; i < 5; i++) {
    const res = await contact.handleContact(post(valid()), env, deps(cache))
    assert.equal(res.status, 200, `send ${i + 1}`)
  }
  const res = await contact.handleContact(post(valid()), env, deps(cache))
  assert.equal(res.status, 429)
  assert.equal(res.headers.get('retry-after'), '3600')
  const other = await contact.handleContact(post(valid(), { 'cf-connecting-ip': '5.6.7.8' }), env, deps(cache))
  assert.equal(other.status, 200)
  assert.equal(resendCalls.length, 6)
  console.log('ok 7 per-IP rate limit')
}

// 8) custom from address via env (future verified domain)
{
  resendCalls = []
  const res = await contact.handleContact(post(valid()),
    { ...env, CONTACT_FROM_EMAIL: 'hello@kh-tech.example' }, deps())
  assert.equal(res.status, 200)
  assert.equal(JSON.parse(resendCalls[0].init.body).from, 'KH-TECH Website <hello@kh-tech.example>')
  console.log('ok 8 CONTACT_FROM_EMAIL override')
}

// 9) Turnstile: required + verified when secret set; skipped when unset
{
  const tsEnv = { ...env, TURNSTILE_SECRET_KEY: 'ts_test_secret' }
  // pass: siteverify first (secret+token+remoteip), then Resend
  resendCalls = []; turnstileSuccess = true
  let res = await contact.handleContact(post(valid({ turnstileToken: 'tok-123' })), tsEnv, deps())
  assert.equal(res.status, 200)
  assert.equal(resendCalls.length, 2)
  assert.ok(resendCalls[0].turnstile)
  const form = new URLSearchParams(resendCalls[0].init.body)
  assert.equal(form.get('secret'), 'ts_test_secret')
  assert.equal(form.get('response'), 'tok-123')
  assert.equal(form.get('remoteip'), '1.2.3.4')
  assert.equal(resendCalls[1].url, 'https://api.resend.com/emails')
  // fail: verification rejected -> 403 generic, Resend never called
  resendCalls = []; turnstileSuccess = false
  res = await contact.handleContact(post(valid({ turnstileToken: 'bad-tok' })), tsEnv, deps())
  assert.equal(res.status, 403)
  assert.deepEqual(await res.json(), { ok: false, error: 'verification-failed' })
  assert.equal(resendCalls.filter((c) => !c.turnstile).length, 0)
  // missing token -> 403, no siteverify, no Resend
  resendCalls = []; turnstileSuccess = true
  res = await contact.handleContact(post(valid()), tsEnv, deps())
  assert.equal(res.status, 403)
  assert.equal((await res.json()).error, 'verification-failed')
  assert.equal(resendCalls.length, 0)
  // secret unset (local/preview): verification skipped, send works
  resendCalls = []
  res = await contact.handleContact(post(valid()), env, deps())
  assert.equal(res.status, 200)
  assert.equal(resendCalls.length, 1)
  assert.equal(resendCalls[0].url, 'https://api.resend.com/emails')
  console.log('ok 9 turnstile pass/fail/missing/unset')
}

console.log('contact tests passed')
