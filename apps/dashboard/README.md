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
