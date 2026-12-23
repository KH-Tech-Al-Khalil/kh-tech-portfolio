/**
 * GitHub contents-API client for publishing portfolio content.
 *
 * The PAT is never handled here beyond being passed in by the caller
 * (it is stored only in expo-secure-store — see src/store.tsx).
 * Publishing = PUT content.json with the current blob sha, which creates
 * a commit on the configured branch and triggers the GitHub Pages deploy.
 */
import * as FileSystem from 'expo-file-system'
import {
  DEFAULT_GITHUB_SETTINGS,
  normalizeContent,
  slugify,
  type GitHubRepoSettings,
  type PortfolioContent,
} from '@kh-tech/shared'
import { base64Decode, base64Encode } from './base64'

export type GitHubSettings = GitHubRepoSettings

/**
 * Preset defaults: owner "khalilSarme", repo "kh-tech-portfolio" (from
 * DEFAULT_GITHUB_SETTINGS in @kh-tech/shared) — so first run only needs a
 * PAT. Owner/repo/branch/paths stay editable in the Publish tab and persist
 * in AsyncStorage.
 */
export const defaultGitHubSettings: GitHubSettings = {
  ...DEFAULT_GITHUB_SETTINGS,
}

export class GitHubError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'GitHubError'
    this.status = status
  }
}

function friendlyMessage(status: number, detail: string): string {
  switch (status) {
    case 401:
      return 'GitHub rejected the token (401). Check that the PAT is correct and has not expired, then save it again.'
    case 403:
      return 'GitHub denied access (403). The token probably lacks "Contents: Read and write" permission for this repository (or a rate limit was hit).'
    case 404:
      return 'Not found on GitHub (404). Check owner / repo / branch / content path — and that the token can access this repository.'
    case 409:
      return 'Conflict (409): the file changed on GitHub since it was loaded. Load the latest content first, re-apply your edits, then publish again.'
    case 422:
      return `GitHub could not process the request (422). ${detail}`.trim()
    default:
      return `GitHub request failed (${status}). ${detail}`.trim()
  }
}

interface GitHubErrorBody {
  message?: string
}

async function api<T>(
  token: string,
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`https://api.github.com${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token.trim()}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init?.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new GitHubError(
      0,
      'Network error — could not reach api.github.com. Check your connection and try again.',
    )
  }
  const text = await response.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text) as unknown
    } catch {
      data = null
    }
  }
  if (!response.ok) {
    const detail =
      data && typeof data === 'object'
        ? ((data as GitHubErrorBody).message ?? '')
        : ''
    throw new GitHubError(response.status, friendlyMessage(response.status, detail))
  }
  return data as T
}

function encodePath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/')
}

function contentsPath(settings: GitHubSettings, path: string): string {
  return `/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(
    settings.repo,
  )}/contents/${encodePath(path)}`
}

export interface ConnectionInfo {
  fullName: string
  defaultBranch: string
  canPush: boolean
}

interface RepoResponse {
  full_name: string
  default_branch: string
  permissions?: { push?: boolean; admin?: boolean }
}

/** Verify the token can see the repo (and whether it can push). */
export async function testConnection(
  token: string,
  settings: GitHubSettings,
): Promise<ConnectionInfo> {
  const repo = await api<RepoResponse>(
    token,
    `/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}`,
  )
  return {
    fullName: repo.full_name,
    defaultBranch: repo.default_branch,
    canPush: Boolean(repo.permissions?.push || repo.permissions?.admin),
  }
}

interface ContentsResponse {
  content?: string
  encoding?: string
  sha: string
  html_url?: string
}

export interface LoadedContent {
  content: PortfolioContent
  /** Blob sha — required to publish without a conflict. */
  sha: string
}

/** Download and normalize content.json from the repo. */
export async function loadContent(
  token: string,
  settings: GitHubSettings,
): Promise<LoadedContent> {
  const file = await api<ContentsResponse>(
    token,
    `${contentsPath(settings, settings.contentPath)}?ref=${encodeURIComponent(settings.branch)}`,
  )
  if (!file.content) {
    throw new GitHubError(
      0,
      'GitHub returned no file content (the file may be larger than 1 MB).',
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(base64Decode(file.content)) as unknown
  } catch {
    throw new GitHubError(0, 'content.json on GitHub is not valid JSON.')
  }
  return { content: normalizeContent(parsed), sha: file.sha }
}

interface PutResponse {
  commit?: { sha?: string; html_url?: string }
  content?: { sha?: string; html_url?: string }
}

export interface PublishResult {
  commitSha: string
  commitUrl: string
  /** New blob sha of content.json after the commit. */
  blobSha: string
}

/**
 * Commit content.json. If `knownSha` is not supplied the current sha is
 * fetched first (a stale sha yields a friendly 409 from GitHub).
 */
export async function publishContent(
  token: string,
  settings: GitHubSettings,
  content: PortfolioContent,
  message: string,
  knownSha?: string,
): Promise<PublishResult> {
  let sha = knownSha
  if (!sha) {
    const current = await api<ContentsResponse>(
      token,
      `${contentsPath(settings, settings.contentPath)}?ref=${encodeURIComponent(settings.branch)}`,
    )
    sha = current.sha
  }
  const json = `${JSON.stringify(content, null, 2)}\n`
  const result = await api<PutResponse>(
    token,
    contentsPath(settings, settings.contentPath),
    {
      method: 'PUT',
      body: {
        message: message.trim() || 'Update portfolio content',
        content: base64Encode(json),
        sha,
        branch: settings.branch,
      },
    },
  )
  return {
    commitSha: result.commit?.sha ?? '',
    commitUrl: result.commit?.html_url ?? '',
    blobSha: result.content?.sha ?? '',
  }
}

/**
 * Upload a picked image into `<imagesDir>/<subdir>/` and return the public
 * path the portfolio serves it from, e.g. "/images/projects/foo-123.jpg".
 * A timestamp suffix avoids collisions (PUT without sha only creates).
 */
export async function uploadImage(
  token: string,
  settings: GitHubSettings,
  localUri: string,
  subdir: string,
  suggestedName?: string,
): Promise<string> {
  const base64 = await FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  })

  const rawName =
    suggestedName?.trim() ||
    decodeURIComponent(localUri.split('/').pop() ?? 'image.jpg')
  const dot = rawName.lastIndexOf('.')
  const stem = slugify(dot > 0 ? rawName.slice(0, dot) : rawName) || 'image'
  const ext = (dot > 0 ? rawName.slice(dot + 1) : 'jpg')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  const fileName = `${stem}-${Date.now().toString(36)}.${ext || 'jpg'}`

  const cleanSubdir = subdir.replace(/^\/+|\/+$/g, '')
  const repoPath = `${settings.imagesDir.replace(/\/+$/g, '')}/${cleanSubdir}/${fileName}`

  await api<PutResponse>(token, contentsPath(settings, repoPath), {
    method: 'PUT',
    body: {
      message: `Upload image ${fileName}`,
      content: base64,
      branch: settings.branch,
    },
  })

  return `/images/${cleanSubdir}/${fileName}`
}
