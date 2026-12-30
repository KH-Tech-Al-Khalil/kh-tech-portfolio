# KH-TECH Dashboard

Web content manager for the KH-TECH portfolio. Edits every field of
`apps/portfolio/src/data/content.json` (via the shared types in
`packages/shared`) and publishes by committing to GitHub, which triggers
the GitHub Pages deploy of the portfolio. The dashboard itself is hosted
separately on Cloudflare Pages behind a login gate —
**https://kh-tech-dashboard.pages.dev** (team only; it is not part of
the public GitHub Pages site).

## Develop

```bash
npm install
npm run dev        # Vite dev server
npm run build      # vue-tsc --noEmit && vite build
npm run preview    # serve dist/
npm run typecheck
```

Deploy base path: `VITE_BASE=/ npm run build` (root of its own
Cloudflare Pages site; also the default for local dev).

## How it works

- Drafts autosave to `localStorage` (`kh-tech-draft`); on load the draft
  is restored, otherwise seed content is shown.
- GitHub settings (owner / repo / branch / paths — preset to
  `KH-Tech-Al-Khalil/kh-tech-portfolio`, editable for forks/renames; first run
  only needs a PAT) + token live in
  `localStorage` (`kh-tech-github`) and are sent to `api.github.com`
  and to the KH-TECH dashboard server
  (`kh-tech-dashboard.pages.dev`) — the login gate and the owner-only
  Licenses section re-validate the token with GitHub server-side.
  It is never committed to the repo. Create a fine-grained PAT scoped to that one
  repository with **Contents: Read and write** — see the in-app
  Settings / Help section for step-by-step instructions.
- **Load from GitHub** fetches and normalizes `content.json` from the
  base branch (remembering its blob SHA). Image uploads commit to
  `apps/portfolio/public/images/<subdir>/` and are referenced as
  `/images/<subdir>/<name>`.
- **Publish modes** (Publish / GitHub → Publish mode):
  - *Direct* (default, owner): **Publish** commits straight to the base
    branch; Pages redeploys (409 = someone else published first; load
    again). Token needs **Contents: Read and write**.
  - *Pull request* (team member): **Submit for review** commits content
    and image uploads to the member's own `content/<login>` branch and
    opens/updates a pull request into the base branch; the owner
    reviews and merges, and only then does the site redeploy. Token
    needs **Contents + Pull requests: Read and write**. The branch is
    created from base HEAD when missing, reused while its PR is open,
    and reset to base HEAD only when it exactly matches a closed/merged
    PR head (pending unreviewed work is never wiped).
- Validation (`validateContent` from `@kh-tech/shared`) runs live;
  errors block publishing, warnings don't.
- **Projects** ask two separate taxonomy questions (options, labels and
  helper text come from `@kh-tech/shared`, so the portfolio shows exactly
  the same wording): *Project type — what we did* (`UI/UX Design only`,
  `Web Front-End`, `Mobile App`, `UI/UX + Web Front-End`,
  `UI/UX + Mobile App`, `UI/UX + Mobile-First Web App`, `Full Product`)
  and *Platform / technology*
  (`Vue`, `React`, `React Native`, `Flutter`, `Figma / UI design`,
  `Other`). For example, design-only work is usually
  `UI/UX Design only + Figma / UI design`; a Flutter app KH-TECH also
  designed is `UI/UX + Mobile App + Flutter`; a phone-shaped app
  interface built with React for the browser is
  `UI/UX + Mobile-First Web App + React`. Legacy content values
  migrate on load (`frontend` → `web-frontend`, platform `uiux` →
  `figma`). See the in-app Help section for the full guide.

## Install as an app (PWA)

The deployed dashboard is an installable Progressive Web App — the
recommended way to manage the portfolio from a phone:

- **Android (Chrome):** open the dashboard URL, then use the in-app
  **Install app** banner, or Chrome menu (⋮) → **Install app** /
  **Add to Home screen**. It installs as **KH-TECH** with its own icon,
  full-screen, with long-press shortcuts to Projects and Publish.
- **iOS (Safari):** Share → **Add to Home Screen**.
- **Offline:** after the first visit the app shell is cached, so the
  dashboard opens and drafts keep autosaving without a connection.
  Loading/publishing to GitHub still needs internet (the app shows an
  offline notice); `api.github.com` requests are never cached.
- **Updates:** when a new dashboard version deploys, the app shows
  "A new dashboard version is ready — Reload" instead of silently
  swapping UI mid-edit. Drafts survive updates (they live in
  `localStorage`, not in the cache).

Implementation notes: `public/manifest.webmanifest` uses relative
`start_url`/`scope` so it works under any base path; `pwa-plugin.ts`
generates `sw.js` (precache list + version from the build) and copies
the icons in `apps/dashboard/assets/` into `dist/icons/`. The Expo
mobile app was archived in favor of this PWA on 2026-12-24, then
**revived on 2026-12-29 as a standalone project outside this repo**
(EAS builds, PWA feature parity) — the PWA remains the zero-install
mobile manager alongside it. The service worker registers only on http(s)
production builds, so the Electron desktop build (`file://`) is
unaffected. Section deep links use hashes (`#/projects`, `#/publish`).

## Team publishing (secure, per-member)

Each team member uses **their own GitHub account and their own token** —
never share the owner's PAT.

1. Owner gives each member **Write** access to the repository
   (organisation membership or a collaborator invitation) **and** adds
   their personal username in Publish / GitHub → **Team access**
   (the gate allowlist) — both are required to sign in.
2. Each member creates a fine-grained PAT from their own account:
   only this repository, **Contents: Read and write** +
   **Pull requests: Read and write**, with an expiry (e.g. 90 days).
3. On their own device they open https://kh-tech-dashboard.pages.dev,
   sign in at the login gate with their token, paste the same token in
   Publish / GitHub, and Test connection. A verified team member is
   automatically forced into **Pull request** mode with locked
   repository settings (shows "Publishing as @login" and their
   `content/<login>` branch).
4. **Submit for review** opens a PR; the owner reviews/merges on
   GitHub. Re-submitting updates the same open PR.
5. Revoking a member, completely: (a) remove them in **Team access**
   and save — the repo `allowlist.json` is authoritative and the
   `ALLOWED_LOGINS` env fallback is trimmed to owner-only, so
   dashboard sign-in stops within about a minute with no wrangler
   edit; (b) remove their organization/collaborator **Write** access,
   so their token fails the gate's push-access check and can no
   longer publish or open content PRs; (c) if they have an open
   content PR or `content/<login>` branch you do not want, close /
   delete it on GitHub. Nobody else is affected. (A token itself can
   only be revoked by its owner in their GitHub settings — steps
   (a)+(b) make it useless for KH-TECH either way.)

Branch protection on `main` (repo → Settings → Branches): require a
pull request before merging, require **1 approval** and **review from
Code Owners** (`.github/CODEOWNERS` assigns everything to
`@khalilSarme`), dismiss stale approvals, block force pushes and
deletions — with the owner allowed to bypass (admin bypass) so Direct
mode keeps working for them.

## Standalone hosting behind the login gate (Cloudflare Pages)

The dashboard builds as its own site at root base
(`VITE_BASE=/ npm run build`) for Cloudflare Pages
(`wrangler.jsonc`, `public/_headers`, `public/_redirects`), where
Pages Functions in `functions/` gate every route behind a team login:
members sign in with their own GitHub PAT, validated server-side
against the owner-managed allowlist (`allowlist.json`, edited in
Publish / GitHub → Team access — authoritative when readable;
`ALLOWED_LOGINS` is an owner-only fallback for when it is not) and
repo push access. Full
setup, member steps and cutover checklist:
[`docs/dashboard-gate.md`](../../docs/dashboard-gate.md).

## Licenses (owner only)

The **Licenses** section is the KH-TECH License Manager admin:
issue keys (`KHT-XXXX-XXXX-XXXX-XXXX`, shown once — trial,
subscription or perpetual, with activation limits and optional
domain binding), search/filter, revoke/reactivate/renew-convert/
delete, activation tracking and the SDK public key. It talks to the
license admin API in `functions/` (Cloudflare Pages Functions + D1),
authenticated by the gate cookie with the owner check enforced
server-side; members never see it. Client products embed
`packages/license-sdk`. Full guide:
[`docs/license-manager.md`](../../docs/license-manager.md).

## Contact-form relay

The same Pages project hosts the portfolio contact form's relay:
`POST /api/contact` is the gate's one public form endpoint (exact
path only), forwarding enquiries through Resend to the owner's inbox
with origin checks, honeypot/timing spam controls and rate limits.
Live since 2026-12-29. `RESEND_API_KEY` is a Pages secret set in the
Cloudflare dashboard UI; `CONTACT_TO_EMAIL` is a plain var in
`wrangler.jsonc`. See [`docs/contact-form.md`](../../docs/contact-form.md).

## Lazy loading & skeletons

Dashboard sections are code-split and load on demand behind section
skeleton placeholders (`SectionSkeleton`), images lazy-load near the
viewport with skeleton placeholders (`LazyImage`), and the service
worker precaches only the app shell — so the PWA installs and opens
fast, and heavy sections cost nothing until opened.
