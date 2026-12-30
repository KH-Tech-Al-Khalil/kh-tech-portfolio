# KH-TECH Portfolio

Public portfolio site (Vue 3.5 + Vite 6 + TypeScript + Tailwind CSS v4 + vue-router 4).

**Live:** https://kh-tech-portfolio.pages.dev/
(Cloudflare Pages, git-connected: auto-deploys on every push to
`main` — including content publishes from the dashboard.
The old GitHub Pages mirror is disabled.)

## Develop

```bash
npm install
npm run dev          # local dev server
npm run build        # typecheck (vue-tsc) + production build → dist/
npm run preview      # serve dist/ locally
npm run typecheck
npm run gen:artwork  # fallback SVG artwork from content.json (see below — not for live projects)
```

## Content

All copy/images come from `src/data/content.json`, normalized through
`normalizeContent()` from `@kh-tech/shared` (`../../packages/shared`).
The dashboard manager commits new versions of that file;
never edit it by hand here. Image paths like `/images/projects/x.svg`
are resolved against Vite's `BASE_URL`, so they work under any
repository name (`/<repo>/`) or at the root of a user-site repo.

Project cards, the Work filters and project pages show the shared
taxonomy labels from `@kh-tech/shared`: project type (what KH-TECH did —
UI/UX Design only, Web Front-End, Mobile App, UI/UX + Web Front-End,
UI/UX + Mobile App, UI/UX + Mobile-First Web App, Full Product) and platform / technology (Vue, React,
React Native, Flutter, Figma / UI design, Other). Work filters only offer
types/platforms present in published projects, and search matches both
labels and descriptions.

`npm run gen:artwork` (`scripts/gen-artwork.mjs`) is a **seed /
fallback** helper, not part of the normal content flow: it reads the
projects in `src/data/content.json` (not the shared seed) and
deterministically generates abstract SVG mockups
(`public/images/projects/<slug>-cover.svg`, `-1/-2/-3.svg`, plus
`og-cover.svg`) for projects that have no real screenshots yet. Real
projects use real screenshots/photos uploaded through the dashboard —
do not run it against live content expecting it to preserve curated
imagery: it overwrites those generated filenames, and its output is
placeholder artwork, never a substitute for real project media.

## Contact form (direct send)

The contact / start-a-project form sends directly from the page
(live since 2026-12-29): `src/views/ContactView.vue` posts JSON to
`VITE_CONTACT_ENDPOINT` (build-time override) or the default
`https://kh-tech-dashboard.pages.dev/api/contact`, a Cloudflare Pages
Function on the dashboard project that relays through Resend to the
owner's inbox (`reply_to` = visitor). Sending/sent/failed states are
shown inline, typed text survives a failure, and a `mailto:` fallback
is offered only if sending fails. Setup, secrets and spam controls:
[`docs/contact-form.md`](../../docs/contact-form.md).

## Lazy loading & skeletons

Images render through `LazyImage` (`src/components/LazyImage.vue`):
they load only near the viewport, show an accent-tinted skeleton
placeholder while loading, and reserve their aspect box so there is
no image layout shift. Gallery thumbnails are the full-size files,
fetched only when scrolled near. Keep new imagery on `LazyImage`
rather than raw `<img>` so the behaviour stays uniform.

## Deploy base path

`vite.config.ts` reads `VITE_BASE` (default `/` for local dev). The
GitHub Pages workflow derives it from the repository name
(`/<repo>/`, or `/` for a `<user>.github.io` repo); the router uses
`import.meta.env.BASE_URL` accordingly.

## Theme

Dark/light toggle persisted in `localStorage` (`kh-tech-theme`) — a stored
visitor choice wins over the site default. Otherwise the default comes from
`content.theme.defaultMode` (`system` follows the OS, live), and the whole
accent palette derives in oklch from `content.theme.accentHue`
(`--accent-hue`, see `src/style.css`; note oklch hue angles differ from HSL).
The `kh-tech-content-head` plugin in `vite.config.ts` injects the theme
defaults, SEO/OG meta and favicon (from `site.logo`) from `content.json`
into `index.html` at build/dev time, and an inline script applies the
resolved mode + hue before first paint — so dashboard theme/SEO edits take
effect on the next deploy with no manual sync. Set `VITE_SITE_URL` (origin,
e.g. `https://owner.github.io`) at build time to make `og:image` absolute
in the static HTML.
