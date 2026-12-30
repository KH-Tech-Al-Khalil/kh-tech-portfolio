/*
 * KH-TECH dashboard login gate — Cloudflare Pages Functions.
 *
 * Replaces Cloudflare Access (which required a payment card to activate
 * Zero Trust, declined by Khalil). No OAuth app and no server secret:
 * each member signs in with their OWN GitHub fine-grained PAT — the same
 * token they use for publishing. The function validates it against the
 * GitHub API (identity + allowlist + push access to the portfolio repo)
 * and stores it in an HttpOnly cookie; middleware re-validates it
 * (Cache-API cached for ~5 minutes) on every request.
 *
 * The token is never logged and never returned in a response body.
 * See docs/dashboard-gate.md for member steps and security limits.
 */

export interface GateEnv {
  /**
   * Comma-separated GitHub logins allowed in — owner-only fallback.
   * The owner manages the real team list from the dashboard (Team
   * access), which commits allowlist.json to the repo root; the gate
   * fetches it (see below). Members belong only in allowlist.json:
   * listing one here would resurrect their access whenever that file
   * is absent/unreachable, even after the owner removes them.
   * Default: khalilSarme (owner only).
   */
  ALLOWED_LOGINS?: string
  /**
   * Personal login of the human owner (org owner). The repo lives in
   * the KH-Tech-Al-Khalil organisation, so repo owner != owner login.
   * Default: khalilSarme.
   */
  OWNER_LOGIN?: string
  /** owner/repo the token must have push access to. */
  GITHUB_REPO?: string
}

export interface PagesContext {
  request: Request
  env: GateEnv
  next: () => Promise<Response>
  waitUntil: (promise: Promise<unknown>) => void
}

/** Minimal subset of the Cache API the gate needs (injectable for tests). */
export interface GateCache {
  match: (request: Request | string) => Promise<Response | undefined>
  put: (request: Request | string, response: Response) => Promise<void>
  delete?: (request: Request | string) => Promise<boolean>
}

export interface GateDeps {
  fetchFn?: typeof fetch
  /** null disables caching/rate-limiting (tests, local dev without Cache API). */
  cache?: GateCache | null
  now?: () => number
  waitUntil?: (promise: Promise<unknown>) => void
}

/**
 * __Host- prefix: the browser only accepts this cookie with Secure,
 * Path=/ and no Domain attribute, so a subdomain cannot overwrite it.
 * Renaming from the old `kh_auth` means everyone signs in once more.
 */
export const COOKIE_NAME = '__Host-kh_auth'
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60 // 30 days
const VALIDATION_CACHE_TTL = 300 // seconds
const ALLOWLIST_CACHE_TTL = 60 // seconds — owner edits apply within ~1 minute
const ALLOWLIST_STALE_TTL = 24 * 60 * 60 // serve last-known list on fetch error up to 24h
const GITHUB_FETCH_TIMEOUT_MS = 5000
const RATE_LIMIT_MAX = 10
const RATE_LIMIT_WINDOW = 600 // seconds
// Owner-only: a removed member must never be resurrected by a default.
const DEFAULT_ALLOWED = 'khalilSarme'
const DEFAULT_OWNER_LOGIN = 'khalilSarme'
const DEFAULT_REPO = 'KH-Tech-Al-Khalil/kh-tech-portfolio'

/* ------------------------------------------------------------------ */
/* Small pure helpers                                                  */
/* ------------------------------------------------------------------ */

export function parseAllowlist(env: GateEnv): Set<string> {
  const raw = (env.ALLOWED_LOGINS ?? '').trim() || DEFAULT_ALLOWED
  return new Set(raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
}

export function repoSlug(env: GateEnv): string {
  return (env.GITHUB_REPO ?? '').trim() || DEFAULT_REPO
}

/** Human owner login — always allowed, so Khalil can never lock himself out.
 *  NOT derived from the repo slug: the repo owner is the organisation. */
export function ownerLogin(env: GateEnv): string {
  return (env.OWNER_LOGIN ?? '').trim().toLowerCase() || DEFAULT_OWNER_LOGIN.toLowerCase()
}

/**
 * Owner-managed allowlist: `allowlist.json` at the repo root, edited from
 * the dashboard's Team access card (committed to main with the owner's
 * token). Fetched unauthenticated from raw.githubusercontent.com and
 * cached ~60s, so additions/removals take effect within about a minute.
 * Returns null on any failure — the caller falls back to env + owner.
 */
export async function fetchRepoAllowlist(env: GateEnv, deps: GateDeps = {}): Promise<Set<string> | null> {
  const { fetchFn, cache, now, waitUntil } = resolveDeps(deps)
  const cacheKey = `https://kh-auth.cache/allowlist/${repoSlug(env)}`
  let stale: Set<string> | null = null
  if (cache) {
    try {
      const hit = await cache.match(cacheKey)
      if (hit) {
        const data = (await hit.json()) as { logins?: unknown; at?: number }
        if (Array.isArray(data.logins) && typeof data.at === 'number') {
          const logins = new Set(
            data.logins.filter((l): l is string => typeof l === 'string').map((l) => l.toLowerCase()),
          )
          if (now() - data.at < ALLOWLIST_CACHE_TTL * 1000) return logins
          // Past the fresh TTL: keep as last-known fallback so a raw
          // GitHub outage does not suddenly drop every member.
          if (now() - data.at < ALLOWLIST_STALE_TTL * 1000) stale = logins
        }
      }
    } catch { /* fall through to fetch */ }
  }
  try {
    const res = await fetchFn(`https://raw.githubusercontent.com/${repoSlug(env)}/main/allowlist.json`, {
      headers: { 'User-Agent': 'KH-TECH-Dashboard-Gate' },
      signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
    })
    // 404 = file genuinely absent/deleted: env + owner fallback applies.
    // Any other failure (5xx, rate limit, malformed) serves the stale list.
    if (res.status === 404) return null
    if (!res.ok) return stale
    const data = (await res.json()) as { logins?: unknown }
    if (!Array.isArray(data.logins)) return stale
    const logins = data.logins
      .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
      .map((l) => l.trim().toLowerCase())
    if (cache) {
      // Cache-Control keeps the entry physically available for the stale
      // window; freshness is judged by the stored `at` timestamp above.
      waitUntil(cache.put(cacheKey, new Response(JSON.stringify({ logins, at: now() }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ALLOWLIST_STALE_TTL}` },
      })))
    }
    return new Set(logins)
  } catch {
    return stale
  }
}

/**
 * Effective allowlist: when the owner-managed repo allowlist.json can be
 * read (fresh or last-known stale), it is AUTHORITATIVE (plus the owner,
 * who can never be locked out). Env ALLOWED_LOGINS is only a fallback
 * for when the file is absent/unreachable with no stale copy.
 *
 * The previous union semantics made Team-access removal a lie for
 * anyone also listed in the env fallback (e.g. the default member):
 * removing them from allowlist.json still let them sign in.
 */
export async function effectiveAllowlist(env: GateEnv, deps: GateDeps = {}): Promise<Set<string>> {
  const repoList = await fetchRepoAllowlist(env, deps)
  const allowlist = repoList ?? parseAllowlist(env)
  allowlist.add(ownerLogin(env))
  return allowlist
}

/**
 * Paths reachable without a session. The manifest and icons reveal
 * nothing and must stay public so browsers can offer PWA install;
 * the HTML shell, JS, CSS and sw.js stay protected.
 */
const PUBLIC_PATHS = new Set([
  '/login',
  '/auth/login',
  '/auth/logout',
  '/manifest.webmanifest',
  '/favicon.ico',
  // Exact PWA icon files only (see public/manifest.webmanifest and
  // pwa-plugin.ts) — never the whole /icons/ prefix.
  '/icons/icon-1024.png',
  '/icons/maskable-1024.png',
  '/icons/apple-touch-icon.png',
  // License validation from client products (SDK): exact endpoints
  // only. Admin license API (/api/admin/*) is NOT public: it needs the
  // gate cookie + owner.
  '/api/license/activate',
  '/api/license/validate',
  '/api/license/public-key',
  // Portfolio contact form relay (Resend): exact endpoint only. The
  // handler enforces the portfolio origin, validation, honeypot and
  // rate limits itself; it exposes no dashboard data or actions.
  '/api/contact',
])

export function isPublicPath(pathname: string): boolean {
  // Reject encoded/backslash tricks outright: %2e%2e, %2f, ..\ etc.
  // must never be normalized into a public path by a downstream layer.
  if (pathname.includes('%') || pathname.includes('\\')) return false
  return PUBLIC_PATHS.has(pathname)
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim())
      } catch {
        return part.slice(eq + 1).trim()
      }
    }
  }
  return null
}

export function sessionCookie(token: string): string {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${COOKIE_MAX_AGE}`
}

export function clearedCookie(): string {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function defaultCache(): GateCache | null {
  const caches = (globalThis as { caches?: { default?: GateCache } }).caches
  return caches?.default ?? null
}

function resolveDeps(deps: GateDeps): Required<Omit<GateDeps, 'cache'>> & { cache: GateCache | null } {
  return {
    fetchFn: deps.fetchFn ?? fetch,
    cache: deps.cache === undefined ? defaultCache() : deps.cache,
    now: deps.now ?? Date.now,
    waitUntil: deps.waitUntil ?? (() => {}),
  }
}

/* ------------------------------------------------------------------ */
/* Token validation                                                    */
/* ------------------------------------------------------------------ */

export type Validation =
  | { ok: true; login: string; cached: boolean }
  | { ok: false; status: 401 | 403 | 502; error: 'invalid-token' | 'not-allowlisted' | 'no-repo-access' | 'github-unreachable' }

async function validationCacheKey(token: string, env: GateEnv): Promise<string> {
  // Keyed by a hash of the token — the token itself is never stored.
  return `https://kh-auth.cache/v1/${await sha256Hex(`${token}|${repoSlug(env)}`)}`
}

async function githubGet(fetchFn: typeof fetch, path: string, token: string): Promise<Response> {
  return fetchFn(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'KH-TECH-Dashboard-Gate',
    },
    signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
  })
}

/** GitHub rate limiting is an upstream failure (502), not a bad token. */
function isGitHubRateLimited(res: Response): boolean {
  return (
    res.status === 429 ||
    (res.status === 403 &&
      (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')))
  )
}

export async function validateToken(token: string, env: GateEnv, deps: GateDeps = {}): Promise<Validation> {
  const { fetchFn, cache, waitUntil } = resolveDeps(deps)
  const allowlist = await effectiveAllowlist(env, deps)
  const cacheKey = cache ? await validationCacheKey(token, env) : null

  if (cache && cacheKey) {
    try {
      const hit = await cache.match(cacheKey)
      if (hit) {
        const data = (await hit.json()) as { login?: string }
        if (data.login) {
          // Re-check the CURRENT allowlist so removing a member takes
          // effect within ~1 minute (allowlist cache TTL), even with a
          // warm validation cache.
          if (!allowlist.has(data.login.toLowerCase())) {
            waitUntil(cache.delete?.(cacheKey) ?? Promise.resolve(false))
            return { ok: false, status: 403, error: 'not-allowlisted' }
          }
          return { ok: true, login: data.login, cached: true }
        }
      }
    } catch {
      // Cache trouble must never lock the team out — fall through to GitHub.
    }
  }

  let login: string
  try {
    const userRes = await githubGet(fetchFn, '/user', token)
    if (isGitHubRateLimited(userRes)) return { ok: false, status: 502, error: 'github-unreachable' }
    if (userRes.status === 401) return { ok: false, status: 401, error: 'invalid-token' }
    if (!userRes.ok) return { ok: false, status: 502, error: 'github-unreachable' }
    const user = (await userRes.json()) as { login?: string }
    if (!user.login) return { ok: false, status: 401, error: 'invalid-token' }
    login = user.login
  } catch {
    return { ok: false, status: 502, error: 'github-unreachable' }
  }

  if (!allowlist.has(login.toLowerCase())) {
    return { ok: false, status: 403, error: 'not-allowlisted' }
  }

  try {
    const repoRes = await githubGet(fetchFn, `/repos/${repoSlug(env)}`, token)
    // Rate-limited repo check: upstream failure — the caller keeps the
    // session cookie instead of treating the member as unauthorized.
    if (isGitHubRateLimited(repoRes)) return { ok: false, status: 502, error: 'github-unreachable' }
    // A fine-grained PAT not scoped to this repo gets 404; a token
    // without Contents write still shows the repo but push !== true
    // for read-only collaborators.
    if (repoRes.status === 404 || repoRes.status === 403) {
      return { ok: false, status: 403, error: 'no-repo-access' }
    }
    if (!repoRes.ok) return { ok: false, status: 502, error: 'github-unreachable' }
    const repo = (await repoRes.json()) as { permissions?: { push?: boolean } }
    if (repo.permissions?.push !== true) {
      return { ok: false, status: 403, error: 'no-repo-access' }
    }
  } catch {
    return { ok: false, status: 502, error: 'github-unreachable' }
  }

  if (cache && cacheKey) {
    // Store only the login — never the token.
    waitUntil(
      cache.put(
        cacheKey,
        new Response(JSON.stringify({ login }), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `public, max-age=${VALIDATION_CACHE_TTL}`,
          },
        }),
      ),
    )
  }
  return { ok: true, login, cached: false }
}

/* ------------------------------------------------------------------ */
/* Login rate limiting (best-effort, per IP, Cache API counter)        */
/* ------------------------------------------------------------------ */

/**
 * Client IP for rate limiting. Only cf-connecting-ip is trusted (set by
 * Cloudflare itself); x-forwarded-for is client-spoofable and ignored.
 * Without it (local dev/tests) all attempts share one 'unknown' bucket.
 */
function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip')?.trim() || 'unknown'
}

async function rateLimitKey(request: Request): Promise<string> {
  return `https://kh-auth.cache/rate/${await sha256Hex(clientIp(request))}`
}

async function readRateLimit(
  request: Request,
  deps: GateDeps,
): Promise<{ count: number; start: number } | null> {
  const { cache, now } = resolveDeps(deps)
  if (!cache) return null
  const nowSec = Math.floor(now() / 1000)
  try {
    const hit = await cache.match(await rateLimitKey(request))
    if (hit) {
      const data = (await hit.json()) as { count?: number; start?: number }
      if (typeof data.count === 'number' && typeof data.start === 'number' && nowSec - data.start < RATE_LIMIT_WINDOW) {
        return { count: data.count, start: data.start }
      }
    }
  } catch {
    return null // never lock out on cache trouble
  }
  return { count: 0, start: nowSec }
}

/** True when this IP already has too many FAILED logins in the window. */
async function rateLimited(request: Request, deps: GateDeps): Promise<boolean> {
  const state = await readRateLimit(request, deps)
  return state !== null && state.count >= RATE_LIMIT_MAX
}

/** Count one failed login. Successful logins never count. */
async function recordFailedLogin(request: Request, deps: GateDeps): Promise<void> {
  const { cache, now } = resolveDeps(deps)
  if (!cache) return
  const state = await readRateLimit(request, deps)
  if (!state) return
  const nowSec = Math.floor(now() / 1000)
  const remaining = Math.max(1, RATE_LIMIT_WINDOW - (nowSec - state.start))
  try {
    // Awaited (not waitUntil) so the next attempt reliably sees it.
    await cache.put(
      await rateLimitKey(request),
      new Response(JSON.stringify({ count: state.count + 1, start: state.start }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${remaining}` },
      }),
    )
  } catch { /* best-effort */ }
}

/**
 * CSRF defense for the cookie-authenticated logout POST (on top of
 * SameSite=Strict). Origin is authoritative: a matching Origin allows
 * the post whatever Sec-Fetch-Site says, and a mismatched or malformed
 * Origin blocks it. Only when Origin is absent does Sec-Fetch-Site
 * decide, and then only an explicit "cross-site" blocks.
 *
 * Login deliberately has NO origin check: it is authenticated by the
 * GitHub token in the request body, which a cross-site attacker cannot
 * forge without knowing the token, and some mobile webviews / PWAs
 * send cross-site or mismatched Origin on a legitimate sign-in.
 * Rate limiting + token validation remain the login defenses.
 */
export function isSameOriginPost(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      return new URL(origin).origin === new URL(request.url).origin
    } catch {
      return false
    }
  }
  return request.headers.get('sec-fetch-site') !== 'cross-site'
}

/* ------------------------------------------------------------------ */
/* Responses                                                           */
/* ------------------------------------------------------------------ */

function wantsJson(request: Request): boolean {
  return (request.headers.get('accept') ?? '').includes('application/json')
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
}

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extraHeaders },
  })
}

function redirect(location: string, status: number, extraHeaders: Record<string, string> = {}): Response {
  return new Response(null, {
    status,
    headers: { Location: location, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extraHeaders },
  })
}

/** Blocked auth POST: JSON for API callers, back to the login page for
 *  browser form posts (never raw JSON in front of a person). */
function forbiddenOrigin(request: Request): Response {
  return wantsJson(request)
    ? json({ error: 'forbidden-origin' }, 403)
    : redirect('/login?error=forbidden', 303)
}

/* ------------------------------------------------------------------ */
/* Middleware                                                          */
/* ------------------------------------------------------------------ */

export async function handleMiddleware(
  request: Request,
  env: GateEnv,
  next: () => Promise<Response>,
  deps: GateDeps = {},
): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (isPublicPath(pathname)) return next()

  const token = readCookie(request, COOKIE_NAME)
  const deny = (clear: boolean): Response => {
    const headers: Record<string, string> = clear ? { 'Set-Cookie': clearedCookie() } : {}
    const isNavigation =
      (request.method === 'GET' || request.method === 'HEAD') &&
      (request.headers.get('accept') ?? '').includes('text/html')
    if (isNavigation) return redirect('/login', 302, headers)
    return json({ error: 'unauthorized' }, 401, headers)
  }

  if (!token) return deny(false)

  const result = await validateToken(token, env, deps)
  if (result.ok) return next()
  if (result.status === 502) {
    // GitHub unreachable: fail closed but keep the cookie — the
    // session may still be valid once GitHub is back. Navigations get
    // a readable page, not raw JSON.
    const isNavigation =
      (request.method === 'GET' || request.method === 'HEAD') &&
      (request.headers.get('accept') ?? '').includes('text/html')
    if (isNavigation) {
      return new Response(
        '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
        '<meta name="viewport" content="width=device-width, initial-scale=1" />' +
        '<title>KH-TECH Dashboard — temporarily unavailable</title></head>' +
        '<body style="font-family: system-ui, sans-serif; background: #070b14; color: #e8eefc; display: grid; place-items: center; min-height: 100dvh; margin: 0; padding: 20px">' +
        '<main style="max-width: 420px"><h1 style="font-size: 20px">GitHub could not be reached</h1>' +
        '<p style="line-height: 1.55; opacity: .85">Your sign-in could not be verified just now, so the dashboard stays locked. ' +
        'Your session is kept — wait a moment and reload this page.</p></main></body></html>',
        {
          status: 503,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS,
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
          },
        },
      )
    }
    return json({ error: 'github-unreachable' }, 503)
  }
  return deny(true)
}

/* ------------------------------------------------------------------ */
/* Login / logout                                                      */
/* ------------------------------------------------------------------ */

export async function handleLogin(request: Request, env: GateEnv, deps: GateDeps = {}): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405)
  // No origin check here (see isSameOriginPost): the token in the body
  // is the credential, and legitimate mobile webviews/PWAs may send
  // cross-site Sec-Fetch-Site or a mismatched/absent Origin.

  if (await rateLimited(request, deps)) {
    return wantsJson(request)
      ? json({ error: 'rate-limited' }, 429)
      : redirect('/login?error=rate', 303)
  }

  let token = ''
  try {
    const contentType = request.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as { token?: string }
      token = (body.token ?? '').trim()
    } else {
      const form = await request.formData()
      token = String(form.get('token') ?? '').trim()
    }
  } catch {
    token = ''
  }
  if (!token) {
    await recordFailedLogin(request, deps)
    return wantsJson(request) ? json({ error: 'missing-token' }, 400) : redirect('/login?error=missing', 303)
  }
  if (token.length > 512) {
    // No real GitHub token is anywhere near this long; refuse before
    // spending a GitHub call or minting an oversized cookie.
    await recordFailedLogin(request, deps)
    return wantsJson(request) ? json({ error: 'invalid-token' }, 401) : redirect('/login?error=invalid', 303)
  }

  const result = await validateToken(token, env, deps)
  if (!result.ok) {
    // Only genuine failures count toward the rate limit — a GitHub
    // outage (502) must not lock members out, and successes never count.
    if (result.status !== 502) await recordFailedLogin(request, deps)
    if (wantsJson(request)) return json({ error: result.error }, result.status)
    const code = result.status === 401 ? 'invalid' : result.status === 403 ? result.error : 'upstream'
    return redirect(`/login?error=${code}`, 303)
  }

  const headers = { 'Set-Cookie': sessionCookie(token) }
  return wantsJson(request) ? json({ ok: true, login: result.login }, 200, headers) : redirect('/', 303, headers)
}

export async function handleLogout(request: Request, env: GateEnv, deps: GateDeps = {}): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405)
  if (!isSameOriginPost(request)) return forbiddenOrigin(request)
  const { cache, waitUntil } = resolveDeps(deps)
  const token = readCookie(request, COOKIE_NAME)
  if (token && cache) {
    // Drop the cached validation too, so this device is fully out.
    const key = await validationCacheKey(token, env)
    waitUntil(cache.delete?.(key) ?? Promise.resolve(false))
  }
  const headers = { 'Set-Cookie': clearedCookie() }
  return wantsJson(request) ? json({ ok: true }, 200, headers) : redirect('/login', 303, headers)
}

/* ------------------------------------------------------------------ */
/* Login page (self-contained, English only, no external assets)       */
/* ------------------------------------------------------------------ */

const ERROR_MESSAGES: Record<string, string> = {
  invalid: 'That token was not accepted by GitHub. Check it and try again.',
  forbidden: 'This sign-in request was blocked. Open the dashboard directly and try again.',
  'not-allowlisted': 'This GitHub account is not on the KH-TECH team list.',
  'no-repo-access':
    'This token has no write access to KH-Tech-Al-Khalil/kh-tech-portfolio. Check the token: Repository access must be Only select repositories with kh-tech-portfolio selected, and Repository permissions Contents = Read and write (plus Pull requests = Read and write).',
  missing: 'Paste your GitHub token to continue.',
  rate: 'Too many attempts. Wait a few minutes and try again.',
  upstream: 'GitHub could not be reached just now. Try again in a moment.',
}

export function loginPage(request: Request): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ error: 'method-not-allowed' }, 405)
  }
  const errorCode = new URL(request.url).searchParams.get('error') ?? ''
  const error = ERROR_MESSAGES[errorCode]
  const errorHtml = error ? `<div class="error" role="alert"><p>${error}</p></div>` : ''

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex, nofollow" />
<meta name="theme-color" content="#000000" />
<title>KH-TECH Dashboard — Sign in</title>
<link rel="icon" href="/icons/icon-1024.png" />
<link rel="manifest" href="/manifest.webmanifest" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 20px;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #e8eefc;
    background:
      linear-gradient(rgb(255 255 255 / .035) 1px, transparent 1px),
      linear-gradient(90deg, rgb(255 255 255 / .035) 1px, transparent 1px),
      radial-gradient(42rem 26rem at 85% -10%, rgba(36, 86, 214, .16), transparent 65%),
      #070b14;
    background-size: 56px 56px, 56px 56px, auto, auto;
  }
  .card {
    width: min(420px, 100%); padding: 32px 28px; border-radius: 16px;
    background: #0c1322; border: 1px solid rgb(255 255 255 / .1);
    box-shadow: 0 24px 48px -24px rgba(0, 0, 0, .7);
  }
  .brand { display: flex; align-items: center; gap: 14px; margin-bottom: 8px; }
  .brand svg { flex: none; }
  h1 { font-size: 20px; margin: 0; letter-spacing: .2px; }
  h1 .accent { color: #6b97ff; }
  .sub { margin: 2px 0 0; font-size: 13px; opacity: .65; }
  .intro { font-size: 14px; line-height: 1.55; opacity: .85; margin: 18px 0; }
  label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
  input {
    width: 100%; padding: 13px 14px; border-radius: 10px; font-size: 16px; color: #fff;
    background: #070b14; border: 1px solid rgb(255 255 255 / .16); outline: none;
  }
  input:focus { border-color: #6b97ff; box-shadow: 0 0 0 3px rgba(107, 151, 255, .25); }
  button {
    width: 100%; margin-top: 16px; padding: 13px; border: 0; border-radius: 10px; cursor: pointer;
    font-size: 15px; font-weight: 600; color: #fff;
    background: #2456d6;
  }
  button:hover { background: #1d47b4; }
  .error {
    border: 1px solid rgba(255, 99, 99, .55); background: rgba(255, 60, 60, .12);
    border-radius: 10px; padding: 12px 14px; margin-bottom: 16px; font-size: 13.5px; line-height: 1.55;
  }
  .error p { margin: 0; }
  .note { margin-top: 18px; font-size: 12.5px; line-height: 1.6; opacity: .6; }
  .note p { margin: 0; }
</style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <svg width="46" height="46" viewBox="0 0 48 48" role="img" aria-label="KH-TECH">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="48" y2="48">
            <stop offset="0" stop-color="#4da3ff" /><stop offset="1" stop-color="#38e1ff" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.18)" />
        <path d="M17 13v22M31 13 19.5 24.5M21 26l11 9" fill="none" stroke="url(#g)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <div>
        <h1>KH-<span class="accent">TECH</span></h1>
        <p class="sub">Content dashboard</p>
      </div>
    </div>
    <p class="intro">Team members only. Sign in with your own GitHub fine-grained token — the same one you use for publishing.</p>
    ${errorHtml}
    <form method="post" action="/auth/login">
      <label for="token">GitHub token</label>
      <input id="token" name="token" type="password" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="github_pat_…" />
      <button type="submit">Sign in</button>
    </form>
    <div class="note">
      <p>Your token is checked with GitHub and kept only in a secure cookie on this device. It is never shared with other members.</p>
    </div>
  </main>
</body>
</html>`

  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  })
}
