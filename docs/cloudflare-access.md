# Dashboard on Cloudflare Pages + Cloudflare Access

Goal: the dashboard is reachable **only** by people Khalil authorizes.
The portfolio stays public; the dashboard moves to its own Cloudflare
Pages site behind Cloudflare Access (free plan, up to 50 users), and is
then removed from the public GitHub Pages deploy.

Repo-side preparation is done: the dashboard builds at root base `/`
(`VITE_BASE=/`), ships `apps/dashboard/wrangler.jsonc`,
`public/_headers` (noindex + security headers) and `public/_redirects`
(SPA fallback), and its service worker never caches Cloudflare Access
login redirects.

## 1. Create the Cloudflare Pages project

1. Create a free Cloudflare account (dash.cloudflare.com), if needed.
2. **Workers & Pages → Create → Pages → Connect to Git** and authorize
   GitHub access to `khalilSarme/kh-tech-portfolio`.
3. Project settings:
   - Project name: `kh-tech-dashboard`
     (production URL becomes `https://kh-tech-dashboard.pages.dev`)
   - Production branch: `main`
   - Root directory: `apps/dashboard`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `VITE_BASE` = `/`
4. Deploy once and confirm the site loads. **Do not share the URL yet** —
   it is public until step 2 is finished.

Note: the dashboard imports `@kh-tech/shared` from
`../../packages/shared` (outside the root directory). Cloudflare clones
the whole repository, so this resolves; if the build ever complains,
set root directory to the repo root and build command to
`cd apps/dashboard && npm ci && npm run build` with output
`apps/dashboard/dist`.

## 2. Protect it with Cloudflare Access

1. **Zero Trust** (left sidebar) → choose a team name (becomes
   `<team>.cloudflareaccess.com`) → **Free** plan. Cloudflare may ask
   for a payment method to activate; the free plan is not charged.
2. In the Pages project: **Settings → Enable access policy**. This
   creates an Access application, but by default it only protects
   *preview* deployments (`<hash>.kh-tech-dashboard.pages.dev`), **not**
   the production hostname.
3. Widen it to production: **Manage Access policy** → in
   **Access → Applications** open the project → **Configure** → under
   **Public hostname** delete the `*` wildcard from the Subdomain field
   so the application covers `kh-tech-dashboard.pages.dev` → **Save**.
   (Keep/verify coverage for `*.kh-tech-dashboard.pages.dev` previews
   too — both hostnames must be protected.)
4. Edit the Allow policy:
   - Policy name: `KH-TECH team`
   - Include → **Emails** → exactly the team members' email addresses
     (Khalil, Esmaeel, mobile developer). Nobody else.
   - Login method: **One-time PIN** (code by email) is simplest;
     GitHub as identity provider also works.
   - Session duration: **1 month** (members are not asked constantly;
     revoking = remove the email from the policy).
5. Verify in an incognito/private window: opening
   `https://kh-tech-dashboard.pages.dev` must show the Cloudflare
   Access login, and a non-allowlisted email must be denied. Only then
   is the dashboard actually protected.

## 3. Members switch over

Each member, on their own device:

1. Open `https://kh-tech-dashboard.pages.dev`, pass Access login.
2. Install the PWA from the new URL (Chrome → Install app). Remove the
   old GitHub Pages PWA shortcut afterwards.
3. Re-enter their own fine-grained PAT in Publish / GitHub (settings do
   not transfer between origins) and pick their publish mode
   (owner: Direct; members: Pull Request).
4. Drafts do not transfer either — publish or export anything pending
   from the old dashboard first.

Access session + PWA notes: the service worker is network-first for
navigations and never caches Access redirects, so an expired Access
session shows the login page instead of a broken cached shell; offline
draft editing still works from cache.

## 4. Cutover checklist (only after step 2 verifies)

- [ ] Remove the dashboard build/assembly from
      `.github/workflows/deploy-pages.yml` (portfolio only).
- [ ] Update README links: dashboard URL →
      `https://kh-tech-dashboard.pages.dev` (Access-protected).
- [ ] Confirm the old URL
      `https://khalilsarme.github.io/kh-tech-portfolio/dashboard/`
      returns 404 after the next Pages deploy.
- [ ] Confirm incognito access to the new URL is blocked without an
      allowlisted email, and each member can log in + install the PWA.
- [ ] Optional later: custom domain (e.g. `dashboard.<domain>`) with
      its own Access application, and/or make the GitHub repo private
      (Cloudflare Pages deploys from private repos on the free plan).
