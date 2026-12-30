<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import AppIcon from './components/AppIcon.vue'
import logoUrl from './assets/logo.png'
import ConfirmModal from './components/ConfirmModal.vue'
import PwaBanner from './components/PwaBanner.vue'
import OverviewSection from './sections/OverviewSection.vue'
import SectionSkeleton from './components/SectionSkeleton.vue'
import SectionLoadError from './components/SectionLoadError.vue'
import type { SectionId } from './lib/helpers'

/*
 * Section-level code splitting: Overview (the default landing section)
 * ships in the initial bundle; every other section is a lazy chunk
 * downloaded on first visit, with a skeleton instead of a blank flash
 * and an error card (never a dead blank) if the chunk cannot load —
 * e.g. offline before that section was ever opened, or a stale chunk
 * name after a deploy. Chunks are prefetched on nav hover/focus so a
 * deliberate switch usually resolves before the click lands. The
 * service worker precaches only the shell + entry assets and runtime-
 * caches each section chunk after its first successful load.
 */
const sectionLoaders: Partial<Record<SectionId, () => Promise<Component>>> = {
  site: () => import('./sections/SiteSection.vue'),
  seo: () => import('./sections/SeoSection.vue'),
  theme: () => import('./sections/ThemeSection.vue'),
  services: () => import('./sections/ServicesSection.vue'),
  process: () => import('./sections/ProcessSection.vue'),
  team: () => import('./sections/TeamSection.vue'),
  projects: () => import('./sections/ProjectsSection.vue'),
  testimonials: () => import('./sections/TestimonialsSection.vue'),
  publish: () => import('./sections/PublishSection.vue'),
  licenses: () => import('./sections/LicensesSection.vue'),
  help: () => import('./sections/HelpSection.vue'),
}
function lazySection(id: SectionId) {
  return defineAsyncComponent({
    loader: sectionLoaders[id] as () => Promise<Component>,
    loadingComponent: SectionSkeleton,
    errorComponent: SectionLoadError,
    // Skeleton immediately (no blank frame); a prefetched/cached chunk
    // resolves in a microtask, before the skeleton can paint.
    delay: 0,
    timeout: 20000,
  })
}
const SiteSection = lazySection('site')
const SeoSection = lazySection('seo')
const ThemeSection = lazySection('theme')
const ServicesSection = lazySection('services')
const ProcessSection = lazySection('process')
const TeamSection = lazySection('team')
const ProjectsSection = lazySection('projects')
const TestimonialsSection = lazySection('testimonials')
const PublishSection = lazySection('publish')
const LicensesSection = lazySection('licenses')
const HelpSection = lazySection('help')

/** Warm a section chunk on nav hover/focus/touch — import() is cached. */
function prefetchSection(id: SectionId) {
  void sectionLoaders[id]?.().catch(() => { /* real navigation retries */ })
}
import { loadContent } from './lib/github'
import { SECTIONS } from './lib/helpers'
import {
  askConfirm, confirmState, dashTheme, errors, githubConfigured, goSection,
  hasUnpublishedWork, isDirty, isOwner, publishFlow,
  refreshLogin, replaceContent, siteUrl, startAutosave, state, toast, toasts, toggleDashTheme,
} from './lib/store'

onMounted(() => {
  startAutosave()
  // Resolve identity early so a team member is forced into pull-request
  // mode (header button included) before ever opening Publish settings.
  if (state.github.token.trim()) void refreshLogin().catch(() => { state.githubLogin = '' })
  // Deep links / PWA shortcuts: #/projects, #/publish, …
  const fromHash = () => {
    const id = window.location.hash.replace(/^#\//, '')
    if (SECTIONS.some((s) => s.id === id) && state.section !== id) {
      goSection(id as typeof state.section)
    }
  }
  fromHash()
  window.addEventListener('hashchange', fromHash)
})

// Dashboard accent follows the site accent hue being edited.
watch(() => state.content.theme.accentHue, (hue) => {
  document.documentElement.style.setProperty('--accent-hue', String(hue))
}, { immediate: true })

const savedLabel = computed(() => {
  if (state.draftSaveFailed) return 'Draft save failed on this device'
  if (!state.draftSavedAt) return 'No draft saved yet'
  const d = new Date(state.draftSavedAt)
  return `Draft saved ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
})
const sectionLabel = computed(() => SECTIONS.find((s) => s.id === state.section)?.label ?? '')
// Owner-only sections (Licenses) are hidden from team members entirely.
const visibleSections = computed(() => SECTIONS.filter((s) => !s.ownerOnly || isOwner.value))

/* Mobile sidebar: off-canvas below lg, always visible on desktop.
   While closed on mobile it must be inert (unfocusable + hidden from
   assistive tech), not merely translated off-screen. */
const sidebarRef = ref<HTMLElement | null>(null)
const menuButtonRef = ref<HTMLButtonElement | null>(null)
const closeButtonRef = ref<HTMLButtonElement | null>(null)
const isMobileViewport = ref(false)
let mobileQuery: MediaQueryList | null = null
const onMobileChange = (e: MediaQueryListEvent) => { isMobileViewport.value = e.matches }
const sidebarInert = computed(() => isMobileViewport.value && !state.sidebarOpen)

function closeSidebar() { state.sidebarOpen = false }

watch(() => state.sidebarOpen, async (open) => {
  if (!isMobileViewport.value) return
  await nextTick()
  if (open) {
    closeButtonRef.value?.focus()
  } else if (sidebarRef.value?.contains(document.activeElement)) {
    // Focus was inside the now-inert sidebar: return it to the opener.
    menuButtonRef.value?.focus()
  }
})

function onGlobalKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !state.sidebarOpen || !isMobileViewport.value) return
  if (confirmState.open) return // the modal handles its own Escape
  closeSidebar()
}

onMounted(() => {
  mobileQuery = window.matchMedia('(max-width: 1023.98px)')
  isMobileViewport.value = mobileQuery.matches
  mobileQuery.addEventListener('change', onMobileChange)
  document.addEventListener('keydown', onGlobalKeydown)
})
onBeforeUnmount(() => {
  mobileQuery?.removeEventListener('change', onMobileChange)
  document.removeEventListener('keydown', onGlobalKeydown)
})

function dismissToast(id: number) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

async function quickLoad() {
  if (!githubConfigured.value) { goSection('publish'); toast('info', 'Add your GitHub token first, then load.'); return }
  if (hasUnpublishedWork.value && !(await askConfirm({
    title: 'Replace editor with GitHub version?',
    message: state.snapshot
      ? 'You have unpublished changes. Loading will replace the editor content and overwrite the autosaved draft.'
      : 'The editor has not been loaded from GitHub yet, and its current content (draft/import/seed edits) differs from seed. Loading will replace it and overwrite the autosaved draft.',
    confirmLabel: 'Load from GitHub', danger: true,
  }))) return
  state.busy = 'Loading from GitHub…'
  try {
    const { content, sha } = await loadContent(state.github)
    replaceContent(content, { snapshot: true, sha })
    toast('success', 'Content loaded from GitHub.')
  } catch (err) { toast('error', err instanceof Error ? err.message : 'Load failed.') }
  finally { state.busy = '' }
}

const isPrMode = computed(() => state.github.publishMode === 'pull-request')

// The login gate only exists on the Cloudflare Pages host; hide the
// logout button on GitHub Pages and in the desktop (file://) app.
const showLogout = typeof window !== 'undefined'
  && window.location.protocol.startsWith('http')
  && !window.location.hostname.endsWith('github.io')

async function logout() {
  if (!(await askConfirm({
    title: 'Log out?',
    message: 'This clears the sign-in cookie, the stored GitHub token, the autosaved draft and the cached app shell on this device. Publish or export first if you have unpublished work.',
    confirmLabel: 'Log out', danger: true,
  }))) return
  // Honesty: a failed server logout may leave the session cookie
  // valid on this device, so remember it and warn below instead of
  // silently pretending sign-out succeeded. Local clearing happens
  // either way.
  let serverLogoutFailed = false
  try {
    const res = await fetch('/auth/logout', { method: 'POST', headers: { Accept: 'application/json' } })
    if (!res.ok) serverLogoutFailed = true
  } catch { serverLogoutFailed = true }
  // Shared-device safety: the stored GitHub token (kh-tech-github),
  // the autosaved draft and the cached app shell must not survive
  // logout for the next person. Theme preference is kept.
  try {
    localStorage.removeItem('kh-tech-github')
    localStorage.removeItem('kh-tech-draft')
    sessionStorage.clear()
  } catch { /* storage blocked — redirect anyway */ }
  try {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    }
  } catch { /* cache cleanup is best-effort */ }
  try {
    // Unregister the service worker too, so no cached shell can be
    // served to the next person on a shared device; it re-registers
    // on the next sign-in.
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((r) => r.unregister()))
    }
  } catch { /* service-worker cleanup is best-effort */ }
  if (serverLogoutFailed) {
    await askConfirm({
      title: 'Server sign-out could not be confirmed',
      message: 'Your token, draft and cached shell were cleared on this device, but the server did not confirm sign-out, so the session cookie may still be valid here. On a shared device, close all dashboard tabs (or the whole browser) after continuing.',
      confirmLabel: 'Continue to login', danger: true,
    })
  }
  window.location.href = '/login'
}

async function quickPublish() {
  if (!githubConfigured.value || errors.value.length) { goSection('publish'); return }
  // Verify identity BEFORE the confirm so the dialog (direct vs
  // submit-for-review) matches what will actually happen — a member
  // whose identity has not resolved yet must never see "Publish".
  try { await refreshLogin() } catch {
    state.githubLogin = ''
    toast('error', 'Could not verify your GitHub identity, so publishing was refused. Check the token and your connection, then retry.')
    return
  }
  const warnings: string[] = []
  if (!state.snapshot) {
    warnings.push('You have not loaded the live content from GitHub in this session, so there is no diff baseline — publishing overwrites the live content.json with exactly what is in the editor.')
  } else if (!isDirty.value && !isPrMode.value) {
    warnings.push('The editor matches the loaded/published version, so this creates a commit with no content change (it does re-trigger the site redeploy).')
  }
  const warningText = warnings.length ? ` ${warnings.join(' ')}` : ''
  if (!(await askConfirm(isPrMode.value ? {
    title: 'Submit for review?',
    message: `Commits your changes to your branch and opens a pull request into ${state.github.branch} for the owner to review and merge. The live site updates only after the merge.${warningText}`,
    confirmLabel: 'Submit for review',
  } : {
    title: 'Publish to GitHub?',
    message: `Commits content.json to ${state.github.owner}/${state.github.repo} (${state.github.branch}) and triggers the Pages redeploy. Use Publish / GitHub to review the diff and commit message first.${warningText}`,
    confirmLabel: 'Publish',
  }))) return
  state.busy = isPrMode.value ? 'Submitting for review…' : 'Publishing…'
  try {
    const result = await publishFlow('content: update portfolio content via dashboard')
    if (result.mode === 'pull-request' && result.pr) {
      toast('success', `Submitted for review — pull request #${result.pr.number} awaiting the owner's merge.`)
    } else {
      toast('success', 'Committed to GitHub. Pages redeploys automatically — if the live site does not update, check the repo Actions tab.')
    }
  } catch (err) { toast('error', err instanceof Error ? err.message : 'Publish failed.') }
  finally { state.busy = '' }
}
</script>
<template>
  <div class="ambient min-h-screen text-ink">
    <!-- Mobile sidebar backdrop -->
    <div v-if="state.sidebarOpen" aria-hidden="true" class="fixed inset-0 z-30 bg-black/45 lg:hidden" @click="closeSidebar" />

    <!-- Sidebar -->
    <aside id="dashboard-sidebar" ref="sidebarRef"
      class="glass fixed inset-y-0 left-0 z-40 flex w-64 flex-col transition-transform duration-300 lg:translate-x-0"
      :class="state.sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
      :inert="sidebarInert" :aria-hidden="sidebarInert || undefined"
      aria-label="Dashboard sections">
      <div class="flex items-center gap-3 border-b border-line px-4 py-4">
        <img :src="logoUrl" alt="" width="40" height="40" decoding="async" fetchpriority="high" class="h-10 w-10 rounded-[9px] bg-surface-2 object-cover ring-1 ring-line" />
        <div class="min-w-0">
          <p class="truncate text-[15px] font-semibold leading-tight tracking-[-0.01em]">{{ state.content.site.brandName }}-<span class="text-cyan-brand">{{ state.content.site.brandSuffix }}</span></p>
          <p class="text-xs text-muted">Content dashboard</p>
        </div>
        <button ref="closeButtonRef" type="button" class="icon-btn ml-auto lg:hidden" aria-label="Close menu" @click="closeSidebar"><AppIcon name="x" :size="17" /></button>
      </div>
      <nav class="flex-1 overflow-y-auto px-2.5 pb-4">
        <template v-for="s in visibleSections" :key="s.id">
          <p v-if="s.id === 'overview'" class="nav-label">Workspace</p>
          <p v-else-if="s.id === 'site'" class="nav-label">Content</p>
          <p v-else-if="s.id === 'publish'" class="nav-label">Operations</p>
          <button type="button"
            class="nav-item flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-sm font-medium transition-colors"
            :aria-current="state.section === s.id ? 'page' : undefined"
            @pointerenter="prefetchSection(s.id)" @focus="prefetchSection(s.id)"
            @click="goSection(s.id)">
            <AppIcon :name="s.icon" :size="18" class="shrink-0" />{{ s.label }}
            <span v-if="s.id === 'publish' && errors.length" class="ml-auto rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">{{ errors.length }}</span>
          </button>
        </template>
      </nav>
      <div class="border-t border-line px-4 py-3.5 text-xs text-muted">
        <p>{{ savedLabel }}</p>
        <p v-if="isDirty" class="mt-0.5 flex items-center gap-1.5 text-amber-600 dark:text-amber-400"><span class="inline-block h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />Unpublished changes</p>
        <button v-if="showLogout" type="button"
          class="btn-secondary mt-3 px-3 py-2 text-xs"
          @click="logout"><AppIcon name="log-out" :size="15" />Log out</button>
      </div>
    </aside>

    <!-- Main column -->
    <div class="lg:pl-64">
      <header class="glass sticky top-0 z-20 flex items-center gap-2 px-4 py-2.5 sm:px-6">
        <button ref="menuButtonRef" type="button" class="icon-btn lg:hidden"
          :aria-label="state.sidebarOpen ? 'Close menu' : 'Open menu'"
          :aria-expanded="state.sidebarOpen" aria-controls="dashboard-sidebar"
          @click="state.sidebarOpen = !state.sidebarOpen"><AppIcon name="menu" :size="18" /></button>
        <h1 class="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em] sm:text-base">
          {{ sectionLabel }}
          <span class="ml-2 hidden items-center gap-1.5 text-xs font-normal text-muted sm:inline-flex">
            <span class="inline-block h-2 w-2 rounded-full" :class="isDirty || !state.snapshot ? 'bg-amber-400' : 'bg-emerald-400'" />
            {{ isDirty ? 'Unpublished changes' : !state.snapshot ? 'Not loaded from GitHub yet' : state.snapshotKind === 'submitted' ? 'Submitted for review (not live yet)' : savedLabel }}
          </span>
        </h1>
        <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener"
          class="btn-secondary hidden px-3 py-2 md:inline-flex"><AppIcon name="eye" :size="16" />Preview site</a>
        <button type="button" class="icon-btn" :aria-label="dashTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="dashTheme === 'dark' ? 'Light theme' : 'Dark theme'" @click="toggleDashTheme"><AppIcon :name="dashTheme === 'dark' ? 'sun' : 'moon'" :size="18" /></button>
        <button type="button" class="btn-secondary min-w-11 px-3 py-2"
          aria-label="Load from GitHub"
          :disabled="!!state.busy" @click="quickLoad"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" /><span class="hidden sm:inline" aria-hidden="true">Load</span></span></button>
        <button type="button" class="btn-accent min-h-11 shrink-0 rounded-[9px] px-3 py-2 text-sm font-medium sm:px-4"
          :aria-label="isPrMode ? 'Submit for review' : 'Publish'"
          :disabled="!!state.busy" @click="quickPublish"><span class="inline-flex items-center gap-1.5"><AppIcon :name="isPrMode ? 'git-pull-request' : 'rocket'" :size="16" /><template v-if="isPrMode"><span class="sm:hidden" aria-hidden="true">Submit</span><span class="hidden sm:inline" aria-hidden="true">Submit for review</span></template><span v-else aria-hidden="true">Publish</span></span></button>
      </header>

      <main class="mx-auto w-full max-w-5xl p-4 sm:p-6 lg:p-8" :aria-busy="!!state.busy">
        <PwaBanner />
        <!-- Blocking fetch/publish: skeleton progress card above the
             (still mounted) section, so editor state/scroll survive a
             Load-from-GitHub round trip and failure. -->
        <div v-if="state.busy" class="glass mb-4 rounded-[14px] p-4" role="status" aria-busy="true">
          <p class="text-sm font-medium">{{ state.busy }}</p>
          <div aria-hidden="true" class="mt-3 space-y-2">
            <div class="skeleton h-3.5 w-3/4 rounded-md" />
            <div class="skeleton h-3.5 w-1/2 rounded-md" />
          </div>
        </div>
        <OverviewSection v-if="state.section === 'overview'" />
        <SiteSection v-else-if="state.section === 'site'" />
        <SeoSection v-else-if="state.section === 'seo'" />
        <ThemeSection v-else-if="state.section === 'theme'" />
        <ServicesSection v-else-if="state.section === 'services'" />
        <ProcessSection v-else-if="state.section === 'process'" />
        <TeamSection v-else-if="state.section === 'team'" />
        <ProjectsSection v-else-if="state.section === 'projects'" />
        <TestimonialsSection v-else-if="state.section === 'testimonials'" />
        <PublishSection v-else-if="state.section === 'publish'" />
        <LicensesSection v-else-if="state.section === 'licenses' && isOwner" />
        <section v-else-if="state.section === 'licenses'" class="glass rounded-[14px] p-6" aria-labelledby="licenses-restricted-title">
          <h2 id="licenses-restricted-title" class="flex items-center gap-2 text-lg font-semibold">
            <AppIcon name="key-round" :size="18" class="text-accent" />Licenses are owner-only
          </h2>
          <p v-if="!state.githubLogin" class="mt-2 text-sm leading-relaxed text-ink/80">
            Your identity has not resolved yet, so license management stays hidden.
            Add your GitHub token in Publish / GitHub — if you are the repository
            owner, this section will open for you.
          </p>
          <p v-else class="mt-2 text-sm leading-relaxed text-ink/80">
            You are signed in as @{{ state.githubLogin }}, a team member. Client
            licenses can only be issued, renewed or revoked by the repository owner.
          </p>
          <button v-if="!state.githubLogin" type="button"
            class="btn-accent mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-[9px] px-4 py-2 text-sm font-medium"
            @click="goSection('publish')">
            <AppIcon name="rocket" :size="16" />Add token in Publish / GitHub
          </button>
        </section>
        <HelpSection v-else-if="state.section === 'help'" />
        <footer class="mt-8 pb-4 text-center text-xs text-muted">
          KH-TECH dashboard · edits autosave locally · publishing uses {{ state.github.owner }}/{{ state.github.repo }}
        </footer>
      </main>
    </div>

    <!-- Toasts -->
    <div class="toast-stack pointer-events-none fixed z-50 flex w-[min(92vw,380px)] flex-col gap-2">
      <div v-for="t in toasts" :key="t.id" class="glass pointer-events-auto rounded-[12px] p-3.5 text-sm"
        :role="t.kind === 'error' ? 'alert' : 'status'"
        :class="t.kind === 'error' ? '!border-red-500/45' : t.kind === 'success' ? '!border-emerald-500/45' : ''">
        <span class="flex items-start gap-2">
          <AppIcon :name="t.kind === 'error' ? 'triangle-alert' : t.kind === 'success' ? 'check' : 'info'" :size="17" class="mt-0.5 shrink-0" :class="t.kind === 'error' ? 'text-red-500' : t.kind === 'success' ? 'text-emerald-500' : 'text-accent'" />
          <span class="min-w-0 flex-1 break-words">{{ t.text }}</span>
          <button type="button" class="icon-btn -my-1 shrink-0" aria-label="Dismiss notification" @click="dismissToast(t.id)"><AppIcon name="x" :size="15" /></button>
        </span>
      </div>
    </div>

    <ConfirmModal />
  </div>
</template>
