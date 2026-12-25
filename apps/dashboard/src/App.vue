<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './components/AppIcon.vue'
import logoUrl from './assets/logo.png'
import ConfirmModal from './components/ConfirmModal.vue'
import PwaBanner from './components/PwaBanner.vue'
import OverviewSection from './sections/OverviewSection.vue'
import SiteSection from './sections/SiteSection.vue'
import SeoSection from './sections/SeoSection.vue'
import ThemeSection from './sections/ThemeSection.vue'
import ServicesSection from './sections/ServicesSection.vue'
import ProcessSection from './sections/ProcessSection.vue'
import TeamSection from './sections/TeamSection.vue'
import ProjectsSection from './sections/ProjectsSection.vue'
import TestimonialsSection from './sections/TestimonialsSection.vue'
import PublishSection from './sections/PublishSection.vue'
import LicensesSection from './sections/LicensesSection.vue'
import HelpSection from './sections/HelpSection.vue'
import { loadContent } from './lib/github'
import { SECTIONS } from './lib/helpers'
import {
  askConfirm, confirmState, dashTheme, errors, githubConfigured, goSection, isDirty, isOwner, publishFlow,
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
  if (isDirty.value && !(await askConfirm({
    title: 'Replace editor with GitHub version?',
    message: 'You have unpublished changes. Loading will replace the editor content.',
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
  try {
    await fetch('/auth/logout', { method: 'POST', headers: { Accept: 'application/json' } })
  } catch { /* cookie may already be gone; go to login either way */ }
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
  window.location.href = '/login'
}

async function quickPublish() {
  if (!githubConfigured.value || errors.value.length) { goSection('publish'); return }
  if (!(await askConfirm(isPrMode.value ? {
    title: 'Submit for review?',
    message: `Commits your changes to your branch and opens a pull request into ${state.github.branch} for the owner to review and merge. The live site updates only after the merge.`,
    confirmLabel: 'Submit for review',
  } : {
    title: 'Publish to GitHub?',
    message: `Commits content.json to ${state.github.owner}/${state.github.repo} (${state.github.branch}) and triggers the Pages redeploy. Use Publish / GitHub to review the diff and commit message first.`,
    confirmLabel: 'Publish',
  }))) return
  state.busy = isPrMode.value ? 'Submitting for review…' : 'Publishing…'
  try {
    const result = await publishFlow('content: update portfolio content via dashboard')
    if (result.mode === 'pull-request' && result.pr) {
      toast('success', `Submitted for review — pull request #${result.pr.number} awaiting the owner's merge.`)
    } else {
      toast('success', 'Published! GitHub Pages is redeploying.')
    }
  } catch (err) { toast('error', err instanceof Error ? err.message : 'Publish failed.') }
  finally { state.busy = '' }
}
</script>
<template>
  <div class="ambient min-h-screen text-slate-900 dark:text-slate-100">
    <!-- Mobile sidebar backdrop -->
    <div v-if="state.sidebarOpen" aria-hidden="true" class="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm lg:hidden" @click="closeSidebar" />

    <!-- Sidebar -->
    <aside id="dashboard-sidebar" ref="sidebarRef"
      class="glass fixed inset-y-0 left-0 z-40 flex w-64 flex-col transition-transform duration-300 lg:translate-x-0"
      :class="state.sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
      :inert="sidebarInert" :aria-hidden="sidebarInert || undefined"
      aria-label="Dashboard sections">
      <div class="flex items-center gap-3 p-5">
        <img :src="logoUrl" alt="" width="44" height="44" class="h-11 w-11 rounded-2xl object-cover shadow-lg ring-1 ring-black/10 dark:ring-white/15" />
        <div>
          <p class="font-bold leading-tight">{{ state.content.site.brandName }}-<span class="gradient-text">{{ state.content.site.brandSuffix }}</span></p>
          <p class="text-xs opacity-60">Content dashboard</p>
        </div>
        <button ref="closeButtonRef" type="button" class="icon-btn ml-auto lg:hidden" aria-label="Close menu" @click="closeSidebar"><AppIcon name="x" :size="17" /></button>
      </div>
      <nav class="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        <button v-for="s in visibleSections" :key="s.id" type="button"
          class="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium transition"
          :class="state.section === s.id ? 'btn-accent' : 'hover:bg-white/30 dark:hover:bg-white/10'"
          :aria-current="state.section === s.id ? 'page' : undefined"
          @click="goSection(s.id)">
          <AppIcon :name="s.icon" :size="18" />{{ s.label }}
          <span v-if="s.id === 'publish' && errors.length" class="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{{ errors.length }}</span>
        </button>
      </nav>
      <div class="p-4 text-xs opacity-60">
        <p>{{ savedLabel }}</p>
        <p v-if="isDirty" class="mt-0.5 flex items-center gap-1.5 text-amber-600 dark:text-amber-400"><span class="inline-block h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />Unpublished changes</p>
        <button v-if="showLogout" type="button"
          class="mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-current/20 px-3 py-2 text-xs font-medium opacity-100 transition hover:bg-white/20 dark:hover:bg-white/10"
          @click="logout"><AppIcon name="log-out" :size="15" />Log out</button>
      </div>
    </aside>

    <!-- Main column -->
    <div class="lg:pl-64">
      <header class="glass sticky top-0 z-20 flex items-center gap-2 px-4 py-3 sm:px-6">
        <button ref="menuButtonRef" type="button" class="icon-btn lg:hidden"
          :aria-label="state.sidebarOpen ? 'Close menu' : 'Open menu'"
          :aria-expanded="state.sidebarOpen" aria-controls="dashboard-sidebar"
          @click="state.sidebarOpen = !state.sidebarOpen"><AppIcon name="menu" :size="18" /></button>
        <h1 class="min-w-0 flex-1 truncate text-base font-semibold sm:text-lg">
          {{ sectionLabel }}
          <span class="ml-2 hidden items-center gap-1.5 text-xs font-normal opacity-60 sm:inline-flex">
            <span class="inline-block h-2 w-2 rounded-full" :class="isDirty ? 'bg-amber-400' : 'bg-emerald-400'" />
            {{ isDirty ? 'Unsaved vs published' : savedLabel }}
          </span>
        </h1>
        <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener"
          class="hidden min-h-11 items-center gap-1.5 rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20 md:inline-flex"><AppIcon name="eye" :size="16" />Preview site</a>
        <button type="button" class="icon-btn" :aria-label="dashTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="dashTheme === 'dark' ? 'Light theme' : 'Dark theme'" @click="toggleDashTheme"><AppIcon :name="dashTheme === 'dark' ? 'sun' : 'moon'" :size="18" /></button>
        <button type="button" class="min-h-11 min-w-11 rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20"
          aria-label="Load from GitHub"
          :disabled="!!state.busy" @click="quickLoad"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" /><span class="hidden sm:inline" aria-hidden="true">Load</span></span></button>
        <button type="button" class="btn-accent min-h-11 shrink-0 rounded-xl px-3 py-2 text-sm font-medium sm:px-4"
          :aria-label="isPrMode ? 'Submit for review' : 'Publish'"
          :disabled="!!state.busy" @click="quickPublish"><span class="inline-flex items-center gap-1.5"><AppIcon :name="isPrMode ? 'git-pull-request' : 'rocket'" :size="16" /><template v-if="isPrMode"><span class="sm:hidden" aria-hidden="true">Submit</span><span class="hidden sm:inline" aria-hidden="true">Submit for review</span></template><span v-else aria-hidden="true">Publish</span></span></button>
      </header>

      <main class="mx-auto w-full max-w-5xl p-4 sm:p-6">
        <PwaBanner />
        <p v-if="state.busy" class="mb-4 text-sm opacity-70" role="status">{{ state.busy }}</p>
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
        <section v-else-if="state.section === 'licenses'" class="glass rounded-3xl p-6" aria-labelledby="licenses-restricted-title">
          <h2 id="licenses-restricted-title" class="flex items-center gap-2 text-lg font-semibold">
            <AppIcon name="key-round" :size="20" />Licenses are owner-only
          </h2>
          <p v-if="!state.githubLogin" class="mt-2 text-sm leading-relaxed opacity-80">
            Your identity has not resolved yet, so license management stays hidden.
            Add your GitHub token in Publish / GitHub — if you are the repository
            owner, this section will open for you.
          </p>
          <p v-else class="mt-2 text-sm leading-relaxed opacity-80">
            You are signed in as @{{ state.githubLogin }}, a team member. Client
            licenses can only be issued, renewed or revoked by the repository owner.
          </p>
          <button v-if="!state.githubLogin" type="button"
            class="btn-accent mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium"
            @click="goSection('publish')">
            <AppIcon name="rocket" :size="16" />Add token in Publish / GitHub
          </button>
        </section>
        <HelpSection v-else-if="state.section === 'help'" />
        <footer class="mt-8 pb-4 text-center text-xs opacity-70">
          KH-TECH dashboard · edits autosave locally · publish commits to {{ state.github.owner }}/{{ state.github.repo }}
        </footer>
      </main>
    </div>

    <!-- Toasts -->
    <div class="toast-stack pointer-events-none fixed z-50 flex w-[min(92vw,380px)] flex-col gap-2">
      <div v-for="t in toasts" :key="t.id" class="glass pointer-events-auto rounded-2xl p-3.5 text-sm shadow-lg"
        :role="t.kind === 'error' ? 'alert' : 'status'"
        :class="t.kind === 'error' ? 'border !border-red-400/60' : t.kind === 'success' ? 'border !border-emerald-400/60' : ''">
        <span class="flex items-start gap-2">
          <AppIcon :name="t.kind === 'error' ? 'triangle-alert' : t.kind === 'success' ? 'check' : 'info'" :size="17" class="mt-0.5 shrink-0" :class="t.kind === 'error' ? 'text-red-500' : t.kind === 'success' ? 'text-emerald-500' : 'opacity-60'" />
          <span class="min-w-0 flex-1 break-words">{{ t.text }}</span>
          <button type="button" class="icon-btn -my-1 shrink-0" aria-label="Dismiss notification" @click="dismissToast(t.id)"><AppIcon name="x" :size="15" /></button>
        </span>
      </div>
    </div>

    <ConfirmModal />
  </div>
</template>
