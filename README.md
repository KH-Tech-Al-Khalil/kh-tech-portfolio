# KH-TECH Portfolio

Full-featured portfolio for **KH-TECH** — a UI/UX design + front-end development
duo (Khalil F Sarme, front-end, Hama · Esmaeel M Khalil, UI/UX, Homs) — with a
web **dashboard** and a **mobile app** that manage 100% of the site content.

This is a **standalone repository**. It is not tied to any existing repo or
account: name the repository whatever you like (the examples use
`kh-tech-portfolio`) and everything — the GitHub Pages base path, the
dashboard/mobile publish target — follows from that name and from settings you
enter on first run.

After deploy, for a repo named `<repo>` owned by `<owner>`:

- Live site: `https://<owner>.github.io/<repo>/`
- Dashboard: `https://<owner>.github.io/<repo>/dashboard/`

(If you name the repo `<owner>.github.io`, the site serves at
`https://<owner>.github.io/` and the dashboard at `/dashboard/`.)

## Architecture

```
kh-tech-portfolio/
├── packages/
│   └── shared/            # @kh-tech/shared — single source of truth
│       └── src/
│           ├── types.ts       # content model (A to Z) + GitHub settings types
│           ├── seed.ts        # seed content (real team, sample projects)
│           ├── validate.ts    # normalizeContent + validateContent + health
│           └── factories.ts   # empty*() creators, slugify, uid, reorder
├── apps/
│   ├── portfolio/         # Vue 3 + Vite + TS + Tailwind v4 (public site)
│   │   └── src/data/content.json   # ← THE content file both managers edit
│   ├── dashboard/         # Vue 3 + Vite + TS + Tailwind v4 (web manager)
│   └── mobile/            # Expo + React Native + TS (mobile manager)
└── .github/workflows/
    └── deploy-pages.yml   # builds portfolio at / and dashboard at /dashboard/
```

**How content publishing works (no server, no database):**

1. All content lives in one typed file: `apps/portfolio/src/data/content.json`.
2. The dashboard and the mobile app load that file from GitHub, let you edit
   everything (site/hero, SEO, theme, services, process, team, projects with
   image galleries, testimonials), and **publish by committing the updated
   `content.json`** back to this repo via the GitHub Contents API.
3. That commit triggers the GitHub Pages workflow, which rebuilds the
   portfolio + dashboard and redeploys. Live in ~1–2 minutes.
4. Uploaded images are committed to `apps/portfolio/public/images/...` the
   same way and referenced as `/images/...`.
5. Both managers autosave **offline drafts** (browser `localStorage` /
   phone `AsyncStorage`), so you never lose work before publishing.
6. The publish target (owner / repo / branch / paths) is **configured in each
   manager's settings** and stored only on your device — the code ships with
   placeholder defaults (`your-github-username` / `kh-tech-portfolio`) that
   you replace on first run. Nothing is pinned to a specific account.

## Create the repository & deploy (one-time)

### Option A — GitHub website

1. On GitHub: **New repository** → name it e.g. `kh-tech-portfolio` →
   **do not** initialise it with a README/.gitignore/license (this project
   already has everything) → **Create repository**.
2. Push this project to it:

   ```bash
   cd kh-tech-portfolio
   git remote add origin https://github.com/<owner>/kh-tech-portfolio.git
   git push -u origin main
   ```

   (Starting from the source zip instead of a clone? Run `git init -b main`,
   `git add -A`, `git commit -m "Initial commit"` first.)

### Option B — GitHub CLI

```bash
cd kh-tech-portfolio
gh repo create kh-tech-portfolio --public --source=. --remote=origin --push
```

Use `--private` instead of `--public` if you prefer (note: GitHub Pages on a
private repo requires a paid plan).

### Then enable Pages

3. In the new repo: **Settings → Pages → Build and deployment → Source:
   "GitHub Actions"**.
4. The `deploy-pages.yml` workflow derives the base path from the repository
   name (`/<repo>/`, or `/` for a `<owner>.github.io` repo), builds the
   portfolio at that base and the dashboard at `<base>dashboard/`, assembles
   one Pages artifact (with a `404.html` SPA fallback for deep links), and
   deploys. Every later push to `main` — including content publishes from the
   dashboard/mobile app — redeploys automatically. Renaming the repo later
   just works; update the owner/repo fields in the managers to match.

Keep `apps/*/package-lock.json` committed — CI uses `npm ci`.

## First-run setup: dashboard & mobile

Both managers ship with placeholder GitHub settings. On first run:

1. **Dashboard** (`https://<owner>.github.io/<repo>/dashboard/`) →
   **Publish / GitHub**: set **Owner** to your GitHub username and
   **Repository** to the new repo's name (branch `main`, paths as-is), paste
   your token (below), **Test connection**, then **Load from GitHub**.
2. **Mobile app** → **Publish** tab: same owner/repository fields, paste the
   token, test, load.

Settings persist on the device (browser `localStorage` / phone
`AsyncStorage`); the token persists only in browser `localStorage` / phone
secure store.

## GitHub token (for dashboard + mobile publishing)

Both managers need a **fine-grained personal access token** to commit
content. Create it once:

1. GitHub → your avatar → **Settings → Developer settings → Personal access
   tokens → Fine-grained tokens → Generate new token**.
2. **Repository access:** "Only select repositories" → your new repository
   (e.g. `kh-tech-portfolio`).
3. **Permissions → Repository permissions → Contents: Read and write.**
   (Nothing else is needed.)
4. Generate, copy the token, and paste it into the dashboard's
   *Publish / GitHub* section (or the mobile app's Publish tab).

Security: the token is stored **only** on your device (browser
`localStorage` / phone secure store) and is sent **only** to
`api.github.com`. It is never committed to the repo. Anyone with the token
could edit that one repo's contents — treat it like a password, and revoke
it in GitHub settings if a device is lost.

## Local development

Requires Node 20+ (built/verified with Node 24).

```bash
# Portfolio (http://localhost:5173)
cd apps/portfolio && npm install && npm run dev

# Dashboard (http://localhost:5173 — run on another port if both are up)
cd apps/dashboard && npm install && npm run dev

# Mobile manager (Expo)
cd apps/mobile && npm install && npx expo start

# Shared package tests
cd packages/shared && npm install && npm test
```

From the repo root: `npm run dev:portfolio`, `npm run dev:dashboard`,
`npm run dev:mobile`, and `npm run verify` (shared tests + both web builds +
mobile typecheck). Locally both web apps serve at `/`; the deploy workflow
sets `VITE_BASE` from the repository name.

## Mobile app

See [`apps/mobile/README.md`](apps/mobile/README.md) for running with Expo
Go / a dev build and for EAS store builds
(`eas build -p android` / `-p ios`).

## Before launch — checklist

- [ ] **Replace the placeholder email** `hello@example.com` (Site & Hero in
      the dashboard) with the real KH-TECH email, and add a phone number.
- [ ] **Replace the sample projects & testimonials.** The six projects and
      two testimonials in the seed are clearly marked "(Sample)" with
      generated SVG artwork so galleries/filters demo properly — they are
      not real clients. Add real work (with real screenshots in each
      project's gallery) and delete the samples.
- [ ] Add team photos (Team section → photo upload) and any missing socials
      (LinkedIn/Dribbble/Behance for Esmaeel, etc.).
- [ ] Check the Overview content-health report in the dashboard until it
      shows no errors and only warnings you accept.
- [ ] Publish from the dashboard and confirm the live site updated.

## Content model reference

Everything editable is defined in `packages/shared/src/types.ts`:
`site` (brand, hero, contact, availability, stats, clients, marquee,
socials), `seo`, `theme` (default dark/light/system + accent hue),
`services`, `process`, `team` (design/frontend track, photo, skills,
socials), `projects` (slug, client, year, category, platform, cover,
**gallery of images with alt/caption**, live/repo URLs, tags, stack,
deliverables, challenge/approach/outcome, metrics, featured, order) and
`testimonials`. Validation rules live in `packages/shared/src/validate.ts`
and are enforced identically in the dashboard and the mobile app.
