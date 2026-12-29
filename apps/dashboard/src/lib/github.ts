import {
  DEFAULT_GITHUB_SETTINGS, normalizeContent, slugify,
  type GitHubRepoSettings, type PortfolioContent,
} from '@kh-tech/shared'

export type PublishMode = 'direct' | 'pull-request'

export interface GitHubSettings extends GitHubRepoSettings {
  token: string
  /**
   * 'direct' (default, owner): publish commits straight to `branch`.
   * 'pull-request' (team member): publish commits to content/<login>
   * and opens a PR into `branch` for the owner to review/merge.
   */
  publishMode: PublishMode
}

/**
 * Defaults preset to the live repo (KH-Tech-Al-Khalil/kh-tech-portfolio, from
 * DEFAULT_GITHUB_SETTINGS) — first run only needs a fine-grained PAT.
 * Owner/repo stay editable in Publish / GitHub for forks/renames; the
 * values are persisted in localStorage on this device.
 */
export const defaultGitHubSettings = (): GitHubSettings => ({
  ...DEFAULT_GITHUB_SETTINGS,
  token: '',
  publishMode: 'direct',
})

/** Personal login of the human owner. The repo lives in the
 *  KH-Tech-Al-Khalil organisation, so the repo owner (org) is NOT the
 *  owner login — owner-only features key off this constant. */
export const OWNER_LOGIN = 'khalilSarme'

/** True when the token's login is the human owner (case-insensitive). */
export function isOwnerLogin(login: string): boolean {
  return !!login.trim() && login.trim().toLowerCase() === OWNER_LOGIN.toLowerCase()
}

/** True only once identity is known AND it is not the owner. */
export function isNonOwner(login: string): boolean {
  return !!login.trim() && !isOwnerLogin(login)
}

/**
 * Effective publish mode: a known non-owner is ALWAYS pull-request,
 * whatever is stored. Unknown identity (no token yet) keeps the stored
 * mode so first-run setup is unaffected; the owner keeps their choice.
 */
export function effectivePublishMode(login: string, stored: PublishMode): PublishMode {
  return isNonOwner(login) ? 'pull-request' : stored
}

/**
 * The canonical repository owner (the organisation). Member settings
 * are pinned to the canonical defaults, and owner identity is judged
 * against OWNER_LOGIN, never against the stored `owner` setting —
 * otherwise a member could edit localStorage, set owner to
 * themselves, and unlock direct publishing / arbitrary paths.
 */
export const DEFAULT_REPO_OWNER = DEFAULT_GITHUB_SETTINGS.owner

/**
 * Fail-closed publish decision. Direct mode is attempted ONLY with a
 * verified identity that is the canonical repo owner. If identity
 * resolution failed (or never ran), direct publishing is REFUSED —
 * never attempted on the assumption the token belongs to the owner.
 * A verified non-owner is forced into pull-request mode.
 */
export function decidePublishMode(
  login: string,
  stored: PublishMode,
  identityError?: unknown,
): PublishMode {
  if (login.trim() && isNonOwner(login)) return 'pull-request'
  if (stored === 'pull-request') return 'pull-request'
  if (identityError || !login.trim()) {
    throw new GitHubError(
      'Could not verify your GitHub identity, so publishing was refused. ' +
      'Direct publishing is never attempted without a verified owner identity — ' +
      'check the token and your connection, then retry.',
    )
  }
  return 'direct'
}

/** Reject traversal / workflow / allowlist paths for member writes. */
function assertSafeRelativePath(path: string, label: string): void {
  const bad = !path.trim() || path.startsWith('/') || path.includes('\\') || path.includes('\0')
  const segments = path.split('/')
  if (
    bad ||
    segments.some((seg) => seg === '' || seg === '.' || seg === '..') ||
    segments[0]?.toLowerCase() === '.github' ||
    segments[segments.length - 1]?.toLowerCase() === 'allowlist.json'
  ) {
    throw new GitHubError(`Unsafe ${label} "${path}" — publishing was refused.`)
  }
}

/**
 * Member writes may only touch the expected content file location and
 * the portfolio images directory. Anything else is refused outright.
 */
export function validateMemberPaths(
  s: Pick<GitHubSettings, 'contentPath' | 'imagesDir'>,
): void {
  assertSafeRelativePath(s.contentPath, 'content path')
  assertSafeRelativePath(s.imagesDir.replace(/\/+$/, ''), 'images directory')
  if (!s.contentPath.startsWith('apps/portfolio/src/data/') || !s.contentPath.endsWith('.json')) {
    throw new GitHubError(`Content path "${s.contentPath}" is outside the expected content directory — publishing was refused.`)
  }
  const imagesDir = s.imagesDir.replace(/\/+$/, '')
  if (imagesDir !== DEFAULT_GITHUB_SETTINGS.imagesDir && !imagesDir.startsWith(`${DEFAULT_GITHUB_SETTINGS.imagesDir}/`)) {
    throw new GitHubError(`Images directory "${s.imagesDir}" is outside the expected images directory — upload was refused.`)
  }
}

/**
 * Pin a verified non-owner to the canonical repo settings, whatever is
 * stored locally: owner/repo/base branch/content path/images dir are
 * forced to the defaults and the mode to pull-request. The canonical
 * owner keeps their stored settings (fork/rename flexibility).
 */
export function pinSettingsForLogin(s: GitHubSettings, login: string): GitHubSettings {
  if (!login.trim() || isOwnerLogin(login)) return s
  const pinned: GitHubSettings = { ...s, ...DEFAULT_GITHUB_SETTINGS, publishMode: 'pull-request' }
  validateMemberPaths(pinned)
  return pinned
}

/* ---------- image upload validation ---------- */

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB
export const ALLOWED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] as const

/** Sniff the real image type from magic bytes (extension alone is not trusted). */
export function sniffImageType(bytes: Uint8Array): string | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b)
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (starts(0xff, 0xd8, 0xff)) return 'jpg'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'webp'
  const head6 = String.fromCharCode(...bytes.subarray(0, 6))
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'gif'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp' &&
      ['avif', 'avis'].includes(String.fromCharCode(...bytes.subarray(8, 12)))) return 'avif'
  return null
}

/**
 * Validate an image upload before any network call: extension allowlist
 * (no SVG/HTML/etc.), 10 MB cap, and magic bytes matching the extension.
 * Returns the normalized extension; throws a clear GitHubError otherwise.
 */
export function validateImageUpload(name: string, bytes: Uint8Array): string {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  if (!(ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new GitHubError(
      `Image type ".${ext || '(none)'}" is not allowed. Upload a PNG, JPG, WebP, GIF or AVIF image (SVG and other file types are rejected).`,
    )
  }
  if (bytes.length === 0) throw new GitHubError('That image file is empty. Choose a different file.')
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new GitHubError(
      `That image is ${(bytes.length / 1024 / 1024).toFixed(1)} MB — the limit is 10 MB. Compress or resize it, then upload again.`,
    )
  }
  const sniffed = sniffImageType(bytes)
  const expected = ext === 'jpeg' ? 'jpg' : ext
  if (sniffed !== expected) {
    throw new GitHubError(
      `That file does not look like a real ${ext.toUpperCase()} image (its contents do not match the extension), so the upload was refused.`,
    )
  }
  return ext
}

/** Validate + normalize an image subdirectory (no traversal, no .github). */
export function validateImageSubdir(subdir: string): string {
  const clean = subdir.replace(/^\/+|\/+$/g, '')
  if (!clean) throw new GitHubError('Image subdirectory is missing — upload was refused.')
  assertSafeRelativePath(clean, 'image subdirectory')
  if (!clean.split('/').every((seg) => /^[a-z0-9][a-z0-9._-]*$/i.test(seg))) {
    throw new GitHubError(`Unsafe image subdirectory "${subdir}" — upload was refused.`)
  }
  return clean
}

const KEY = 'kh-tech-github'

export function loadGitHubSettings(): GitHubSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      const defaults = defaultGitHubSettings()
      // Only accept string fields: a corrupted/tampered localStorage
      // entry must not crash the dashboard (e.g. token.trim on a number).
      const merged: GitHubSettings = { ...defaults }
      for (const key of ['owner', 'repo', 'branch', 'contentPath', 'imagesDir', 'token'] as const) {
        if (typeof parsed[key] === 'string') merged[key] = parsed[key] as string
      }
      if (parsed.publishMode === 'pull-request' || parsed.publishMode === 'direct') {
        merged.publishMode = parsed.publishMode
      }
      if (merged.publishMode !== 'pull-request') merged.publishMode = 'direct'
      // Repo transferred to the org: migrate stored pre-transfer settings.
      if (merged.owner.trim().toLowerCase() === OWNER_LOGIN.toLowerCase() && merged.repo === DEFAULT_GITHUB_SETTINGS.repo) {
        merged.owner = DEFAULT_GITHUB_SETTINGS.owner
      }
      return merged
    }
  } catch { /* ignore */ }
  return defaultGitHubSettings()
}

export function saveGitHubSettings(s: GitHubSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* ignore */ }
}

export class GitHubError extends Error {
  status: number
  constructor(message: string, status = 0) { super(message); this.status = status }
}

function friendly(status: number, detail: string, headers?: Headers): string {
  const rateLimited = status === 429 || (status === 403
    && (headers?.get('x-ratelimit-remaining') === '0' || headers?.has('retry-after')))
  if (rateLimited) {
    return 'GitHub rate limit reached. Wait a few minutes, then retry — your draft is saved locally.'
  }
  switch (status) {
    case 401: return 'GitHub rejected the token (401). Check the token is valid and not expired, then paste it again.'
    case 403: return 'GitHub refused access (403). The token may lack the needed permission for this repo (Contents: Read and write; Pull-request mode also needs Pull requests: Read and write), or branch protection may be blocking a direct publish. Check the token permissions, then retry.'
    case 404: return 'Not found on GitHub (404). Check owner / repo / branch / path — and that the token has access to this repository.'
    case 409: return 'Conflict (409): the file or branch changed on GitHub since you loaded it (it may have been merged or updated). Load from GitHub to refresh, re-apply your changes, then publish again.'
    case 422: return `GitHub could not process the request (422). ${detail ? `${detail} ` : ''}Load from GitHub to refresh, then retry — the branch or pull request may have changed (for example, it was already merged).`
    default: return `GitHub request failed (${status}). ${detail}`.trim()
  }
}

async function api<T>(s: GitHubSettings, path: string, init: RequestInit = {}): Promise<T> {
  if (!s.token.trim()) throw new GitHubError('No GitHub token configured. Add one in Publish / GitHub (see Settings / Help for how to create it).')
  let res: Response
  try {
    res = await fetch(`https://api.github.com${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${s.token.trim()}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new GitHubError('Network error — could not reach api.github.com. Check your connection and retry.')
  }
  if (!res.ok) {
    let detail = ''
    try { detail = ((await res.json()) as { message?: string }).message ?? '' } catch { /* ignore */ }
    throw new GitHubError(friendly(res.status, detail.slice(0, 300), res.headers), res.status)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/')

/** Unicode-safe base64 encode. */
export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin)
}

/** Unicode-safe base64 decode (GitHub wraps content with newlines). */
export function decodeBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''))
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

export interface RepoInfo { full_name: string; default_branch: string; html_url: string; private: boolean }

export async function testConnection(s: GitHubSettings): Promise<RepoInfo> {
  return api<RepoInfo>(s, `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}`)
}

export interface LoadedContent { content: PortfolioContent; sha: string }

export async function loadContent(s: GitHubSettings): Promise<LoadedContent> {
  // Identity first: a non-owner's stored owner/repo/branch/path settings
  // are pinned to the canonical defaults before anything is read.
  const login = await fetchLogin(s)
  const eff = pinSettingsForLogin(s, login)
  const data = await api<{ content: string; sha: string; encoding: string }>(
    eff,
    `/repos/${encodeURIComponent(eff.owner)}/${encodeURIComponent(eff.repo)}/contents/${encPath(eff.contentPath)}?ref=${encodeURIComponent(eff.branch)}`,
  )
  if (!data.content || data.encoding === 'none') {
    throw new GitHubError('The content file on GitHub is too large for the Contents API to return inline. It may have grown unexpectedly — check it in the repo.')
  }
  let parsed: unknown
  try { parsed = JSON.parse(decodeBase64(data.content)) } catch {
    throw new GitHubError('The content file on GitHub is not valid JSON — it may be corrupted. Fix it in the repo, then load again.')
  }
  return { content: normalizeContent(parsed), sha: data.sha }
}

export interface PublishResult { commitUrl: string; sha: string }

export async function publishContent(
  s: GitHubSettings,
  content: PortfolioContent,
  message: string,
  sha?: string | null,
  targetBranch: string = s.branch,
): Promise<PublishResult> {
  // Fail-closed even when called directly: identity must resolve, a
  // non-owner is pinned to the canonical settings and may never commit
  // to the base branch (their target is their content/<login> branch).
  const login = await fetchLogin(s)
  const eff = pinSettingsForLogin(s, login)
  if (isNonOwner(login) && targetBranch === eff.branch) {
    throw new GitHubError('Direct publishing to the base branch is owner-only. Submit for review instead — your changes go to your own branch and open a pull request.')
  }
  // Without a known blob sha (first publish after import/reload/reset)
  // GitHub requires the current file sha to overwrite; fetch it instead
  // of failing with a misleading 422. A caller-supplied sha is kept
  // as-is so stale-baseline conflicts still surface as 409.
  let effectiveSha = sha ?? null
  if (!effectiveSha) {
    try {
      const existing = await api<{ sha: string }>(
        eff,
        `/repos/${encodeURIComponent(eff.owner)}/${encodeURIComponent(eff.repo)}/contents/${encPath(eff.contentPath)}?ref=${encodeURIComponent(targetBranch)}`,
      )
      effectiveSha = existing.sha
    } catch (e) {
      if (!(e instanceof GitHubError && e.status === 404)) throw e
    }
  }
  const body: Record<string, unknown> = {
    message: message.trim() || 'content: update portfolio content via dashboard',
    // Canonical serialization: exactly what normalizeContent produces,
    // so the committed file matches what the portfolio will render.
    content: encodeBase64(JSON.stringify(normalizeContent(content), null, 2) + '\n'),
    branch: targetBranch,
  }
  if (effectiveSha) body.sha = effectiveSha
  const data = await api<{ content: { sha: string }; commit: { html_url: string } }>(
    eff,
    `/repos/${encodeURIComponent(eff.owner)}/${encodeURIComponent(eff.repo)}/contents/${encPath(eff.contentPath)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  )
  return { commitUrl: data.commit.html_url, sha: data.content.sha }
}

export function sanitizeFilename(name: string): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : ''
  const clean = slugify(base) || 'image'
  return ext ? `${clean}.${ext}` : clean
}

/**
 * Public URL path for an uploaded image, derived from where it is
 * committed: everything after the `public/` segment of imagesDir is
 * served at the site root. An imagesDir outside a public folder would
 * produce a path the site cannot serve, so it is refused up front.
 */
export function publicPathForUpload(imagesDir: string, subdir: string, name: string): string {
  const dir = imagesDir.replace(/^\/+|\/+$/g, '')
  const segments = dir.split('/')
  const publicIndex = segments.lastIndexOf('public')
  if (publicIndex === -1) {
    throw new GitHubError(
      `Images directory "${imagesDir}" is not inside a public folder, so uploaded images would not be served by the site. ` +
      'Set it to a path like apps/portfolio/public/images in Publish / GitHub.',
    )
  }
  const served = segments.slice(publicIndex + 1)
  return `/${[...served, subdir, name].join('/')}`
}

/**
 * Commit an image file to `${imagesDir}/${subdir}/<sanitized-name>` and
 * return its public path ("/images/<subdir>/<name>" for the default
 * images directory). When the target file already exists and
 * confirmOverwrite is provided, it is asked before replacing the file
 * (replacing changes every place that references that path).
 */
export async function uploadImage(
  s: GitHubSettings, file: File, subdir: string,
  confirmOverwrite?: (publicPath: string) => Promise<boolean>,
): Promise<string> {
  // Validate the file itself first (type allowlist + magic bytes + size)
  // and the subdirectory, before any network call.
  const bytes = new Uint8Array(await file.arrayBuffer())
  validateImageUpload(file.name, bytes)
  const cleanSub = validateImageSubdir(subdir)
  // Images must land on the member branch for team members, never on the
  // protected base branch; they join the PR at submit time. Identity is
  // checked even in stored "direct" mode so a member who never opened
  // Publish settings still cannot commit uploads to main, and a
  // non-owner's stored repo/path settings are pinned to the defaults.
  const login = await fetchLogin(s)
  const eff = pinSettingsForLogin(s, login)
  let targetBranch = eff.branch
  if (eff.publishMode === 'pull-request') {
    targetBranch = (await ensureMemberBranch(eff, login)).branch
  }
  const name = sanitizeFilename(file.name)
  const publicPath = publicPathForUpload(eff.imagesDir, cleanSub, name)
  const repoPath = `${eff.imagesDir.replace(/\/+$/, '')}/${cleanSub}/${name}`
  if (isNonOwner(login)) validateMemberPaths(eff)
  // Existing file? Need its sha to overwrite.
  let sha: string | undefined
  try {
    const existing = await api<{ sha: string }>(
      eff,
      `/repos/${encodeURIComponent(eff.owner)}/${encodeURIComponent(eff.repo)}/contents/${encPath(repoPath)}?ref=${encodeURIComponent(targetBranch)}`,
    )
    sha = existing.sha
  } catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e
  }
  if (sha && confirmOverwrite && !(await confirmOverwrite(publicPath))) {
    throw new GitHubError(`Upload cancelled — ${publicPath} already exists and was left unchanged. Rename the file to upload it as a new image.`)
  }
  const body: Record<string, unknown> = {
    message: `content: upload image ${cleanSub}/${name} via dashboard`,
    content: bytesToBase64(bytes),
    branch: targetBranch,
  }
  if (sha) body.sha = sha
  await api(
    eff,
    `/repos/${encodeURIComponent(eff.owner)}/${encodeURIComponent(eff.repo)}/contents/${encPath(repoPath)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  )
  return publicPath
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

/* ---------- owner-managed gate allowlist (allowlist.json) ---------- */

/**
 * The login gate reads `allowlist.json` from the repo root on `main`
 * (see functions/_lib/gate.ts). Only the owner can change it in practice:
 * main is branch-protected and CODEOWNERS review is required, so members
 * cannot add themselves. Env ALLOWED_LOGINS + the owner remain a
 * fail-safe fallback in the gate.
 */
export const ALLOWLIST_PATH = 'allowlist.json'
export const ALLOWLIST_BRANCH = 'main'

export interface AllowlistFile { logins: string[]; sha: string | null }

export async function loadAllowlist(s: GitHubSettings): Promise<AllowlistFile> {
  // Owner-only in the client too (branch protection is the backstop):
  // a member token must never read/write the gate list through here.
  const login = await fetchLogin(s)
  if (!isOwnerLogin(login)) {
    throw new GitHubError('Team access is owner-only.')
  }
  try {
    const data = await api<{ content: string; sha: string }>(
      s,
      `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${ALLOWLIST_PATH}?ref=${ALLOWLIST_BRANCH}`,
    )
    const parsed = JSON.parse(decodeBase64(data.content)) as { logins?: unknown }
    const logins = Array.isArray(parsed.logins)
      ? parsed.logins.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).map((l) => l.trim())
      : []
    return { logins, sha: data.sha }
  } catch (e) {
    // No file yet: the owner (human login, never the org) is the seed list.
    if (e instanceof GitHubError && e.status === 404) return { logins: [OWNER_LOGIN], sha: null }
    throw e
  }
}

export async function saveAllowlist(s: GitHubSettings, logins: string[], sha: string | null): Promise<PublishResult> {
  const login = await fetchLogin(s)
  if (!isOwnerLogin(login)) {
    throw new GitHubError('Team access is owner-only.')
  }
  // The owner can never be removed from their own list.
  const cleaned = [...new Map(
    logins.map((l) => l.trim()).filter(Boolean).map((l) => [l.toLowerCase(), l]),
  ).values()]
  if (!cleaned.some(isOwnerLogin)) cleaned.unshift(OWNER_LOGIN)
  const body: Record<string, unknown> = {
    message: 'chore: update dashboard team allowlist via dashboard',
    content: encodeBase64(JSON.stringify({ logins: cleaned }, null, 2) + '\n'),
    branch: ALLOWLIST_BRANCH,
  }
  if (sha) body.sha = sha
  const data = await api<{ content: { sha: string }; commit: { html_url: string } }>(
    s,
    `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${ALLOWLIST_PATH}`,
    { method: 'PUT', body: JSON.stringify(body) },
  )
  return { commitUrl: data.commit.html_url, sha: data.content.sha }
}

export interface GitHubUserInfo { login: string; name: string | null; avatar_url: string; type?: string }

/** Verify a username exists; returns canonical-case login + avatar. */
export async function lookupUser(s: GitHubSettings, login: string): Promise<GitHubUserInfo> {
  try {
    return await api<GitHubUserInfo>(s, `/users/${encodeURIComponent(login.trim())}`)
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) {
      throw new GitHubError(`No GitHub account named "${login.trim()}" was found. Check the username and try again.`, 404)
    }
    throw e
  }
}

/* ---------- team publishing: member branch + pull request ---------- */

export interface PullRequestInfo { number: number; html_url: string; title: string }

const repoPath = (s: GitHubSettings) =>
  `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}`

/**
 * GitHub login of the token owner — each member uses their own PAT.
 *
 * Concurrent lookups for the SAME token share one in-flight /user
 * request (app mount + Publish mount + a load/publish starting in the
 * same tick used to fire several). This is request coalescing only:
 * nothing is cached past settle, stored, or reused by a later call —
 * every sequential identity check (notably the fail-closed check
 * before each publish/upload/allowlist write) still asks GitHub
 * fresh, so a revoked/changed token is never masked by a stale login.
 */
let loginInFlight: { token: string; promise: Promise<string> } | null = null
export function fetchLogin(s: GitHubSettings): Promise<string> {
  const token = s.token
  if (loginInFlight && loginInFlight.token === token) return loginInFlight.promise
  const promise = (async () => {
    const me = await api<{ login: string }>(s, '/user')
    if (!me.login) throw new GitHubError('Could not determine your GitHub login from this token. Check the token and retry.')
    return me.login
  })()
  loginInFlight = { token, promise }
  const clear = () => { if (loginInFlight?.promise === promise) loginInFlight = null }
  promise.then(clear, clear)
  return promise
}

/** content/<login>, sanitized to a valid branch name. */
export function memberBranchName(login: string): string {
  const clean = login.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '')
  return `content/${clean || 'member'}`
}

interface RefInfo { object: { sha: string } }

async function getRef(s: GitHubSettings, branch: string): Promise<string | null> {
  try {
    // Branch names with a slash stay literal in the refs path:
    // GET /git/ref/heads/content/<login>
    const ref = await api<RefInfo>(s, `${repoPath(s)}/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`)
    return ref.object.sha
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return null
    throw e
  }
}

interface PrListItem extends PullRequestInfo { head: { sha: string } }

async function listPrs(s: GitHubSettings, branch: string, state: 'open' | 'all'): Promise<PrListItem[]> {
  const head = encodeURIComponent(`${s.owner}:${branch}`)
  return api<PrListItem[]>(s, `${repoPath(s)}/pulls?state=${state}&head=${head}&base=${encodeURIComponent(s.branch)}&per_page=10`)
}

export async function findOpenPr(s: GitHubSettings, branch: string): Promise<PullRequestInfo | null> {
  const prs = await listPrs(s, branch, 'open')
  return prs[0] ? { number: prs[0].number, html_url: prs[0].html_url, title: prs[0].title } : null
}

export interface PreparedBranch { branch: string; openPr: PullRequestInfo | null; baseSha: string }

/**
 * Make sure content/<login> exists and is safe to commit onto:
 * - missing -> create at base HEAD
 * - open PR -> reuse as-is (new commits update the PR)
 * - no open PR and branch head == last closed/merged PR head -> reset to
 *   base HEAD (stale reviewed work must not resurrect)
 * - otherwise (unreviewed commits, e.g. images uploaded this session
 *   before submitting) -> reuse as-is, never destroy pending work
 */
export async function ensureMemberBranch(s: GitHubSettings, login: string): Promise<PreparedBranch> {
  // Pin non-owner settings here too, so every caller is covered.
  const eff = pinSettingsForLogin(s, login)
  const branch = memberBranchName(login)
  const baseSha = await getRef(eff, eff.branch)
  if (!baseSha) throw new GitHubError(`Base branch "${eff.branch}" was not found. Check the branch setting in Publish / GitHub.`, 404)
  const headSha = await getRef(eff, branch)
  if (headSha === null) {
    await api(eff, `${repoPath(eff)}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseSha }),
    })
    return { branch, openPr: null, baseSha }
  }
  // PR state is re-checked on EVERY submit/upload — never cached for the
  // session. If the previous PR was merged since the last submit, the
  // branch head still equals that merged PR's head and is reset to the
  // current base, so reviewed work cannot resurrect. Unreviewed commits
  // (head differs from the last PR head, e.g. images uploaded before
  // submitting) are never destroyed.
  const openPr = await findOpenPr(eff, branch)
  if (!openPr && headSha !== baseSha) {
    const past = await listPrs(eff, branch, 'all')
    if (past.length && past[0].head.sha === headSha) {
      await api(eff, `${repoPath(eff)}/git/refs/heads/${branch.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: baseSha, force: true }),
      })
    }
  }
  return { branch, openPr, baseSha }
}

async function createPr(s: GitHubSettings, branch: string, login: string): Promise<PullRequestInfo> {
  const pr = await api<PullRequestInfo>(s, `${repoPath(s)}/pulls`, {
    method: 'POST',
    body: JSON.stringify({
      title: `content: update portfolio content (@${login})`,
      head: branch,
      base: s.branch,
      body: [
        `Content update submitted from the KH-TECH dashboard by @${login}.`,
        '',
        'Please review the content changes and merge when ready — merging redeploys the live site automatically.',
      ].join('\n'),
    }),
  })
  return { number: pr.number, html_url: pr.html_url, title: pr.title }
}

export interface PrPublishResult {
  login: string
  branch: string
  pr: PullRequestInfo
  prCreated: boolean
  commitUrl: string | null
  sha: string | null
}

/**
 * Team-member publish: commit content.json to content/<login> and open
 * (or update) a PR into the base branch for the owner to review.
 * Images uploaded earlier in PR mode already sit on the member branch.
 */
export async function publishViaPullRequest(
  s: GitHubSettings,
  content: PortfolioContent,
  message: string,
): Promise<PrPublishResult> {
  const login = await fetchLogin(s)
  const eff = pinSettingsForLogin(s, login)
  const { branch, openPr, baseSha } = await ensureMemberBranch(eff, login)

  // Current content on the member branch (for sha + no-diff detection).
  let memberSha: string | null = null
  let memberJson: string | null = null
  try {
    const data = await api<{ content: string; sha: string }>(
      eff, `${repoPath(eff)}/contents/${encPath(eff.contentPath)}?ref=${encodeURIComponent(branch)}`,
    )
    memberSha = data.sha
    memberJson = JSON.stringify(normalizeContent(JSON.parse(decodeBase64(data.content))))
  } catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e
  }
  const headSha = await getRef(eff, branch)
  const contentChanged = memberJson !== JSON.stringify(normalizeContent(content))

  if (!contentChanged && headSha === baseSha && !openPr) {
    throw new GitHubError('Nothing to submit — your content matches the live version. Make a change first, then submit for review.')
  }

  let commitUrl: string | null = null
  let sha: string | null = memberSha
  if (contentChanged) {
    try {
      const result = await publishContent(eff, content, message, memberSha, branch)
      commitUrl = result.commitUrl
      sha = result.sha
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 409 || e.status === 422)) {
        throw new GitHubError(
          `Your branch changed on GitHub since it was loaded (${e.status}) — the previous pull request may have been merged or updated. ` +
          'Load from GitHub to refresh, then submit for review again.', e.status,
        )
      }
      throw e
    }
  }

  if (openPr) return { login, branch, pr: openPr, prCreated: false, commitUrl, sha }
  try {
    const pr = await createPr(eff, branch, login)
    return { login, branch, pr, prCreated: true, commitUrl, sha }
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) {
      // PR may have been created concurrently, or there is no diff.
      const existing = await findOpenPr(eff, branch)
      if (existing) return { login, branch, pr: existing, prCreated: false, commitUrl, sha }
      throw new GitHubError('GitHub found no differences to open a pull request for. Your content may already match the live version — load from GitHub to refresh, then try again.', 422)
    }
    throw e
  }
}
