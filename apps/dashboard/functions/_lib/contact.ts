/*
 * KH-TECH portfolio contact form — Cloudflare Pages Function.
 *
 * The portfolio is a static GitHub Pages site, so its contact form posts
 * here (the dashboard Pages project) and this handler relays the message
 * through Resend to the owner's inbox. It is the ONLY public write
 * endpoint besides the license SDK endpoints; the gate middleware lets
 * exactly POST/OPTIONS /api/contact through (see PUBLIC_PATHS in
 * gate.ts) and every other dashboard route stays login-gated.
 *
 * Secrets live in Pages env only: RESEND_API_KEY (secret) and
 * CONTACT_TO_EMAIL. The key is never logged or returned. Until a custom
 * domain is verified in Resend, mail is sent from onboarding@resend.dev,
 * which Resend only delivers to the Resend account's own email — set
 * CONTACT_TO_EMAIL to that same address. See docs/contact-form.md.
 */

import type { GateCache } from './gate'

export interface ContactEnv {
  /** Resend sending-only API key. Secret; set in Pages env, never in git. */
  RESEND_API_KEY?: string
  /** Inbox that receives contact messages. Required (no hardcoded default). */
  CONTACT_TO_EMAIL?: string
  /** Sender, e.g. "KH-TECH <hello@example.com>". Default onboarding@resend.dev. */
  CONTACT_FROM_EMAIL?: string
  /**
   * Allowed browser origins, comma-separated. Default: the GitHub Pages
   * portfolio origin and the Cloudflare Pages portfolio origin.
   */
  CONTACT_ALLOWED_ORIGIN?: string
  /**
   * Cloudflare Turnstile secret (Pages secret, never in git). When set,
   * every submission must carry a valid turnstileToken; when unset
   * (local/preview) verification is skipped with a warning log.
   */
  TURNSTILE_SECRET_KEY?: string
}

export interface ContactDeps {
  fetchFn?: typeof fetch
  /** null disables rate limiting (tests). Default: Cache API. */
  cache?: GateCache | null
  now?: () => number
  waitUntil?: (promise: Promise<unknown>) => void
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://kh-tech-al-khalil.github.io',
  'https://kh-tech-portfolio.pages.dev',
]
const DEFAULT_FROM = 'KH-TECH Website <onboarding@resend.dev>'
const MAX_BODY_BYTES = 16 * 1024
const RESEND_TIMEOUT_MS = 10_000
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const TURNSTILE_TIMEOUT_MS = 10_000
/** Per-IP: 5 messages/hour. Global sanity cap: 100/day (Resend free tier). */
const IP_RATE_MAX = 5
const IP_RATE_WINDOW = 3600 // seconds
const GLOBAL_RATE_MAX = 100
const GLOBAL_RATE_WINDOW = 24 * 3600
/** Submissions faster than this after form render are treated as bots. */
const MIN_FILL_MS = 1500

function allowedOrigins(env: ContactEnv): string[] {
  const parsed = (env.CONTACT_ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return parsed.length > 0 ? [...new Set(parsed)] : DEFAULT_ALLOWED_ORIGINS
}

function corsHeaders(origin: string | null): Record<string, string> {
  return {
    // Echo the request Origin only when it is allowlisted; otherwise
    // send no Access-Control-Allow-Origin at all.
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(body: unknown, status: number, origin: string | null, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin),
      ...extra,
    },
  })
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Strip CR/LF and other controls so a name can never inject headers. */
function headerSafe(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface ContactMessage {
  name: string
  email: string
  message: string
}

type Parsed =
  | { kind: 'ok'; msg: ContactMessage }
  | { kind: 'bot' } // honeypot / impossibly fast: fake success, send nothing
  | { kind: 'invalid'; error: string }

function parseBody(body: Record<string, unknown>, now: number): Parsed {
  const website = typeof body.website === 'string' ? body.website.trim() : ''
  if (website) return { kind: 'bot' }
  const startedAt = typeof body.startedAt === 'number' ? body.startedAt : NaN
  if (Number.isFinite(startedAt) && startedAt > 0 && startedAt <= now && now - startedAt < MIN_FILL_MS) {
    return { kind: 'bot' }
  }
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (name.length < 1 || name.length > 100) return { kind: 'invalid', error: 'invalid-name' }
  if (email.length > 254 || !EMAIL_RE.test(email)) return { kind: 'invalid', error: 'invalid-email' }
  if (message.length < 10 || message.length > 5000) return { kind: 'invalid', error: 'invalid-message' }
  return { kind: 'ok', msg: { name, email, message } }
}

/* ------------------------------------------------------------------ */
/* Rate limiting (best-effort, Cache API counters like gate/license)   */
/* ------------------------------------------------------------------ */

function defaultCache(): GateCache | null {
  const caches = (globalThis as { caches?: { default?: GateCache } }).caches
  return caches?.default ?? null
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Increment a fixed-window counter; true when this hit exceeds max. */
async function overLimit(
  cache: GateCache,
  key: string,
  max: number,
  windowSec: number,
  now: number,
  waitUntil: (p: Promise<unknown>) => void,
): Promise<boolean> {
  const nowSec = Math.floor(now / 1000)
  let count = 0
  let start = nowSec
  try {
    const hit = await cache.match(key)
    if (hit) {
      const data = (await hit.json()) as { count?: number; start?: number }
      if (typeof data.count === 'number' && typeof data.start === 'number' && nowSec - data.start < windowSec) {
        count = data.count
        start = data.start
      }
    }
  } catch {
    return false // cache trouble must not block real enquiries
  }
  count += 1
  const remaining = Math.max(1, windowSec - (nowSec - start))
  const put = cache.put(key, new Response(JSON.stringify({ count, start }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${remaining}` },
  })).catch(() => {})
  waitUntil(put)
  return count > max
}

async function rateLimited(request: Request, deps: Required<ContactDeps>): Promise<boolean> {
  const cache = deps.cache
  if (!cache) return false
  // Only cf-connecting-ip is trusted (set by Cloudflare); forwarded-for
  // is client-spoofable. The IP itself is never stored, only its hash.
  const ip = request.headers.get('cf-connecting-ip')?.trim() || 'unknown'
  const ipKey = `https://kh-contact.cache/rate/${await sha256Hex(ip)}`
  if (await overLimit(cache, ipKey, IP_RATE_MAX, IP_RATE_WINDOW, deps.now(), deps.waitUntil)) return true
  return overLimit(cache, 'https://kh-contact.cache/rate/global', GLOBAL_RATE_MAX, GLOBAL_RATE_WINDOW, deps.now(), deps.waitUntil)
}

/* ------------------------------------------------------------------ */
/* Turnstile verification                                              */
/* ------------------------------------------------------------------ */

/**
 * Verify a Turnstile token with Cloudflare. Returns true only on an
 * explicit success:true; missing token, rejection, network error or
 * timeout all fail closed. The secret and token are never logged.
 */
async function verifyTurnstile(
  secret: string,
  token: string,
  remoteIp: string | null,
  fetchFn: typeof fetch,
): Promise<boolean> {
  if (!token) return false
  const form = new URLSearchParams({ secret, response: token })
  if (remoteIp) form.set('remoteip', remoteIp)
  try {
    const res = await fetchFn(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout ? AbortSignal.timeout(TURNSTILE_TIMEOUT_MS) : undefined,
    })
    if (!res.ok) return false
    const data = (await res.json()) as { success?: unknown }
    return data.success === true
  } catch (err) {
    console.error('contact: Turnstile verify failed', err instanceof Error ? err.name : 'unknown')
    return false
  }
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

export async function handleContact(
  request: Request,
  env: ContactEnv,
  deps: ContactDeps = {},
): Promise<Response> {
  const resolved: Required<ContactDeps> = {
    fetchFn: deps.fetchFn ?? ((...args: Parameters<typeof fetch>) => fetch(...args)),
    cache: deps.cache === undefined ? defaultCache() : deps.cache,
    now: deps.now ?? Date.now,
    waitUntil: deps.waitUntil ?? (() => {}),
  }
  const requestOrigin = request.headers.get('origin')?.trim().replace(/\/+$/, '') || null
  const origin = requestOrigin && allowedOrigins(env).includes(requestOrigin) ? requestOrigin : null

  // Browsers always send Origin on a cross-origin POST; anything else
  // (other sites, curl without the header) is not the portfolio form.
  if (!origin) {
    return json({ ok: false, error: 'forbidden-origin' }, 403, null)
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...corsHeaders(origin) } })
  }
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'method-not-allowed' }, 405, origin, { Allow: 'POST, OPTIONS' })
  }
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase()
  if (!contentType.includes('application/json')) {
    return json({ ok: false, error: 'unsupported-media-type' }, 415, origin)
  }
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'body-too-large' }, 413, origin)
  }
  let text: string
  try {
    text = await request.text()
  } catch {
    return json({ ok: false, error: 'invalid-json' }, 400, origin)
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'body-too-large' }, 413, origin)
  }
  let body: Record<string, unknown>
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not-object')
    body = parsed as Record<string, unknown>
  } catch {
    return json({ ok: false, error: 'invalid-json' }, 400, origin)
  }

  const parsed = parseBody(body, resolved.now())
  if (parsed.kind === 'bot') return json({ ok: true }, 200, origin) // never tip off bots
  if (parsed.kind === 'invalid') return json({ ok: false, error: parsed.error }, 400, origin)
  const msg = parsed.msg

  const apiKey = (env.RESEND_API_KEY ?? '').replace(/\s+/g, '')
  const to = (env.CONTACT_TO_EMAIL ?? '').trim()
  if (!apiKey || !EMAIL_RE.test(to)) {
    // Not configured yet: honest 503 so the form shows its mailto fallback.
    return json({ ok: false, error: 'contact-not-configured' }, 503, origin)
  }

  if (await rateLimited(request, resolved)) {
    return json(
      { ok: false, error: 'rate-limited', detail: 'Too many messages just now. Please wait a little and try again.' },
      429,
      origin,
      { 'Retry-After': '3600' },
    )
  }

  const turnstileSecret = (env.TURNSTILE_SECRET_KEY ?? '').replace(/\s+/g, '')
  if (turnstileSecret) {
    const token = typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : ''
    const remoteIp = request.headers.get('cf-connecting-ip')?.trim() || null
    if (!(await verifyTurnstile(turnstileSecret, token, remoteIp, resolved.fetchFn))) {
      return json({ ok: false, error: 'verification-failed' }, 403, origin)
    }
  } else {
    console.warn('contact: TURNSTILE_SECRET_KEY unset, skipping Turnstile verification')
  }

  const fromRaw = (env.CONTACT_FROM_EMAIL ?? '').trim()
  const from = fromRaw ? (fromRaw.includes('<') ? fromRaw : `KH-TECH Website <${fromRaw}>`) : DEFAULT_FROM
  const subject = `Project enquiry from ${headerSafe(msg.name).slice(0, 80)}`
  const textBody = [
    `New project enquiry from the KH-TECH portfolio contact form.`,
    ``,
    `Name: ${msg.name}`,
    `Email: ${msg.email}`,
    ``,
    msg.message,
    ``,
    `Reply directly to this email to answer ${msg.name}.`,
  ].join('\n')
  const htmlBody = [
    `<p>New project enquiry from the KH-TECH portfolio contact form.</p>`,
    `<p><strong>Name:</strong> ${escapeHtml(msg.name)}<br />`,
    `<strong>Email:</strong> ${escapeHtml(msg.email)}</p>`,
    `<p>${escapeHtml(msg.message).replaceAll('\n', '<br />')}</p>`,
    `<p>Reply directly to this email to answer ${escapeHtml(msg.name)}.</p>`,
  ].join('\n')

  let res: Response
  try {
    res = await resolved.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'KH-TECH-Contact-Form',
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: msg.email,
        subject,
        text: textBody,
        html: htmlBody,
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(RESEND_TIMEOUT_MS) : undefined,
    })
  } catch (err) {
    // Safe diagnostics only: error class, never key or visitor data.
    const errName = err instanceof Error ? err.name : 'unknown'
    const errMsg = err instanceof Error ? err.message.replace(/[^\w .:-]/g, '').slice(0, 120) : ''
    console.error('contact: Resend request failed', errName, errMsg)
    // Generic 502 only: provider/network detail stays in the server log.
    return json({ ok: false, error: 'send-failed' }, 502, origin)
  }
  if (!res.ok) {
    // Log provider status + Resend error name/message server-side for
    // diagnosis (emails redacted); visitors get only a generic 502.
    let name = ''
    let message = ''
    try {
      const data = (await res.json()) as { name?: unknown; message?: unknown }
      if (typeof data.name === 'string') name = data.name.slice(0, 100)
      if (typeof data.message === 'string') {
        message = data.message.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]').slice(0, 300)
      }
    } catch { /* non-JSON provider body: status alone still helps */ }
    console.error('contact: Resend rejected send', res.status, name, message)
    return json({ ok: false, error: 'send-failed' }, 502, origin)
  }
  return json({ ok: true }, 200, origin)
}
