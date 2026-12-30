# Dashboard login gate (Cloudflare Pages Functions)

Goal: the dashboard at `https://kh-tech-dashboard.pages.dev` is reachable
**only** by KH-TECH team members Khalil authorizes. The portfolio stays
public; the dashboard is not part of the public GitHub Pages deploy
(verified live 2026-12-24).

Cloudflare Access was the first choice, but activating Zero Trust
demanded a payment card, which Khalil declined. This gate replaces it:
no OAuth app, no server secret, no card.

## How it works

Pages Functions in `apps/dashboard/functions/`:

- `_middleware.ts` protects **every** route (HTML shell, JS, CSS,
  `sw.js`). Unauthenticated page loads redirect to `/login`;
  unauthenticated asset requests get `401`. Only exact paths are
  public: `/login`, `/auth/login`, `/auth/logout`,
  `/manifest.webmanifest`, `/favicon.ico`, the three exact PWA icon
  files (`/icons/icon-1024.png`, `/icons/maskable-1024.png`,
  `/icons/apple-touch-icon.png` — never the whole `/icons/` prefix),
  the three license endpoints (`/api/license/activate`,
  `/api/license/validate`, `/api/license/public-key`), and the
  portfolio contact-form relay (`/api/contact` — exact path only; the
  handler itself enforces the portfolio origin, validation,
  honeypot/timing spam controls and rate limits, and exposes no
  dashboard data or actions; see `docs/contact-form.md`). Any path
  containing `%` or a backslash is never public, so encoded traversal
  tricks cannot slip through. `public/_routes.json`
  (`include: ["/*"]`) makes sure the middleware also runs for static
  assets.
- `/login` is a self-contained English-only page served by a
  function. The member pastes **their own** GitHub fine-grained PAT —
  the same token they use for publishing.
- `POST /auth/login` validates the token server-side against GitHub:
  1. `GET /user` — whose token is this?
  2. The login must be on the allowlist: `allowlist.json` at the repo
     root (owner-managed from the dashboard, see below), fetched from
     `raw.githubusercontent.com/<repo>/main/allowlist.json` and cached
     ~60 seconds. **When the repo file can be read (fresh or
     last-known stale), it is authoritative** — plus the owner login
     (`OWNER_LOGIN`, default `khalilSarme` — the human owner, not the
     `KH-Tech-Al-Khalil` organization), who can never be locked out.
     The `ALLOWED_LOGINS` env var is only a fallback for when the file
     is absent/unreachable with no stale copy, and it has been trimmed
     to **owner-only**, so it grants nobody else access. Removing a
     member in Team access therefore really revokes their gate access
     (within about a minute); there is no second list to update.
  3. `GET /repos/KH-Tech-Al-Khalil/kh-tech-portfolio` must report
     `permissions.push: true` (owner and Write collaborators pass;
     a token not scoped to the repo gets 404 → denied).
- On success the token is stored in the `__Host-kh_auth` cookie
  (`HttpOnly; Secure; SameSite=Strict; Path=/`, no `Domain`, 30 days —
  the `__Host-` prefix means a subdomain cannot overwrite it).
  **One-time effect of the rename:** existing `kh_auth` cookies are no
  longer read, so every member signs in once more after this deploy.
  Middleware
  re-validates it per request, with the result cached in the Cache API
  for ~5 minutes keyed by a **hash** of the token (the token itself is
  never stored or logged; the cache holds only the GitHub login).
- **Failed** login attempts are rate-limited per IP (10 failures per
  10 minutes → `429`); successful logins never count, and a GitHub
  outage (502) does not count either. Best-effort via the Cache API,
  keyed only on `cf-connecting-ip` (set by Cloudflare;
  `x-forwarded-for` is spoofable and ignored — without
  `cf-connecting-ip`, e.g. local dev, all attempts share one bucket).
- `POST /auth/logout` checks `Origin`/`Sec-Fetch-Site` when the
  browser sends them (must be same-origin), on top of
  `SameSite=Strict`. `POST /auth/login` deliberately has **no** origin
  check: it is authenticated by the secret token in the body, and an
  origin check there broke legitimate mobile/PWA sign-ins (the cookie
  it sets is still `SameSite=Strict`).
- Gate JSON/redirect responses carry `nosniff`, `X-Frame-Options:
  DENY`, CSP `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`
  and HSTS. Static responses get the same via `public/_headers`
  (which also marks hashed `/assets/*` as `private, immutable` so
  shared caches never store gated assets).
- `POST /auth/logout` (sidebar **Log out** button) clears the gate
  cookie and drops the cached validation for that device. The
  dashboard client then also clears the stored GitHub token
  (`kh-tech-github`), the autosaved draft (`kh-tech-draft`),
  `sessionStorage`, and all Cache Storage caches (the cached app
  shell included), so nothing usable survives logout on a shared
  device; only the theme preference is kept. The button asks for
  confirmation first — publish or export before logging out if there
  is unpublished work, because the draft is erased.

PWA/service worker: `/login` and `/auth/*` are network-only and never
cached, and a redirect to `/login` can never overwrite the cached app
shell. Offline, the installed PWA still opens from cache with local
drafts (device-local only); the gate is re-checked on the next online
navigation. Manifest `start_url`/`scope` are relative (`.`) and work
at the site root.

## Member login steps

Prerequisites (Khalil does these once per member):

1. Give them **Write access** to `KH-Tech-Al-Khalil/kh-tech-portfolio`
   (organization membership, or a collaborator invitation they accept).
2. Add their GitHub username in the dashboard under
   **Publish / GitHub → Team access** (see below). Both are required:
   the list alone or the invitation alone is not enough.

Each member, on their own device:

1. Create their own fine-grained PAT (GitHub → Settings → Developer
   settings → Fine-grained tokens): **Resource owner =
   `KH-Tech-Al-Khalil`**, repository access = only `kh-tech-portfolio`;
   permissions **Contents: Read and write** and **Pull requests: Read
   and write**; set an expiry (e.g. 90 days). Never use or share
   Khalil's token.
2. Open `https://kh-tech-dashboard.pages.dev` → the login page appears
   → paste the token → **Sign in**. The dashboard opens and stays
   signed in for 30 days on that device.
3. Install the PWA from this URL (Chrome → Install app); remove the
   old GitHub Pages shortcut afterwards.
4. In Publish / GitHub, enter the same token. Publish mode is not a
   member choice: identity is resolved from the token, members are
   pinned to the canonical settings and forced into pull-request mode,
   and direct publishing is owner-only and fail-closed.
5. When the token expires, create a new one and sign in again with it
   (both at the gate and in Publish / GitHub).

## Adding / removing a member (owner-managed allowlist)

Khalil controls the list himself — no code edits, no redeploy:

1. Sign in to the dashboard and open **Publish / GitHub**.
2. The **Team access** card appears only for the repo
   owner (connected token login == owner). It lists current logins
   with avatars; the owner row cannot be removed.
3. Type the member's GitHub username → **Add** (the dashboard verifies
   the account exists and normalizes the case) → **Save**. Removing:
   **Remove** next to the member → confirm → **Save**.
4. Saving commits `allowlist.json` to `main` with the owner's token.
   The gate re-reads it within **about a minute** (60s cache), so
   additions and removals take effect without a redeploy.

The file is plain JSON at the repo root and can also be edited on
GitHub directly:

```json
{ "logins": ["khalilSarme", "esmaeelkhalil64-sudo", "mobile-dev-login"] }
```

Fail-safe: when `allowlist.json` can be read (fresh, or last-known
stale during a raw-GitHub outage) it is the authoritative list, plus
the owner login. `ALLOWED_LOGINS` in `apps/dashboard/wrangler.jsonc`
is only the fallback for when the file is missing (404) or
unreachable with no stale copy, and it is trimmed to **owner-only** —
so removing a member in Team access alone **does** revoke their gate
access, and no wrangler edit is part of revocation. If the file is
missing, fallback + owner still apply — Khalil can never lock
himself out, and no member keeps access through the fallback.
If fetching it fails
(network error, 5xx, malformed JSON), the **last-known list** is
served from cache for up to 24 hours instead of suddenly dropping
every member; a successful fetch always replaces it, so removals
still apply within about a minute whenever GitHub raw is reachable.
Gate fetches to GitHub/raw time out after 5 seconds, and a GitHub
rate-limit response (403 with `x-ratelimit-remaining: 0` /
`Retry-After`, or 429) is treated as an upstream failure (502/503,
session cookie kept), never as a bad token. `ALLOWED_LOGINS` in `apps/dashboard/wrangler.jsonc` is
now only that fallback, not the day-to-day list.

Members cannot add themselves: `allowlist.json` lives on `main`,
which is branch-protected with required CODEOWNERS review, so a
member's only route is a PR that Khalil reviews and merges. The Team
access card itself is hidden for non-owners.

For full revocation: (1) remove the member in Team access and save
(gate access ends within about a minute; the `ALLOWED_LOGINS`
fallback is owner-only, so nothing else needs editing there), and
(2) remove their organization/collaborator Write access, so their
token also fails the push-access check and can no longer publish or
open content PRs. Nobody else is affected. (The standalone mobile
app's Team access card edits the same canonical `allowlist.json`.)

## Cloudflare Pages project settings (already created)

- Project `kh-tech-dashboard`, production branch `main`
- Root directory `apps/dashboard`, build command `npm run build`,
  output `dist`, build environment variable `VITE_BASE=/`
- Functions deploy automatically from `apps/dashboard/functions/`
  with the same Git integration — no extra setup for the gate itself.
  (The contact-form relay on the same project uses one Pages secret,
  `RESEND_API_KEY`, set in the Cloudflare dashboard UI — see
  `docs/contact-form.md`.)
- Preview deployments are **disabled** in the Cloudflare project
  settings (preview branch = none, production from `main` only), and
  `wrangler.jsonc` deliberately has no `preview_database_id`, so a
  preview could never share the production license D1. That toggle
  lives only in Cloudflare, not in this repo — if previews are ever
  re-enabled, re-check both the gate and the D1 binding there.

## Security notes and limits (vs Cloudflare Access)

- **What it stops:** anyone without an allowlisted team token cannot
  load the dashboard HTML/JS/CSS at all — the URL alone is useless,
  and the site is `noindex`. This is server-side enforcement, not
  obscurity.
- **Token in cookie:** the member's PAT sits in an HttpOnly cookie
  (JavaScript cannot read it; `SameSite=Strict` blocks cross-site
  sending). If a device is stolen while unlocked, the cookie could be
  extracted by someone with full device access — same risk class as
  the token saved in the dashboard settings. Mitigations: short token
  expiry, repo-scoped fine-grained token, branch protection (members
  can only open PRs), revoke the token on GitHub to kill access
  instantly.
- **Validation cache:** a revoked/expired token may keep passing the
  gate for up to ~5 minutes (cache TTL); publishing would still fail
  at GitHub immediately. Allowlist removal takes effect within
  ~1 minute (the cached validation re-checks the current list).
- **Rate limiting** is best-effort (Cache API is per-datacenter and
  eventually consistent) — enough to blunt guessing, and tokens are
  long random strings, so guessing is not a realistic vector.
- **No identity provider / MFA** beyond GitHub's own account security
  and the token itself. Cloudflare Access would add email/GitHub SSO
  and central session revocation; if Khalil later adds a payment
  method, Access can be layered in front without code changes.
- **GitHub dependency:** if the GitHub API is unreachable, the gate
  fails closed (`503`, cookie kept) rather than letting anyone in.
- Preview deployments are disabled (Cloudflare project setting, see
  above). If they are ever re-enabled, previews run the same functions
  and gate, but old dashboard builds would accumulate on guessable
  subdomains and must not receive the production D1 binding.
- **SPA fallback:** `public/_redirects` keeps the `/* /index.html 200`
  fallback. Cloudflare Pages `_redirects` does not support 404
  rewrites, so explicit 404 rules for `/icons/*`, `/api/*`, `/auth/*`
  cannot be expressed there; the gate middleware (exact public-path
  list above) is what stops unauthenticated requests under those
  prefixes from ever receiving the app shell.

## Cutover checklist (only after the gate verifies live)

- [x] Incognito: `https://kh-tech-dashboard.pages.dev` redirects to
      `/login`; assets return 401; Khalil signed in with his token and
      Load from GitHub succeeded (verified 2026-12-24).
- [x] Add Esmaeel in Publish / GitHub → Team access (done; he is in
      `allowlist.json` and the organization).
- [ ] Add the mobile developer (Mohammad) in Team access + give Write
      access, member signs in + installs PWA/mobile app (not yet
      confirmed).
- [x] Remove the dashboard build/assembly from
      `.github/workflows/deploy-pages.yml` (portfolio only).
- [x] Update README links: dashboard URL →
      `https://kh-tech-dashboard.pages.dev` (login-gated).
- [x] Confirm the old URL
      `https://kh-tech-al-khalil.github.io/kh-tech-portfolio/dashboard/`
      returns 404 (verified after cutover).
- [ ] Optional later: custom domain for the dashboard; layer
      Cloudflare Access if a payment method is ever added. Making the
      GitHub repo private is **not** a drop-in change: the gate fetches
      `allowlist.json` unauthenticated from
      `raw.githubusercontent.com`, which fails for a private repo
      (with the `ALLOWED_LOGINS` fallback trimmed to owner-only,
      members would lose gate access once the last-known cache
      expires), and GitHub Pages on a private repo needs a paid plan
      — both would need rework first.
