import { computed, reactive, ref, watch } from 'vue'
import {
  cloneContent, contentHealth, isGitHubRepoConfigured, normalizeContent,
  pagesSiteUrl, seedContent, validateContent, type PortfolioContent,
} from '@kh-tech/shared'
import {
  decidePublishMode, fetchLogin, isNonOwner, isOwnerLogin, loadGitHubSettings,
  pinSettingsForLogin, publishContent, publishViaPullRequest, saveGitHubSettings,
  type GitHubSettings, type PullRequestInfo,
} from './github'
import type { SectionId } from './helpers'

const DRAFT_KEY = 'kh-tech-draft'
const THEME_KEY = 'kh-tech-dashboard-theme'

interface DraftEnvelope { content: PortfolioContent; savedAt: string }

function initialContent(): { content: PortfolioContent; restoredAt: string | null } {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (raw) {
      const env = JSON.parse(raw) as DraftEnvelope
      if (env && env.content) {
        return {
          content: normalizeContent(env.content),
          restoredAt: typeof env.savedAt === 'string' ? env.savedAt : null,
        }
      }
    }
  } catch { /* fall through to seed */ }
  return { content: cloneContent(seedContent), restoredAt: null }
}

const init = initialContent()

export const state = reactive({
  content: init.content as PortfolioContent,
  section: 'overview' as SectionId,
  sidebarOpen: false,
  draftSavedAt: init.restoredAt as string | null,
  draftRestored: !!init.restoredAt,
  /** JSON snapshot of last loaded/published content, for dirty + diff checks. */
  snapshot: null as string | null,
  /** What the snapshot represents — "submitted" (PR) is NOT live yet. */
  snapshotKind: null as 'loaded' | 'published' | 'submitted' | null,
  /** True when the last draft autosave failed (storage full/blocked). */
  draftSaveFailed: false,
  blobSha: null as string | null,
  github: loadGitHubSettings() as GitHubSettings,
  /** GitHub login behind the current token (cached after first lookup). */
  githubLogin: '' as string,
  /** Last pull request opened/updated in pull-request mode. */
  lastPr: null as PullRequestInfo | null,
  busy: '' as string,
})

export const issues = computed(() => validateContent(state.content))
export const health = computed(() => contentHealth(state.content))
export const errors = computed(() => issues.value.filter((i) => i.severity === 'error'))
export const warnings = computed(() => issues.value.filter((i) => i.severity === 'warning'))
export const isDirty = computed(() =>
  state.snapshot !== null && JSON.stringify(state.content) !== state.snapshot,
)
/**
 * Work that Load-from-GitHub would destroy: either unpublished changes
 * vs the loaded baseline, or — with no baseline yet (seed/draft/import)
 * — anything that differs from untouched seed content. Without this,
 * editing the seed or an imported file and pressing Load silently
 * overwrote the editor.
 */
export const hasUnpublishedWork = computed(() => {
  if (state.snapshot !== null) return isDirty.value
  return JSON.stringify(state.content)
    !== JSON.stringify(normalizeContent(cloneContent(seedContent)))
})
export const githubConfigured = computed(() =>
  !!(state.github.token.trim() && isGitHubRepoConfigured(state.github)),
)
/** Identity resolved and it is the repo owner. */
export const isOwner = computed(() => isOwnerLogin(state.githubLogin))
/** Identity resolved and it is NOT the owner — PR mode + locked settings. */
export const isMember = computed(() => isNonOwner(state.githubLogin))
/** Live GitHub Pages URL derived from the configured owner/repo ('' until set). */
export const siteUrl = computed(() => pagesSiteUrl(state.github))

export function issueFor(path: string): string | undefined {
  return issues.value.find((i) => i.path === path)?.message
}

/* ---------- toasts ---------- */
export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string }
export const toasts = ref<Toast[]>([])
let toastId = 0
export function toast(kind: Toast['kind'], text: string): void {
  const id = ++toastId
  toasts.value.push({ id, kind, text })
  setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id) }, kind === 'error' ? 8000 : 4500)
}

/* ---------- confirm modal ---------- */
export const confirmState = reactive({
  open: false, title: '', message: '', confirmLabel: 'Confirm', danger: false,
})
type ConfirmOpts = { title: string; message: string; confirmLabel?: string; danger?: boolean }
let confirmResolve: ((v: boolean) => void) | null = null
const confirmQueue: { opts: ConfirmOpts; resolve: (v: boolean) => void }[] = []
function showConfirm(opts: ConfirmOpts, resolve: (v: boolean) => void): void {
  confirmState.title = opts.title
  confirmState.message = opts.message
  confirmState.confirmLabel = opts.confirmLabel ?? 'Confirm'
  confirmState.danger = !!opts.danger
  confirmState.open = true
  confirmResolve = resolve
}
/**
 * Ask for confirmation. If a confirm is already open the request is
 * QUEUED and shown next — a promise is never orphaned/overwritten.
 */
export function askConfirm(opts: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => {
    if (confirmState.open || confirmResolve) confirmQueue.push({ opts, resolve })
    else showConfirm(opts, resolve)
  })
}
export function settleConfirm(v: boolean): void {
  const resolve = confirmResolve
  confirmResolve = null
  const next = confirmQueue.shift()
  if (next) showConfirm(next.opts, next.resolve)
  else confirmState.open = false
  resolve?.(v)
}

/* ---------- content lifecycle ---------- */
let saveTimer: ReturnType<typeof setTimeout> | undefined
let suppressNextAutosave = false
export function startAutosave(): void {
  watch(
    () => state.content,
    () => {
      if (suppressNextAutosave) {
        suppressNextAutosave = false
        clearTimeout(saveTimer)
        return
      }
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        try {
          const savedAt = new Date().toISOString()
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ content: state.content, savedAt } satisfies DraftEnvelope))
          state.draftSavedAt = savedAt
          state.draftSaveFailed = false
        } catch {
          // Storage full/blocked: say so instead of claiming "saved".
          if (!state.draftSaveFailed) {
            toast('error', 'Draft could not be saved on this device (storage full or blocked). Export content.json as a backup.')
          }
          state.draftSaveFailed = true
        }
      }, 500)
    },
    { deep: true },
  )
  watch(() => state.github, () => saveGitHubSettings(state.github), { deep: true })
  // The 500ms debounce must not lose the last edit when the phone
  // backgrounds the PWA: flush as soon as the page is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !suppressNextAutosave) flushDraft()
  })
  // A different token means a possibly different identity: never keep
  // showing/using the previous token's login.
  watch(() => state.github.token, () => { state.githubLogin = '' })
}

/** Write the draft immediately (before update reload / page hide). */
export function flushDraft(): void {
  clearTimeout(saveTimer)
  try {
    const savedAt = new Date().toISOString()
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ content: state.content, savedAt } satisfies DraftEnvelope))
    state.draftSavedAt = savedAt
    state.draftSaveFailed = false
  } catch {
    state.draftSaveFailed = true
  }
}

export function replaceContent(content: PortfolioContent, opts: { snapshot?: boolean; sha?: string | null } = {}): void {
  state.content = normalizeContent(cloneContent(content))
  state.draftRestored = false
  if (opts.snapshot) {
    state.snapshot = JSON.stringify(state.content)
    state.snapshotKind = 'loaded'
  }
  if (opts.sha !== undefined) state.blobSha = opts.sha
}

export function markPublished(sha: string): void {
  state.blobSha = sha
  state.snapshot = JSON.stringify(state.content)
  state.snapshotKind = 'published'
}

/** PR submitted: clean vs submitted content, but NOT live until merged. */
export function markSubmitted(): void {
  state.blobSha = null
  state.snapshot = JSON.stringify(state.content)
  state.snapshotKind = 'submitted'
}

export interface PublishOutcome {
  mode: 'direct' | 'pull-request'
  commitUrl: string | null
  pr: PullRequestInfo | null
  prCreated: boolean
  login: string
  branch: string
}

/** Single publish pipeline honoring the configured mode. */
export async function publishFlow(message: string): Promise<PublishOutcome> {
  const s = state.github
  if (!s.token.trim()) {
    throw new Error('No GitHub token configured. Add your own token in Publish / GitHub, then publish.')
  }
  // Fail-closed: identity is resolved FRESH before every publish.
  // Direct mode is attempted only for a verified repo owner; if the
  // identity check fails, publishing is refused (decidePublishMode
  // throws) rather than falling through to a direct commit. A verified
  // non-owner is forced into pull-request mode with pinned settings.
  let identityError: unknown = null
  try { await refreshLogin() } catch (e) { identityError = e; state.githubLogin = '' }
  const mode = decidePublishMode(state.githubLogin, s.publishMode, identityError)
  if (mode === 'pull-request') {
    const r = await publishViaPullRequest(s, state.content, message)
    state.githubLogin = r.login
    state.lastPr = r.pr
    markSubmitted()
    return { mode: 'pull-request', commitUrl: r.commitUrl, pr: r.pr, prCreated: r.prCreated, login: r.login, branch: r.branch }
  }
  const r = await publishContent(s, state.content, message, state.blobSha)
  markPublished(r.sha)
  return { mode: 'direct', commitUrl: r.commitUrl, pr: null, prCreated: false, login: state.githubLogin, branch: s.branch }
}

/**
 * Resolve (and cache) the login behind the current token. A non-owner is
 * forced into pull-request mode (persisted) — direct publishing to the
 * base branch is owner-only.
 */
let loginSeq = 0
let loginRefreshInFlight: { token: string; promise: Promise<string> } | null = null
export function refreshLogin(): Promise<string> {
  // Coalesce concurrent refreshes for the same token (app mount and
  // Publish-section mount racing used to make the loser throw a bogus
  // "token changed" error and clear the winner's identity). Sequential
  // calls are never served from cache: publish still re-verifies fresh.
  const token = state.github.token
  if (loginRefreshInFlight && loginRefreshInFlight.token === token) {
    return loginRefreshInFlight.promise
  }
  const promise = refreshLoginFresh()
  loginRefreshInFlight = { token, promise }
  const clear = () => {
    if (loginRefreshInFlight?.promise === promise) loginRefreshInFlight = null
  }
  promise.then(clear, clear)
  return promise
}

async function refreshLoginFresh(): Promise<string> {
  const seq = ++loginSeq
  const tokenAtStart = state.github.token
  let login: string
  try {
    login = await fetchLogin(state.github)
  } catch (e) {
    // Failed identity check: clear any previous login so no stale
    // identity can unlock direct mode or owner-only UI.
    if (seq === loginSeq) state.githubLogin = ''
    throw e
  }
  // Sequence guard: a slower /user response for an older token must
  // never overwrite the identity of the current token.
  if (seq !== loginSeq || state.github.token !== tokenAtStart) {
    throw new Error('The token changed while your identity was being verified. Retry to publish with the current token.')
  }
  state.githubLogin = login
  // Pin a non-owner's stored settings to the canonical defaults (and
  // force pull-request mode) so the UI and storage match what the
  // publish pipeline will actually use.
  const pinned = pinSettingsForLogin(state.github, login)
  if (pinned !== state.github) {
    Object.assign(state.github, pinned)
    saveGitHubSettings(state.github)
  }
  return login
}

export async function resetToSeed(): Promise<void> {
  if (!(await askConfirm({
    title: 'Reset to seed content?',
    message: 'This replaces everything in the editor with the original seed content (empty team/projects/testimonials and a placeholder contact email). Your current draft will be overwritten. Nothing is published until you press Publish, and Load from GitHub brings the live content back.',
    confirmLabel: 'Reset to seed', danger: true,
  }))) return
  replaceContent(cloneContent(seedContent))
  state.snapshot = null
  state.snapshotKind = null
  state.blobSha = null
  toast('info', 'Editor reset to seed content. Load from GitHub to get the live content back.')
}

export async function discardDraft(): Promise<void> {
  if (!(await askConfirm({
    title: 'Discard local draft?',
    message: 'The autosaved draft on this device will be deleted and the editor reset to seed content. Published content on GitHub is not affected.',
    confirmLabel: 'Discard draft', danger: true,
  }))) return
  try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
  state.draftSavedAt = null
  state.draftRestored = false
  state.draftSaveFailed = false
  // Suppress the autosave this replacement would trigger — otherwise
  // the seed content is re-saved as a "draft" 500ms after discarding.
  suppressNextAutosave = true
  clearTimeout(saveTimer)
  replaceContent(cloneContent(seedContent))
  state.snapshot = null
  state.snapshotKind = null
  state.blobSha = null
  toast('info', 'Draft discarded. The editor shows seed content; load from GitHub for the live content.')
}

export function exportJson(): void {
  const blob = new Blob([JSON.stringify(state.content, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'content.json'
  a.click()
  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast('success', 'content.json downloaded.')
}

export async function copyJson(): Promise<void> {
  try {
    await navigator.clipboard.writeText(JSON.stringify(state.content, null, 2))
    toast('success', 'Content JSON copied to clipboard.')
  } catch {
    toast('error', 'Clipboard access was blocked.')
  }
}

export async function importJsonFile(file: File): Promise<void> {
  if (file.size > 2 * 1024 * 1024) {
    toast('error', 'That file is larger than 2 MB — a content.json should be far smaller. Import cancelled.')
    return
  }
  let parsed: unknown
  try { parsed = JSON.parse(await file.text()) } catch {
    toast('error', 'That file is not valid JSON.')
    return
  }
  const knownKeys = ['version', 'site', 'seo', 'theme', 'services', 'process', 'team', 'projects', 'testimonials']
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
    || !knownKeys.some((key) => key in (parsed as Record<string, unknown>))) {
    toast('error', 'That JSON does not look like a KH-TECH content.json (no site/projects/team sections). Import cancelled.')
    return
  }
  const record = parsed as Record<string, unknown>
  const unknownKeys = Object.keys(record).filter((key) => !knownKeys.includes(key))
  const version = typeof record.version === 'number' ? record.version : null
  const normalized = normalizeContent(parsed)
  const found = validateContent(normalized)
  const errs = found.filter((i) => i.severity === 'error').length
  const notes: string[] = []
  if (unknownKeys.length) {
    notes.push(`Unknown field(s) will be dropped: ${unknownKeys.join(', ')}.`)
  }
  if (version !== null && version > normalized.version) {
    notes.push(`The file is content version ${version}, newer than this dashboard understands (${normalized.version}) — newer fields may be lost.`)
  }
  if (!(await askConfirm({
    title: 'Replace content with import?',
    message: `Imported file: ${normalized.projects.length} projects, ${normalized.team.length} team members, ${normalized.services.length} services. Validation: ${errs} error(s), ${found.length - errs} warning(s). ${notes.join(' ')} This replaces the current editor content and its autosaved draft (publish to make it live).`,
    confirmLabel: 'Replace content',
  }))) return
  replaceContent(normalized)
  state.snapshot = null
  state.snapshotKind = null
  state.blobSha = null
  toast('success', 'Content imported into the editor. It is not live until you publish.')
}

/* ---------- dashboard theme ---------- */
export const dashTheme = ref<'dark' | 'light'>(
  document.documentElement.classList.contains('dark') ? 'dark' : 'light',
)
export function toggleDashTheme(): void {
  dashTheme.value = dashTheme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.classList.toggle('dark', dashTheme.value === 'dark')
  try { localStorage.setItem(THEME_KEY, dashTheme.value) } catch { /* ignore */ }
}

export function goSection(id: SectionId): void {
  state.section = id
  state.sidebarOpen = false
  // Hash reflects the section so PWA shortcuts / deep links (#/projects,
  // #/publish) and reloads land in the right place.
  if (window.location.hash !== `#/${id}`) {
    history.replaceState(null, '', `#/${id}`)
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
