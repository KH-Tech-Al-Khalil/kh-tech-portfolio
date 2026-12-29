# Portfolio contact form (direct send via Resend)

The portfolio is static (GitHub Pages), so its contact form posts to a
Cloudflare Pages Function on the dashboard project, which relays the
message through [Resend](https://resend.com) to the owner's inbox.
Visitors never leave the page; the old `mailto:` link remains only as a
fallback if sending fails.

```
Portfolio form ──POST JSON──▶ https://kh-tech-dashboard.pages.dev/api/contact
                              (apps/dashboard/functions/api/contact.ts)
                              ──Resend API──▶ owner inbox (reply_to = visitor)
```

## Required Pages environment variables

Set on the `kh-tech-dashboard` Pages project (production). Because
`apps/dashboard/wrangler.jsonc` manages the project config, add the
secret with Wrangler rather than the dashboard UI:

```sh
cd apps/dashboard
npx wrangler pages secret put RESEND_API_KEY --project-name kh-tech-dashboard
```

| Variable | Required | Value |
| --- | --- | --- |
| `RESEND_API_KEY` | yes (secret) | Resend **sending-only** API key |
| `CONTACT_TO_EMAIL` | yes | Inbox that receives enquiries |
| `CONTACT_FROM_EMAIL` | no | Sender; default `KH-TECH Website <onboarding@resend.dev>` |
| `CONTACT_ALLOWED_ORIGIN` | no | Single allowed browser origin; default `https://kh-tech-al-khalil.github.io` |

Until `RESEND_API_KEY` and `CONTACT_TO_EMAIL` are set, the endpoint
answers `503 contact-not-configured` and the form shows its mailto
fallback — nothing breaks, it just is not live yet.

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
- CORS/origin: only the portfolio origin may post; other or missing
  origins get `403`.
- Validation: name 1–100 chars, email format, message 10–5000 chars,
  JSON only, 16 KB body cap.
- Spam: honeypot field + minimum fill time (bots get a fake `200`,
  nothing is sent), per-IP rate limit 5/hour and a global cap of
  100/day (Cache API counters, IPs stored only as SHA-256 hashes).
- The API key lives only in Pages env, is never logged or returned,
  and provider errors are mapped to a generic `502`.
- All visitor input is HTML-escaped in the email body and stripped of
  control characters in the subject; `reply_to` is the visitor, so
  answering is a normal email reply.

## Portfolio side

`apps/portfolio/src/views/ContactView.vue` posts to
`VITE_CONTACT_ENDPOINT` (build-time override) or the default above,
with sending/sent/failed states; typed text survives a failure and the
mailto fallback is offered.
