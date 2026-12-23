# KH-TECH Dashboard (mobile)

Expo + React Native + TypeScript content manager for the KH-TECH portfolio.
It edits the exact same `content.json` as the web dashboard — the shared
content model lives in `../../packages/shared` (`@kh-tech/shared`) — and
publishes by committing to GitHub, which triggers the GitHub Pages deploy.

## Install the Android APK (no computer needed)

Every push to `main` that touches `apps/mobile/**` or `packages/shared/**`
(and any manual run) triggers the **Build Android APK** GitHub Actions
workflow (`.github/workflows/build-android.yml`), which builds a release APK
and attaches it to a GitHub Release tagged `android-v<version>`
(`<version>` from `app.json`, currently `1.0.0`).

1. On the phone, open the repository's **Releases** page and download
   **`KH-TECH-Dashboard-v1.0.0.apk`** from the
   **KH-TECH Dashboard Android v1.0.0** release.
2. Open the downloaded file; if Android asks, allow your browser / Files
   app to **install unknown apps**, then tap **Install**. If an older build
   with a different signature is installed, uninstall it first.
3. **First run:** open the **Publish** tab — owner/repository are preset to
   `khalilSarme/kh-tech-portfolio`, so you only add a fine-grained PAT
   (repository access: only `khalilSarme/kh-tech-portfolio`; permission:
   **Contents — Read and write**), save it, tap **Test connection**, then
   **Load content from GitHub**. See "Creating the PAT" below.

**How CI builds it:** checkout → Node 24 (`npm ci` in `apps/mobile`) →
Java 17 (Temurin) → `npx expo prebuild --platform android --no-install` →
`./gradlew assembleRelease` → APK renamed to
`KH-TECH-Dashboard-v<version>.apk`, uploaded as a workflow artifact and
attached to the `android-v<version>` release. No EAS account or local
Android SDK is involved. For a new release, bump `expo.version` and
`expo.android.versionCode` in `app.json` (re-running with the same version
updates that release's APK).

**Signing note:** Expo's generated Android project signs the release
buildType with the standard Android **debug key**, so the APK is directly
installable for personal use but is not Play Store signed. The workflow file
documents the upgrade path (private keystore via GitHub Actions secrets);
never commit a keystore or its passwords. EAS builds (below) are the
alternative if you later want store signing / iOS builds.

## What it does

- **Home** — content-health score with errors/warnings, section counts,
  draft status, live-site preview link.
- **Content** — full editors for Site & Hero, SEO, Theme, Services,
  Process, Team and Testimonials: add / duplicate / delete / reorder,
  every field editable (list editors, stats/metrics, socials, hue picker,
  star rating).
- **Projects** — search + category/featured filter; full case-study editor
  (auto-slug, featured flag, tags/stack/deliverables, metrics) with a
  **gallery manager**: add by path/URL, pick image(s) from the photo
  library and upload them to the repo, reorder, edit alt/caption,
  set-as-cover, thumbnails resolved against the live site.
- **Publish** — GitHub connection test, load `content.json`, publish with
  a commit message (blocked while validation errors exist), JSON
  export via the share sheet, import by pasting JSON.
- **Offline-first** — edits autosave to an AsyncStorage draft
  (`kh-tech-draft`) and restore on launch; dirty indicator vs the last
  loaded/published baseline; discard / reset-to-seed actions.
- **Appearance** — dark / light / system, persisted; glass-style cards
  tinted by the site's accent hue.

## Prerequisites

- Node 20+ (developed on Node 24) and npm.
- For running on a phone: the **Expo Go** app (SDK 52) on iOS/Android, on
  the same Wi-Fi network as your computer — or an EAS dev/preview build
  (below) for a standalone install.
- A GitHub fine-grained personal access token for publishing (below).
  Browsing/editing drafts works without one; uploads and publishing need it.

## Run it

```bash
cd apps/mobile
npm install
npx expo start
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS).

> **Expo Go note:** `expo-secure-store` and `expo-image-picker` are both
> included in Expo Go for SDK 52, so token storage and photo picking work
> without a custom dev build. A dev/EAS build is only needed for a
> standalone, installable app (own icon, no Expo Go shell).

Type-check (no device needed):

```bash
npx tsc --noEmit
```

## How publishing works

1. **Publish tab → save your PAT.** It is stored only in
   `expo-secure-store` (iOS Keychain / Android Keystore) — never in
   AsyncStorage — and sent only to `api.github.com`.
2. **Test connection**, then **Load content from GitHub** to start from
   the live `apps/portfolio/src/data/content.json` in
   `khalilSarme/kh-tech-portfolio` (owner/repo/branch/paths are preset to
   that repository, stay editable in the Publish tab, and persist in
   AsyncStorage — first run only needs the PAT).
3. Edit anything; the draft autosaves offline.
4. **Publish** commits the updated `content.json` via the GitHub contents
   API (with the blob sha, so a conflicting change on GitHub returns a
   friendly 409 instead of overwriting). GitHub Pages redeploys the site
   automatically within a minute or two.
5. Image uploads (project cover/gallery) commit the file to
   `apps/portfolio/public/images/projects/` and store the public
   `/images/projects/…` path in the content.

### Creating the PAT

GitHub → **Settings → Developer settings → Fine-grained tokens →
Generate new token**:

- Repository access: **Only select repositories** → `khalilSarme/kh-tech-portfolio`
- Permissions: **Contents — Read and write** (nothing else)
- Set an expiry you are comfortable with, generate, and paste it into the
  app's Publish tab.

Anyone holding this token can commit to the repo — treat the phone like a
key to the site, and revoke the token on GitHub if the phone is lost.

## EAS builds (standalone app)

`eas.json` defines `development`, `preview` (internal APK) and
`production` (Play Store AAB / App Store) profiles, with
`appVersionSource: "local"` — `app.json` (`version` / `android.versionCode`
/ `ios.buildNumber`) is the single source of truth, matching the GitHub
Actions APK build; bump it manually per release. Bundle/package id:
`com.khtech.dashboard`.

```bash
npm install -g eas-cli   # or use npx eas-cli
eas login
eas init                 # links the project; writes extra.eas.projectId
eas build --profile preview --platform android   # installable APK
eas build --profile preview --platform ios       # needs Apple account
eas build --profile production --platform all    # store builds
```

For a development client (native debugging), build the `development`
profile and start Metro with `npx expo start --dev-client`.

## Project layout

```
App.tsx                  entry: tab bar + stack state (no nav library)
src/nav.ts               route types
src/store.tsx            content/draft/theme/settings/token store
src/theme.ts             glass palette from the accent hue
src/components/ui.tsx    Field, Card, ListEditor, SegmentedControl, …
src/screens/Home.tsx     overview + section list
src/screens/Sections.tsx Site/SEO/Theme/Services/Process/Team/Testimonials
src/screens/Projects.tsx project list, editor, gallery manager
src/screens/Publish.tsx  GitHub load/publish, import/export
src/lib/github.ts        contents-API client (load/publish/upload)
src/lib/base64.ts        pure-TS unicode-safe base64 (no Buffer in RN)
src/lib/images.ts        photo picking + preview URL resolution
assets/                  icon / adaptive-icon / splash / favicon PNGs
scripts/gen-icons.mjs    regenerates assets/ (pure Node: npm run gen-icons)
```

`metro.config.js` watches the monorepo root and maps `@kh-tech/shared`
to `../../packages/shared/src`; `tsconfig.json` mirrors that with paths.

## Limitations

- No file-picker import: JSON import is paste-based (export uses the
  share sheet). This keeps native dependencies minimal.
- Image uploads go straight to GitHub at pick time (they are commits, so
  they need a token + connection); the content referencing them still
  only goes live when you publish.
- No conflict merging: if `content.json` changed on GitHub since you
  loaded it, publish fails with a 409 and you reload + re-apply.
- Verified locally by `tsc --noEmit`, `expo config` and
  `expo export --platform android`; the APK itself is built by GitHub
  Actions (no local Java/Android SDK needed). On-device behaviour should
  still be smoke-tested after the first install.
