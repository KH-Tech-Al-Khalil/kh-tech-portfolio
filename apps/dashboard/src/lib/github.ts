import {
  DEFAULT_GITHUB_SETTINGS, normalizeContent, slugify,
  type GitHubRepoSettings, type PortfolioContent,
} from '@kh-tech/shared'

export interface GitHubSettings extends GitHubRepoSettings {
  token: string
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
})

const KEY = 'kh-tech-github'

export function loadGitHubSettings(): GitHubSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...defaultGitHubSettings(), ...(JSON.parse(raw) as Partial<GitHubSettings>) }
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
    case 403: return 'GitHub refused access (403). The token may lack Contents permission for this repo, or you hit a rate limit. Wait a minute and retry.'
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
): Promise<PublishResult> {
  const body: Record<string, unknown> = {
    message: message.trim() || 'content: update portfolio content via dashboard',
    content: encodeBase64(JSON.stringify(content, null, 2) + '\n'),
    branch: s.branch,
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
  const cleanSub = subdir.replace(/^\/+|\/+$/g, '')
  const name = sanitizeFilename(file.name)
  const repoPath = `${s.imagesDir.replace(/\/+$/, '')}/${cleanSub}/${name}`
  // Existing file? Need its sha to overwrite.
  let sha: string | undefined
  try {
    const existing = await api<{ sha: string }>(
      s,
      `/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/contents/${encPath(repoPath)}?ref=${encodeURIComponent(s.branch)}`,
    )
    sha = existing.sha
  } catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const body: Record<string, unknown> = {
    message: `content: upload image ${cleanSub}/${name} via dashboard`,
    content: bytesToBase64(bytes),
    branch: s.branch,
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
