# KH-TECH Portfolio

Full-featured portfolio for **KH-TECH** — a UI/UX design, web and mobile
front-end development studio (Khalil F Sarme, front-end · Esmaeel M Khalil,
UI/UX · Mohammad A Al-Mahmoud, Flutter) — with a
web **dashboard** (also an installable **PWA** — the mobile manager) and an
**Ubuntu desktop app** that manage 100% of the site content.

Live deployment (this repository, `KH-Tech-Al-Khalil/kh-tech-portfolio`):

- Live site: https://kh-tech-al-khalil.github.io/kh-tech-portfolio/
- Dashboard (login-gated, team only): https://kh-tech-dashboard.pages.dev
- Ubuntu AppImage/.deb: see **Releases** on GitHub (`desktop-v*` tags).
- Phone: install the dashboard PWA from the dashboard URL (below).

The managers ship preset to publish to `KH-Tech-Al-Khalil/kh-tech-portfolio`
(owner/repo/branch editable in each app's Publish settings for forks or
renames), so first run only needs a fine-grained PAT. The Pages base path
is still derived from the repository name, so renaming just works.

For a fork named `<repo>` owned by `<owner>`:

(If you name the repo `<owner>.github.io`, the site serves at
`https://<owner>.github.io/`.) The dashboard is never part of the public
Pages site — it is hosted separately behind a login gate (below).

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
│   ├── dashboard/         # Vue 3 + Vite + TS + Tailwind v4 (web/PWA manager)
│   └── desktop/           # Electron shell wrapping the dashboard (Ubuntu)
└── .github/workflows/
    ├── deploy-pages.yml   # builds + deploys the portfolio only (GitHub Pages)
    └── build-desktop.yml  # builds AppImage + .deb, attaches to a Release
```

**How content publishing works (no server, no database):**

1. All content lives in one typed file: `apps/portfolio/src/data/content.json`.
2. The dashboard loads that file from GitHub, lets you edit
   everything (site/hero, SEO, theme, services, process, team, projects with
   image galleries, testimonials), and **publish by committing the updated
   `content.json`** back to this repo via the GitHub Contents API.
3. That commit triggers the GitHub Pages workflow, which rebuilds the
   portfolio and redeploys it (the dashboard redeploys separately on
   Cloudflare Pages). Live in ~1–2 minutes.
4. Uploaded images are committed to `apps/portfolio/public/images/...` the
   same way and referenced as `/images/...`.
5. The dashboard autosaves **offline drafts** (browser `localStorage`),
   so you never lose work before publishing.
6. The publish target (owner / repo / branch / paths) ships preset to
   `KH-Tech-Al-Khalil/kh-tech-portfolio` and stays **editable in each manager's
   settings**, stored only on your device.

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
   portfolio at that base, assembles one Pages artifact (with a `404.html`
   SPA fallback for deep links; no dashboard — it is login-gated on
   Cloudflare Pages), and
   deploys. Every later push to `main` — including content publishes from the
   dashboard — redeploys automatically. Renaming the repo later
   just works; update the owner/repo fields in the managers to match.

Keep `apps/*/package-lock.json` committed — CI uses `npm ci`.

## First-run setup: dashboard & desktop

All managers ship preset to owner `KH-Tech-Al-Khalil`, repository
`kh-tech-portfolio`, branch `main`. On first run you only add your token:

1. **Dashboard** (https://kh-tech-dashboard.pages.dev — sign in with your
   own GitHub token at the login gate first) → **Publish / GitHub**: paste
   your token (below), **Test connection**, then **Load from GitHub**.
2. **Ubuntu desktop app** → **Publish**: same — paste the token, test,
   load. (Owner/repository fields remain editable.)
3. **Phone**: install the dashboard PWA (next section) and do step 1 in it.

Settings and the token persist only on the device (browser / desktop
`localStorage`).

### Install the dashboard as a phone app (PWA)

The web dashboard is also an installable PWA — the easiest manager on
Android: open https://kh-tech-dashboard.pages.dev in Chrome, sign in at
the login gate with your token, and tap **Install app** (in-app banner, or Chrome menu ⋮ →
**Install app** / **Add to Home screen**). On iOS Safari use Share →
**Add to Home Screen**. It runs full-screen, opens offline (drafts keep
autosaving; publishing needs a connection), offers Projects/Publish
long-press shortcuts, and prompts in-app when a new version is ready.

## GitHub token (for dashboard + desktop publishing)

The managers need a **fine-grained personal access token** to commit
content. Create it once:

1. GitHub → your avatar → **Settings → Developer settings → Personal access
   tokens → Fine-grained tokens → Generate new token**.
2. **Repository access:** "Only select repositories" → your new repository
   (e.g. `kh-tech-portfolio`).
3. **Permissions → Repository permissions → Contents: Read and write.**
   Team members publishing via pull request also need
   **Pull requests: Read and write**. (Nothing else is needed.)
4. Generate, copy the token, and paste it into the dashboard's
   *Publish / GitHub* section.

Security: the token is stored **only** on your device (browser /
desktop `localStorage`) and is sent **only** to
`api.github.com`. It is never committed to the repo. Anyone with the token
could edit that one repo's contents — treat it like a password, and revoke
it in GitHub settings if a device is lost.

## Team publishing

The dashboard has two publish modes (Publish / GitHub → Publish mode).
**Direct** is for the owner: commits go straight to `main` and the site
redeploys. **Pull request** is for team members: each member is invited
as a collaborator (Write), creates their **own** fine-grained token
(Contents + Pull requests: Read and write, this repo only, with expiry —
never share the owner's token), selects Pull-request mode on their own
device, and **Submit for review** commits to their `content/<login>`
branch and opens a pull request for the owner to review and merge.
Removing a collaborator instantly revokes that member only.

Recommended branch protection on `main`: require a pull request before
merging + 1 approval, block force pushes/deletions, owner (admin)
bypass allowed so Direct mode still works for the owner. See
`apps/dashboard/README.md` for the full flow.

## Local development

Requires Node 20+ (built/verified with Node 24).

```bash
# Portfolio (http://localhost:5173)
cd apps/portfolio && npm install && npm run dev

# Dashboard (http://localhost:5173 — run on another port if both are up)
cd apps/dashboard && npm install && npm run dev


# Shared package tests
cd packages/shared && npm install && npm test
```

From the repo root: `npm run dev:portfolio`, `npm run dev:dashboard`, and
`npm run verify` (shared tests + both web builds). Locally both web apps serve at `/`; the deploy workflow
sets `VITE_BASE` from the repository name.

## Archived: Expo mobile app

The former Expo/React Native manager (`apps/mobile/`) and its Android APK
build workflow were removed from `main` on 2026-12-24 — the dashboard PWA
(above) is lighter, has more features, and updates instantly, so it is the
mobile manager now. Nothing was deleted: the full source is preserved on
the **`archive/mobile-app`** branch (snapshot of `main` before removal).
To restore it for future development:

```bash
git checkout archive/mobile-app -- apps/mobile .github/workflows/build-android.yml
cd apps/mobile && npm ci && npx expo start
```

(The PWA icons that used to be copied from `apps/mobile/assets/` now live
in `apps/dashboard/assets/`.)

## Dashboard access protection (login gate)

The dashboard runs on its own Cloudflare Pages site
(`kh-tech-dashboard.pages.dev`) behind a server-side login gate
(Pages Functions): each team member signs in with their own GitHub
token, checked against an allowlist the owner manages in the
dashboard (Publish / GitHub → Team access, stored as `allowlist.json`).
It is removed from the public GitHub Pages deploy. Member steps,
allowlist management and cutover checklist:
[`docs/dashboard-gate.md`](docs/dashboard-gate.md).

## Ubuntu desktop app (AppImage + .deb)

Download from the latest `desktop-v*`
[GitHub Release](https://github.com/KH-Tech-Al-Khalil/kh-tech-portfolio/releases):

```bash
# AppImage (no install, any modern Ubuntu)
chmod +x KH-TECH-Dashboard-v1.0.0.AppImage
./KH-TECH-Dashboard-v1.0.0.AppImage

# .deb (integrates with the system)
sudo apt install ./KH-TECH-Dashboard-v1.0.0.deb
```

The desktop app is an Electron shell around the exact same dashboard UI —
full CRUD, gallery manager, offline drafts, GitHub publish — with native
menus/shortcuts, single-instance behavior, remembered window size, and
external links opening in your browser. First run: **Publish** → paste
your PAT (owner/repo preset) → test → load. Built by
`.github/workflows/build-desktop.yml`; see
[`apps/desktop/README.md`](apps/desktop/README.md).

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
and are enforced in the dashboard.

Project taxonomy is defined once in `packages/shared/src/types.ts`
(`PROJECT_CATEGORIES` / `PROJECT_PLATFORMS`, with labels and descriptions)
and shared by the portfolio, dashboard and desktop app:

- **Project type (`category`) — what KH-TECH did:** `uiux` (UI/UX Design
  only), `web-frontend` (Web Front-End), `mobile-app` (Mobile App),
  `uiux-web` (UI/UX + Web Front-End), `uiux-mobile` (UI/UX + Mobile App),
  `product` (Full Product, design + build end to end).
- **Platform / technology (`platform`):** `vue`, `react`,
  `react-native`, `flutter`, `figma` (Figma / UI design), `other`.

Legacy values migrate during normalization (`frontend` → `web-frontend`,
platform `uiux` → `figma`), so older content and drafts keep loading.
Raw taxonomy values are never rendered — every surface shows the shared
human labels.
