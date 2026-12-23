# KH-TECH Dashboard

Web content manager for the KH-TECH portfolio. Edits every field of
`apps/portfolio/src/data/content.json` (via the shared types in
`packages/shared`) and publishes by committing to GitHub, which triggers
the GitHub Pages deploy.

## Develop

```bash
npm install
npm run dev        # Vite dev server
npm run build      # vue-tsc --noEmit && vite build
npm run preview    # serve dist/
npm run typecheck
```

Deploy base path: `VITE_BASE=/<repo>/dashboard/ npm run build`
(defaults to `/` for local dev; the Pages workflow derives `<repo>`
from the repository name automatically).

## How it works

- Drafts autosave to `localStorage` (`kh-tech-draft`); on load the draft
  is restored, otherwise seed content is shown.
- GitHub settings (owner / repo / branch / paths — preset to
  `khalilSarme/kh-tech-portfolio`, editable for forks/renames; first run
  only needs a PAT) + token live in
  `localStorage` (`kh-tech-github`) and are sent only to
  `api.github.com`. Create a fine-grained PAT scoped to that one
  repository with **Contents: Read and write** — see the in-app
  Settings / Help section for step-by-step instructions.
- **Load from GitHub** fetches and normalizes `content.json` (remembering
  its blob SHA); **Publish** commits it back (409 = someone else
  published first; load again). Image uploads commit to
  `apps/portfolio/public/images/<subdir>/` and are referenced as
  `/images/<subdir>/<name>`.
- Validation (`validateContent` from `@kh-tech/shared`) runs live;
  errors block publishing, warnings don't.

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
the icons in `apps/dashboard/assets/` into `dist/icons/` (relocated
there when the Expo mobile app was archived to the
`archive/mobile-app` branch — the PWA is the mobile manager now). The service worker registers only on http(s)
production builds, so the Electron desktop build (`file://`) is
unaffected. Section deep links use hashes (`#/projects`, `#/publish`).
