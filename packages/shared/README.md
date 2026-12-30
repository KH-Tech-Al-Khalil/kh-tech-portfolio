# @kh-tech/shared

Single source of truth for the KH-TECH content model, shared by the
portfolio, the web dashboard/PWA and the desktop app (all alias
`@kh-tech/shared` to `src/index.ts` in their Vite configs), and
vendored into the standalone Expo mobile app (see below).

## What's in here

- `src/types.ts` — the content model (`PortfolioContent`: site, seo,
  theme, services, process, team, projects, testimonials), the
  project taxonomy (`PROJECT_CATEGORIES` / `PROJECT_PLATFORMS` with
  labels and descriptions — including `uiux-mobile-web`, UI/UX +
  Mobile-First Web App), taxonomy combination hints, and the GitHub
  publish settings types/defaults.
- `src/validate.ts` — `normalizeContent` (defaults + legacy-value
  migration, so older content/drafts keep loading),
  `validateContent`, and the content-health report.
- `src/factories.ts` — `empty*()` creators, `slugify`, `uid`,
  reorder helpers.
- `src/seed.ts` — seed content (real services/process defaults;
  team/projects/testimonials empty; placeholder email flagged by
  validation until replaced). Only a reset starting point — live
  content is `apps/portfolio/src/data/content.json`.
- `test/` — validation/normalization tests.

Raw taxonomy values are never rendered; every surface shows the
human labels defined here, so wording changes happen in this package
only.

## Develop

```bash
npm install
npm test          # node --import tsx --test test/*.test.ts
npm run typecheck # tsc --noEmit
```

## Vendoring sync (mobile app)

The standalone Expo mobile app (maintained outside this repo) cannot
import this package, so it vendors a copy in its `src/shared/`. When
anything in `src/` changes here:

1. Copy `packages/shared/src/*.ts` over the mobile project's
   `src/shared/` (`types.ts`, `validate.ts`, `factories.ts`,
   `seed.ts`, `index.ts`) — edit here first, never in the vendored
   copy, or the two will drift.
2. In the mobile project run `npm run typecheck` (and
   `npx expo export --platform android` to verify bundling) and fix
   any call sites the model change affected.
3. Bump the mobile app version if the change is user-visible, and
   note the sync in its README status.
