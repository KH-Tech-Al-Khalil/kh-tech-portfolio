# Portfolio contact form (direct send via Resend)

**Live since 2026-12-29** (verified with a real test send that day):
the portfolio contact / start-a-project form sends directly from the
page instead of opening the visitor's mail app. The portfolio is
static (GitHub Pages), so its contact form posts to a Cloudflare
Pages Function on the dashboard project, which relays the message
through [Resend](https://resend.com) to the owner's inbox. Visitors
never leave the page; the old `mailto:` link remains only as a
fallback if sending fails.

```
Portfolio form ──POST JSON──▶ https://kh-tech-dashboard.pages.dev/api/contact
                              (apps/dashboard/functions/api/contact.ts)
                              ──Resend API──▶ owner inbox (reply_to = visitor)
```

## Required Pages environment variables

Set on the `kh-tech-dashboard` Pages project (production). The two
kinds of value live in two different places:

- **`RESEND_API_KEY` is a Pages secret set in the Cloudflare
  dashboard UI** (Pages project → Settings → Variables and Secrets →
  add as a **secret**/encrypted value for production). That works
  even though `apps/dashboard/wrangler.jsonc` manages the rest of the
  project config — secrets are not stored in that file and are not
  overwritten by it. (The Wrangler equivalent,
  `npx wrangler pages secret put RESEND_API_KEY --project-name kh-tech-dashboard`,
  also works if you prefer the CLI.)
- **`CONTACT_TO_EMAIL` is a plain var in
  `apps/dashboard/wrangler.jsonc`** (`vars` block), so it is versioned
  with the repo; change it there and redeploy rather than editing it
  in the dashboard UI, where the wrangler-managed config would
  overwrite it.

| Variable | Required | Value |
| --- | --- | --- |
| `RESEND_API_KEY` | yes (secret) | Resend **sending-only** API key |
| `CONTACT_TO_EMAIL` | yes (wrangler var) | Inbox that receives enquiries |
| `CONTACT_FROM_EMAIL` | no | Sender; default `KH-TECH Website <onboarding@resend.dev>` |
| `CONTACT_ALLOWED_ORIGIN` | no | Allowed browser origins, comma-separated; default `https://kh-tech-al-khalil.github.io,https://kh-tech-portfolio.pages.dev` |
| `TURNSTILE_SECRET_KEY` | yes in production (secret) | Cloudflare Turnstile secret for the contact widget; when set, submissions without a valid token get `403 verification-failed` |

Both are set in production (live since 2026-12-29). If either were
removed, the endpoint would answer `503 contact-not-configured` and
the form would show its mailto fallback — nothing breaks, direct
sending just stops until they are restored.

## Resend test-sender limitation

Without a verified custom domain, Resend only allows sending **from**
`onboarding@resend.dev` and only **to** the email address that owns the
Resend account. Create the Resend account with the same inbox that
should receive enquiries and set `CONTACT_TO_EMAIL` to that address.

Upgrade path: verify a custom domain in Resend (DNS records), then set
`CONTACT_FROM_EMAIL=KH-TECH <hello@your-domain>` — no code change, and
`CONTACT_TO_EMAIL` can then be any inbox.

## Security controls

- The gate middleware exposes exactly one new public path,
  `/api/contact`; every dashboard route stays login-gated.
- CORS/origin: only allowlisted portfolio origins may post (GitHub
  Pages and Cloudflare Pages by default, or the comma-separated
  `CONTACT_ALLOWED_ORIGIN` list); the request `Origin` is echoed in
  `Access-Control-Allow-Origin` only when allowlisted, and other or
  missing origins get `403` with no CORS header.
- Validation: name 1–100 chars, email format, message 10–5000 chars,
  JSON only, 16 KB body cap.
- Spam: Cloudflare Turnstile (Managed widget on the portfolio
  hostname; the Function verifies the single-use token server-side
  via `siteverify` before relaying, failing closed on rejection,
  missing token, or network error), honeypot field + minimum fill
  time (bots get a fake `200`, nothing is sent), per-IP rate limit
  5/hour and a global cap of 100/day (Cache API counters, IPs stored
  only as SHA-256 hashes). If `TURNSTILE_SECRET_KEY` is unset
  (local/preview), verification is skipped with a warning log.
- The API key lives only in Pages env, is never logged or returned,
  and provider errors are mapped to a generic `502`.
- All visitor input is HTML-escaped in the email body and stripped of
  control characters in the subject; `reply_to` is the visitor, so
  answering is a normal email reply.

## Portfolio side

`apps/portfolio/src/views/ContactView.vue` posts to
`VITE_CONTACT_ENDPOINT` (build-time override) or the default above,
with sending/sent/failed states; typed text survives a failure and the
mailto fallback is offered. The Turnstile script loads lazily when the
contact view mounts, renders in a reserved-height slot (no layout
shift) matching the site theme, and the submit button stays disabled
until a token is ready; the widget resets after every submit attempt
(tokens are single-use). If the script is blocked, the form says so
honestly and offers a retry plus the mailto fallback — it never sends
without a token. Site key is public and overridable at build time via
`VITE_TURNSTILE_SITE_KEY`.
