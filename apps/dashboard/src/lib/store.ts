import { computed, reactive, ref, watch } from 'vue'
import {
  cloneContent, contentHealth, isGitHubRepoConfigured, normalizeContent,
  pagesSiteUrl, seedContent, validateContent, type PortfolioContent,
} from '@kh-tech/shared'
import {
  effectivePublishMode, fetchLogin, isNonOwner, isRepoOwner, loadGitHubSettings,
  publishContent, publishViaPullRequest, saveGitHubSettings,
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
      if (env && env.content) return { content: normalizeContent(env.content), restoredAt: env.savedAt ?? null }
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
export const githubConfigured = computed(() =>
  !!(state.github.token.trim() && isGitHubRepoConfigured(state.github)),
)
/** Identity resolved and it is the repo owner. */
export const isOwner = computed(() => isRepoOwner(state.githubLogin, state.github.owner))
/** Identity resolved and it is NOT the owner — PR mode + locked settings. */
export const isMember = computed(() => isNonOwner(state.githubLogin, state.github.owner))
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
let confirmResolve: ((v: boolean) => void) | null = null
export function askConfirm(opts: { title: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  confirmState.title = opts.title
  confirmState.message = opts.message
  confirmState.confirmLabel = opts.confirmLabel ?? 'Confirm'
  confirmState.danger = !!opts.danger
  confirmState.open = true
  return new Promise((resolve) => { confirmResolve = resolve })
}
export function settleConfirm(v: boolean): void {
  confirmState.open = false
  confirmResolve?.(v)
  confirmResolve = null
}

/* ---------- content lifecycle ---------- */
let saveTimer: ReturnType<typeof setTimeout> | undefined
export function startAutosave(): void {
  watch(
    () => state.content,
    () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        try {
          const savedAt = new Date().toISOString()
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ content: state.content, savedAt } satisfies DraftEnvelope))
          state.draftSavedAt = savedAt
        } catch { /* storage full/blocked — draft simply won't persist */ }
      }, 500)
    },
    { deep: true },
  )
  watch(() => state.github, () => saveGitHubSettings(state.github), { deep: true })
}

export function replaceContent(content: PortfolioContent, opts: { snapshot?: boolean; sha?: string | null } = {}): void {
  state.content = normalizeContent(cloneContent(content))
  if (opts.snapshot) state.snapshot = JSON.stringify(state.content)
  if (opts.sha !== undefined) state.blobSha = opts.sha
}

export function markPublished(sha: string): void {
  state.blobSha = sha
  state.snapshot = JSON.stringify(state.content)
}

/** PR submitted: clean vs submitted content, but NOT live until merged. */
export function markSubmitted(): void {
  state.blobSha = null
  state.snapshot = JSON.stringify(state.content)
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
  // Safety net: never let a non-owner publish direct, even if identity
  // had not resolved when the header button was pressed.
  if (s.publishMode === 'direct' && s.token.trim()) {
    await refreshLogin().catch(() => '')
  }
  if (effectivePublishMode(state.githubLogin, s.owner, s.publishMode) === 'pull-request') {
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
export async function refreshLogin(): Promise<string> {
  const login = await fetchLogin(state.github)
  state.githubLogin = login
  const forced = effectivePublishMode(login, state.github.owner, state.github.publishMode)
  if (forced !== state.github.publishMode) {
    state.github.publishMode = forced
    saveGitHubSettings(state.github)
  }
  return login
}

export async function resetToSeed(): Promise<void> {
  if (!(await askConfirm({
    title: 'Reset to seed content?',
    message: 'This replaces everything in the editor with the original seed content. Your current draft will be overwritten (nothing is published until you press Publish).',
    confirmLabel: 'Reset to seed', danger: true,
  }))) return
  replaceContent(cloneContent(seedContent))
  state.snapshot = null
  state.blobSha = null
  toast('info', 'Editor reset to seed content.')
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
  replaceContent(cloneContent(seedContent))
  state.snapshot = null
  state.blobSha = null
  toast('info', 'Draft discarded.')
}

export function exportJson(): void {
  const blob = new Blob([JSON.stringify(state.content, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'content.json'
  a.click()
  URL.revokeObjectURL(url)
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
  let parsed: unknown
  try { parsed = JSON.parse(await file.text()) } catch {
    toast('error', 'That file is not valid JSON.')
    return
  }
  const normalized = normalizeContent(parsed)
  const found = validateContent(normalized)
  const errs = found.filter((i) => i.severity === 'error').length
  if (!(await askConfirm({
    title: 'Replace content with import?',
    message: `Imported file: ${normalized.projects.length} projects, ${normalized.team.length} team members, ${normalized.services.length} services. Validation: ${errs} error(s), ${found.length - errs} warning(s). This replaces the current editor content (publish to make it live).`,
    confirmLabel: 'Replace content',
  }))) return
  replaceContent(normalized)
  state.snapshot = null
  state.blobSha = null
  toast('success', 'Content imported into the editor.')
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
