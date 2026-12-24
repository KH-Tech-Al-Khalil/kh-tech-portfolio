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
 * Defaults preset to the live repo (khalilSarme/kh-tech-portfolio, from
 * DEFAULT_GITHUB_SETTINGS) — first run only needs a fine-grained PAT.
 * Owner/repo stay editable in Publish / GitHub for forks/renames; the
 * values are persisted in localStorage on this device.
 */
export const defaultGitHubSettings = (): GitHubSettings => ({
  ...DEFAULT_GITHUB_SETTINGS,
  token: '',
  publishMode: 'direct',
})

/** True when the token's login is the repository owner (case-insensitive). */
export function isRepoOwner(login: string, owner: string): boolean {
  return !!login.trim() && login.trim().toLowerCase() === owner.trim().toLowerCase()
}

/** True only once identity is known AND it is not the owner. */
export function isNonOwner(login: string, owner: string): boolean {
  return !!login.trim() && !isRepoOwner(login, owner)
}

/**
 * Effective publish mode: a known non-owner is ALWAYS pull-request,
 * whatever is stored. Unknown identity (no token yet) keeps the stored
 * mode so first-run setup is unaffected; the owner keeps their choice.
 */
export function effectivePublishMode(login: string, owner: string, stored: PublishMode): PublishMode {
  return isNonOwner(login, owner) ? 'pull-request' : stored
}

const KEY = 'kh-tech-github'

export function loadGitHubSettings(): GitHubSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const merged = { ...defaultGitHubSettings(), ...(JSON.parse(raw) as Partial<GitHubSettings>) }
      if (merged.publishMode !== 'pull-request') merged.publishMode = 'direct'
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

function friendly(status: number, detail: string): string {
  switch (status) {
    case 401: return 'GitHub rejected the token (401). Check the token is valid and not expired, then paste it again.'
    case 403: return 'GitHub refused access (403). The token may lack the needed permission for this repo (Contents: Read and write; Pull-request mode also needs Pull requests: Read and write), branch protection may be blocking a direct publish, or you hit a rate limit. Check the token permissions and wait a minute before retrying.'
    case 404: return 'Not found on GitHub (404). Check owner / repo / branch / path — and that the token has access to this repository.'
    case 409: return 'Conflict (409): the file changed on GitHub since you loaded it. Load from GitHub first, re-apply your changes, then publish again.'
    case 422: return `GitHub could not process the request (422). ${detail || 'Check the branch and file path.'}`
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
    throw new GitHubError(friendly(res.status, detail), res.status)
  }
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
  const data = await api<{ content: string; sha: string; encoding: string }>(
    s,
    `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${encPath(s.contentPath)}?ref=${encodeURIComponent(s.branch)}`,
  )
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
  const body: Record<string, unknown> = {
    message: message.trim() || 'content: update portfolio content via dashboard',
    content: encodeBase64(JSON.stringify(content, null, 2) + '\n'),
    branch: targetBranch,
  }
  if (sha) body.sha = sha
  const data = await api<{ content: { sha: string }; commit: { html_url: string } }>(
    s,
    `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${encPath(s.contentPath)}`,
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
 * Commit an image file to `${imagesDir}/${subdir}/<sanitized-name>` and
 * return its public path ("/images/<subdir>/<name>").
 */
export async function uploadImage(s: GitHubSettings, file: File, subdir: string): Promise<string> {
  // Images must land on the member branch for team members, never on the
  // protected base branch; they join the PR at submit time. Identity is
  // checked even in stored "direct" mode so a member who never opened
  // Publish settings still cannot commit uploads to main.
  let targetBranch = s.branch
  const login = await fetchLogin(s)
  if (effectivePublishMode(login, s.owner, s.publishMode) === 'pull-request') {
    targetBranch = (await ensureMemberBranch(s, login)).branch
  }
  const cleanSub = subdir.replace(/^\/+|\/+$/g, '')
  const name = sanitizeFilename(file.name)
  const repoPath = `${s.imagesDir.replace(/\/+$/, '')}/${cleanSub}/${name}`
  // Existing file? Need its sha to overwrite.
  let sha: string | undefined
  try {
    const existing = await api<{ sha: string }>(
      s,
      `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${encPath(repoPath)}?ref=${encodeURIComponent(targetBranch)}`,
    )
    sha = existing.sha
  } catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const body: Record<string, unknown> = {
    message: `content: upload image ${cleanSub}/${name} via dashboard`,
    content: bytesToBase64(bytes),
    branch: targetBranch,
  }
  if (sha) body.sha = sha
  await api(
    s,
    `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${encPath(repoPath)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  )
  return `/images/${cleanSub}/${name}`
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
    if (e instanceof GitHubError && e.status === 404) return { logins: [s.owner], sha: null }
    throw e
  }
}

export async function saveAllowlist(s: GitHubSettings, logins: string[], sha: string | null): Promise<PublishResult> {
  const body: Record<string, unknown> = {
    message: 'chore: update dashboard team allowlist via dashboard',
    content: encodeBase64(JSON.stringify({ logins }, null, 2) + '\n'),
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

export interface GitHubUserInfo { login: string; name: string | null; avatar_url: string }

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

/** GitHub login of the token owner — each member uses their own PAT. */
export async function fetchLogin(s: GitHubSettings): Promise<string> {
  const me = await api<{ login: string }>(s, '/user')
  if (!me.login) throw new GitHubError('Could not determine your GitHub login from this token. Check the token and retry.')
  return me.login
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

// Branches already prepared this session (image uploads commit before the
// PR exists, so re-running the reset logic mid-session could wipe them).
const preparedBranches = new Set<string>()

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
  const branch = memberBranchName(login)
  const baseSha = await getRef(s, s.branch)
  if (!baseSha) throw new GitHubError(`Base branch "${s.branch}" was not found. Check the branch setting in Publish / GitHub.`, 404)
  const key = `${s.owner}/${s.repo}:${branch}`
  const headSha = await getRef(s, branch)
  if (headSha === null) {
    await api(s, `${repoPath(s)}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseSha }),
    })
    preparedBranches.add(key)
    return { branch, openPr: null, baseSha }
  }
  const openPr = await findOpenPr(s, branch)
  if (!openPr && !preparedBranches.has(key) && headSha !== baseSha) {
    const past = await listPrs(s, branch, 'all')
    if (past.length && past[0].head.sha === headSha) {
      await api(s, `${repoPath(s)}/git/refs/heads/${branch.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: baseSha, force: true }),
      })
    }
  }
  preparedBranches.add(key)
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
  const { branch, openPr, baseSha } = await ensureMemberBranch(s, login)

  // Current content on the member branch (for sha + no-diff detection).
  let memberSha: string | null = null
  let memberJson: string | null = null
  try {
    const data = await api<{ content: string; sha: string }>(
      s, `${repoPath(s)}/contents/${encPath(s.contentPath)}?ref=${encodeURIComponent(branch)}`,
    )
    memberSha = data.sha
    memberJson = JSON.stringify(normalizeContent(JSON.parse(decodeBase64(data.content))))
  } catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e
  }
  const headSha = await getRef(s, branch)
  const contentChanged = memberJson !== JSON.stringify(normalizeContent(content))

  if (!contentChanged && headSha === baseSha && !openPr) {
    throw new GitHubError('Nothing to submit — your content matches the live version. Make a change first, then submit for review.')
  }

  let commitUrl: string | null = null
  let sha: string | null = memberSha
  if (contentChanged) {
    const result = await publishContent(s, content, message, memberSha, branch)
    commitUrl = result.commitUrl
    sha = result.sha
  }

  if (openPr) return { login, branch, pr: openPr, prCreated: false, commitUrl, sha }
  try {
    const pr = await createPr(s, branch, login)
    return { login, branch, pr, prCreated: true, commitUrl, sha }
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) {
      // PR may have been created concurrently, or there is no diff.
      const existing = await findOpenPr(s, branch)
      if (existing) return { login, branch, pr: existing, prCreated: false, commitUrl, sha }
      throw new GitHubError('GitHub found no differences to open a pull request for. Your content may already match the live version — load from GitHub to refresh, then try again.', 422)
    }
    throw e
  }
}
