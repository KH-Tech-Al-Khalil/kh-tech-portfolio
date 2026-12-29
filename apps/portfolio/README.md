# KH-TECH Portfolio

Public portfolio site (Vue 3.5 + Vite 6 + TypeScript + Tailwind CSS v4 + vue-router 4).

## Develop

```bash
npm install
npm run dev          # local dev server
npm run build        # typecheck (vue-tsc) + production build → dist/
npm run preview      # serve dist/ locally
npm run typecheck
npm run gen:artwork  # regenerate SVG artwork in public/images/ from content.json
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
UI/UX + Mobile App, Full Product) and platform / technology (Vue, React,
React Native, Flutter, Figma / UI design, Other). Work filters only offer
types/platforms present in published projects, and search matches both
labels and descriptions.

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
