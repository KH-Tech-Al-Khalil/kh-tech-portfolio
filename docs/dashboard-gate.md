# Dashboard login gate (Cloudflare Pages Functions)

Goal: the dashboard (private URL supplied by the owner, deliberately not
published in this repository) is reachable **only** by KH-TECH team members
Khalil authorizes. The portfolio stays
public; after the gate verifies live, the dashboard is removed from the
public GitHub Pages deploy.

Cloudflare Access was the first choice, but activating Zero Trust
demanded a payment card, which Khalil declined. This gate replaces it:
no OAuth app, no server secret, no card.

## How it works

Pages Functions in `apps/dashboard/functions/`:

- `_middleware.ts` protects **every** route (HTML shell, JS, CSS,
  `sw.js`). Unauthenticated page loads redirect to `/login`;
  unauthenticated asset requests get `401`. Only `/login`, `/auth/*`,
  `/manifest.webmanifest` and `/icons/*` are public (they reveal
  nothing and the browser needs them for the PWA install prompt).
  `public/_routes.json` (`include: ["/*"]`) makes sure the middleware
  also runs for static assets.
- `/login` is a self-contained bilingual (EN/AR) page served by a
  function. The member pastes **their own** GitHub fine-grained PAT —
  the same token they use for publishing.
- `POST /auth/login` validates the token server-side against GitHub:
  1. `GET /user` — whose token is this?
  2. The login must be on the allowlist: `allowlist.json` at the repo
     root (owner-managed from the dashboard, see below), fetched from
     `raw.githubusercontent.com/<repo>/main/allowlist.json` and cached
     ~60 seconds — unioned with the `ALLOWED_LOGINS` env var and the
     repo owner as a fail-safe fallback.
  3. `GET /repos/khalilSarme/kh-tech-portfolio` must report
     `permissions.push: true` (owner and Write collaborators pass;
     a token not scoped to the repo gets 404 → denied).
- On success the token is stored in the `kh_auth` cookie
  (`HttpOnly; Secure; SameSite=Strict`, 30 days). Middleware
  re-validates it per request, with the result cached in the Cache API
  for ~5 minutes keyed by a **hash** of the token (the token itself is
  never stored or logged; the cache holds only the GitHub login).
- Login attempts are rate-limited per IP (10 per 10 minutes → `429`),
  best-effort via the Cache API.
- `POST /auth/logout` (sidebar **Log out** button) clears the cookie
  and drops the cached validation for that device.

Note: the gate cookie is separate from the dashboard's own settings.
The publishing token saved in Publish / GitHub (localStorage) is not
touched by login/logout — logging out does not erase drafts or
settings on the device.

PWA/service worker: `/login` and `/auth/*` are network-only and never
cached, and a redirect to `/login` can never overwrite the cached app
shell. Offline, the installed PWA still opens from cache with local
drafts (device-local only); the gate is re-checked on the next online
navigation. Manifest `start_url`/`scope` are relative (`.`) and work
at the site root.

## Member login steps

Prerequisites (Khalil does these once per member):

1. Invite them as a **Collaborator with Write access** on
   `khalilSarme/kh-tech-portfolio` (they accept the invitation).
2. Add their GitHub username in the dashboard under
   **Publish / GitHub → Team access** (see below). Both are required:
   the list alone or the invitation alone is not enough.

Each member, on their own device:

1. Create their own fine-grained PAT (GitHub → Settings → Developer
   settings → Fine-grained tokens): repository access = only
   `kh-tech-portfolio`; permissions **Contents: Read and write** and
   **Pull requests: Read and write**; set an expiry (e.g. 90 days).
   Never use or share Khalil's token.
2. Open the private dashboard URL supplied by the owner → the login page
   appears → paste the token → **Sign in**. The dashboard opens and stays
   signed in for 30 days on that device.
3. Install the PWA from this URL (Chrome → Install app); remove the
   old GitHub Pages shortcut afterwards.
4. In Publish / GitHub, enter the same token and pick the publish
   mode (owner: Direct; members: Pull Request). Settings and drafts
   do not transfer from the old origin — publish or export anything
   pending from the old dashboard first.
5. When the token expires, create a new one and sign in again with it
   (both at the gate and in Publish / GitHub).

## Adding / removing a member (owner-managed allowlist)

Khalil controls the list himself — no code edits, no redeploy:

1. Sign in to the dashboard and open **Publish / GitHub**.
2. The **Team access · صلاحيات الفريق** card appears only for the repo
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
{ "logins": ["khalilSarme", "esmaeel-login", "mobile-dev-login"] }
```

Fail-safe: the effective list is `allowlist.json` ∪ `ALLOWED_LOGINS`
env var ∪ repo owner. If the file is missing, malformed or GitHub raw
is unreachable, env + owner still apply — Khalil can never lock
himself out. `ALLOWED_LOGINS` in `apps/dashboard/wrangler.jsonc` is
now only that fallback, not the day-to-day list.

Members cannot add themselves: `allowlist.json` lives on `main`,
which is branch-protected with required CODEOWNERS review, so a
member's only route is a PR that Khalil reviews and merges. The Team
access card itself is hidden for non-owners.

For full revocation also remove the member from the repo
Collaborators; their token then fails the push-access check
immediately.

## Cloudflare Pages project settings (already created)

- Project `kh-tech-dashboard`, production branch `main`
- Root directory `apps/dashboard`, build command `npm run build`,
  output `dist`, build environment variable `VITE_BASE=/`
- Functions deploy automatically from `apps/dashboard/functions/`
  with the same Git integration — no extra setup, no secrets.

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
- Preview deployments (`<hash>.<private-project>.pages.dev`) run the
  same functions and gate — they are protected too.

## Cutover checklist (only after the gate verifies live)

- [x] Incognito: the private dashboard URL redirects to `/login`;
      assets return 401; Khalil signed in with his token and
      Load from GitHub succeeded (verified 2026-12-24).
- [ ] Add Esmaeel + mobile developer in Publish / GitHub → Team
      access, send Collaborator invitations, members sign in +
      install PWA.
- [x] Remove the dashboard build/assembly from
      `.github/workflows/deploy-pages.yml` (portfolio only).
- [x] Hide all dashboard links in READMEs and docs (private URL supplied
      by the owner only).
- [ ] Confirm the old public `/dashboard/` URL on GitHub Pages
      returns 404 after the next Pages deploy.
- [ ] Optional later: custom domain for the dashboard; make the
      GitHub repo private (Cloudflare Pages deploys from private
      repos on the free plan); layer Cloudflare Access if a payment
      method is ever added.
