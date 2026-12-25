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

Dark/light toggle persisted in `localStorage` (`kh-tech-theme`),
default from `content.theme.defaultMode`, accent from
`content.theme.accentHue` (`--accent-hue`). An inline script in
`index.html` applies the class before first paint (keep its fallback
in sync if the seed default mode changes).
