<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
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
  askConfirm, dashTheme, errors, githubConfigured, goSection, isDirty, isOwner, publishFlow,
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
    <div v-if="state.sidebarOpen" class="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm lg:hidden" @click="state.sidebarOpen = false" />

    <!-- Sidebar -->
    <aside class="glass fixed inset-y-0 left-0 z-40 flex w-64 flex-col transition-transform duration-300 lg:translate-x-0"
      :class="state.sidebarOpen ? 'translate-x-0' : '-translate-x-full'" aria-label="Dashboard sections">
      <div class="flex items-center gap-3 p-5">
        <img :src="logoUrl" alt="" width="44" height="44" class="h-11 w-11 rounded-2xl object-cover shadow-lg ring-1 ring-black/10 dark:ring-white/15" />
        <div>
          <p class="font-bold leading-tight">{{ state.content.site.brandName }}-<span class="gradient-text">{{ state.content.site.brandSuffix }}</span></p>
          <p class="text-xs opacity-60">Content dashboard</p>
        </div>
        <button type="button" class="icon-btn ml-auto lg:hidden" aria-label="Close menu" @click="state.sidebarOpen = false"><AppIcon name="x" :size="17" /></button>
      </div>
      <nav class="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        <button v-for="s in visibleSections" :key="s.id" type="button"
          class="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium transition"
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
          class="mt-3 flex items-center gap-2 rounded-xl border border-current/20 px-3 py-2 text-xs font-medium opacity-100 transition hover:bg-white/20 dark:hover:bg-white/10"
          @click="logout"><AppIcon name="log-out" :size="15" />Log out</button>
      </div>
    </aside>

    <!-- Main column -->
    <div class="lg:pl-64">
      <header class="glass sticky top-0 z-20 flex items-center gap-2 px-4 py-3 sm:px-6">
        <button type="button" class="icon-btn lg:hidden" aria-label="Open menu" @click="state.sidebarOpen = true"><AppIcon name="menu" :size="18" /></button>
        <h1 class="min-w-0 flex-1 truncate text-base font-semibold sm:text-lg">
          {{ sectionLabel }}
          <span class="ml-2 hidden items-center gap-1.5 text-xs font-normal opacity-60 sm:inline-flex">
            <span class="inline-block h-2 w-2 rounded-full" :class="isDirty ? 'bg-amber-400' : 'bg-emerald-400'" />
            {{ isDirty ? 'Unsaved vs published' : savedLabel }}
          </span>
        </h1>
        <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener"
          class="hidden items-center gap-1.5 rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20 md:inline-flex"><AppIcon name="eye" :size="16" />Preview site</a>
        <button type="button" class="icon-btn !h-10 !w-10" :aria-label="dashTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="dashTheme === 'dark' ? 'Light theme' : 'Dark theme'" @click="toggleDashTheme"><AppIcon :name="dashTheme === 'dark' ? 'sun' : 'moon'" :size="18" /></button>
        <button type="button" class="rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20"
          :disabled="!!state.busy" @click="quickLoad"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" /><span class="hidden sm:inline">Load</span></span></button>
        <button type="button" class="btn-accent rounded-xl px-4 py-2 text-sm font-medium"
          :disabled="!!state.busy" @click="quickPublish"><span class="inline-flex items-center gap-1.5"><AppIcon :name="isPrMode ? 'git-pull-request' : 'rocket'" :size="16" />{{ isPrMode ? 'Submit for review' : 'Publish' }}</span></button>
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
        <HelpSection v-else-if="state.section === 'help'" />
        <footer class="mt-8 pb-4 text-center text-xs opacity-45">
          KH-TECH dashboard · edits autosave locally · publish commits to {{ state.github.owner }}/{{ state.github.repo }}
        </footer>
      </main>
    </div>

    <!-- Toasts -->
    <div class="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
      <div v-for="t in toasts" :key="t.id" class="glass pointer-events-auto rounded-2xl p-3.5 text-sm shadow-lg"
        :class="t.kind === 'error' ? 'border !border-red-400/60' : t.kind === 'success' ? 'border !border-emerald-400/60' : ''">
        <span class="flex items-start gap-2"><AppIcon :name="t.kind === 'error' ? 'triangle-alert' : t.kind === 'success' ? 'check' : 'info'" :size="17" class="mt-0.5" :class="t.kind === 'error' ? 'text-red-500' : t.kind === 'success' ? 'text-emerald-500' : 'opacity-60'" /><span>{{ t.text }}</span></span>
      </div>
    </div>

    <ConfirmModal />
  </div>
</template>
