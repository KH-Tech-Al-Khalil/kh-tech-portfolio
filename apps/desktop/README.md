# KH-TECH Dashboard — Ubuntu desktop app

The full KH-TECH content manager as an Ubuntu desktop application:
every section of the web dashboard (site/hero, SEO, theme, services,
process, team, projects + galleries, testimonials), offline draft
autosave, image uploads, import/export, and GitHub publish (commits
`content.json`; GitHub Pages redeploys the live site).

It is an [Electron](https://www.electronjs.org/) shell around the
**existing** dashboard UI — there is no forked UI code to keep in sync.
Releases ship as an **AppImage** and a **.deb**, built by GitHub Actions
(`.github/workflows/build-desktop.yml`) on `ubuntu-latest` and attached
to the `desktop-v1.0.0` GitHub release:

- `KH-TECH-Dashboard-v1.0.0.AppImage`
- `KH-TECH-Dashboard-v1.0.0.deb`

## Install

### AppImage (portable)

```bash
chmod +x KH-TECH-Dashboard-v1.0.0.AppImage
./KH-TECH-Dashboard-v1.0.0.AppImage
```

No installation; delete the file to remove it. (On some Ubuntu setups
AppImages need FUSE: `sudo apt install libfuse2t64` — 24.04+ — or
`libfuse2` on older releases.)

### .deb (installed, app-menu entry)

```bash
sudo apt install ./KH-TECH-Dashboard-v1.0.0.deb
```

Then launch **KH-TECH Dashboard** from Activities / the app menu
(executable: `/opt/KH-TECH Dashboard/kh-tech-dashboard`). Remove with `sudo apt remove kh-tech-dashboard`.
x86_64 Ubuntu/Debian; dependencies are resolved by `apt`.

Builds are unsigned (no code-signing certificate) — expected for these
downloads.

## First run

1. Open **Publish / GitHub**. Owner/repository are already preset to
   **`KH-Tech-Al-Khalil/kh-tech-portfolio`** (branch `main`, content/image
   paths filled in) — the fields stay editable for forks/renames.
2. Paste a **fine-grained personal access token** scoped to that one
   repository with **Contents: Read and write**. The in-app
   **Settings / Help** section has the step-by-step.
3. **Test connection**, then **Load from GitHub** to start from the live
   content. Edit freely — drafts autosave offline — and **Publish** when
   ready.

Drafts, GitHub settings and the token live in the app's local storage
(`~/.config/KH-TECH Dashboard/`, Electron `userData`), separate from the
web dashboard's browser storage, and the token is sent only to
`api.github.com`. The same token can be pasted into web and desktop,
or each can have its own.

Desktop extras: single-instance (relaunching focuses the open window),
remembered window size/position/maximized, native menu
(File/Edit/View/Window/Help) with the usual shortcuts
(`Ctrl+R` reload, `Ctrl+Q` quit, zoom, fullscreen, DevTools),
external links open in your system browser, and **Export content.json**
gets a real save dialog.

## Architecture

```
apps/dashboard/            Vue 3 + Vite + Tailwind v4 UI (unchanged)
        │  npm run build with VITE_BASE=./
        ▼
apps/desktop/renderer/     build output, copied by scripts/build-dashboard.mjs
                           (gitignored, regenerated every build)
apps/desktop/src/main.cjs  Electron main: window, menu, guards, state
apps/desktop/src/preload.cjs
                           minimal contextBridge marker (no Node access)
apps/desktop/electron-builder.yml
                           AppImage + deb packaging
```

Why `VITE_BASE=./` is enough: the dashboard has **no router/history
usage** (section state only), persists to `localStorage` (which Electron
keeps per-user), and image previews already resolve site-relative paths
(`/images/…`) against the configured repo's live Pages URL
(`previewSrc` in `apps/dashboard/src/lib/helpers.ts`) — so seed/uploaded
images preview from `https://kh-tech-al-khalil.github.io/kh-tech-portfolio/…`
in the desktop app exactly as on the web. Security posture:
`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
navigation/window-open guards (http(s)/mailto → system browser),
clipboard-only web permissions.

## Develop

Requires Node ≥ 22.12 (CI uses Node 24).

```bash
cd apps/desktop
npm install        # Electron + electron-builder (devDependencies)
npm run dev        # build dashboard renderer (VITE_BASE=./) + launch
npm start          # launch only (renderer must already be built)
npm run check      # node --check main/preload/scripts (alias: typecheck)
npm run icons      # regenerate build/icon.png + build/icons/*.png
```

Live-reload against the Vite dev server instead of the built renderer:

```bash
(cd ../dashboard && npm run dev)                       # terminal 1
KH_TECH_DEV_URL=http://localhost:5173 npm start        # terminal 2
```

(Only loopback dev URLs are honoured.)

## Build locally on Ubuntu

```bash
cd apps/desktop
npm install
npm run dist       # build renderer + electron-builder --linux AppImage deb
ls dist/           # KH-TECH-Dashboard-v1.0.0.AppImage / .deb
npm run pack       # unpacked linux dir only (quick smoke test)
```

CI does the same on every push to `main` touching `apps/desktop/**`,
`apps/dashboard/**`, `packages/shared/**` or the workflow itself (and on
manual `workflow_dispatch`), uploads the artifacts, and refreshes the
`desktop-v1.0.0` release assets. **Releasing a new version:** bump
`version` in `apps/desktop/package.json` and the `desktop-v<version>`
tag/asset names in `.github/workflows/build-desktop.yml` (the
electron-builder `artifactName` follows the version automatically).

The `.deb` maintainer is `Khalil <khalilSarme@users.noreply.github.com>`
(GitHub noreply address — no real mailbox is published); change it in
`electron-builder.yml` + `package.json` `author` if a public contact
address is wanted.

## Auto-update

Not wired up yet, on purpose: `publish: null` in
`electron-builder.yml` stops electron-builder inferring one from the
repository metadata, the packaging scripts pass `--publish never`,
and `electron-updater` is not a dependency. Until releases are routine,
update by downloading the newer AppImage/.deb from GitHub Releases —
drafts, settings and token in `~/.config/KH-TECH Dashboard/` carry over.

To enable it later: add
`publish: { provider: github, owner: KH-Tech-Al-Khalil, repo: kh-tech-portfolio }`
to `electron-builder.yml`, add the `electron-updater` dependency, call
`autoUpdater.checkForUpdatesAndNotify()` after the window is created in
`src/main.cjs`, and let the workflow publish the update metadata
(`latest-linux.yml`) alongside the AppImage (AppImage updates work;
`.deb` installs still update via `apt`/manual download).

## Limitations

- **Linux x86_64 only** (AppImage + deb). No Windows/macOS/ARM builds;
  the shell itself is portable if they are ever wanted.
- **Unsigned** — no code-signing certificate.
- **No auto-update** (see above).
- Image previews of not-yet-published `/images/…` paths show
  "Preview unavailable" until the image is committed/published (same as
  the web dashboard); pending uploads preview locally before upload.
- Drafts/token are per-install: desktop and web each keep their
  own local storage (publish/load via GitHub is the sync point).
- The renderer is the dashboard as-is, so desktop inherits its
  behaviour — including that a token with Contents write access to the
  repo is required to load/publish/upload.
