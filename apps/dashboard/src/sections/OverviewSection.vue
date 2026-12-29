<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import SectionCard from '../components/SectionCard.vue'
import { sectionForPath, type SectionId } from '../lib/helpers'
import { copyJson, discardDraft, errors, exportJson, goSection, health, importJsonFile, isDirty, resetToSeed, siteUrl, state, warnings } from '../lib/store'

const counts = computed(() => [
  { label: 'Projects', value: state.content.projects.length, section: 'projects' as SectionId, extra: `${state.content.projects.filter((p) => p.featured).length} featured` },
  { label: 'Team', value: state.content.team.length, section: 'team' as SectionId, extra: '' },
  { label: 'Services', value: state.content.services.length, section: 'services' as SectionId, extra: '' },
  { label: 'Process steps', value: state.content.process.length, section: 'process' as SectionId, extra: '' },
  { label: 'Testimonials', value: state.content.testimonials.length, section: 'testimonials' as SectionId, extra: '' },
  { label: 'Gallery images', value: state.content.projects.reduce((n, p) => n + p.gallery.length, 0), section: 'projects' as SectionId, extra: '' },
])
const ring = computed(() => {
  const r = 34
  const c = 2 * Math.PI * r
  return { c, offset: c * (1 - health.value.score / 100) }
})
function onImport(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void importJsonFile(file)
}
</script>
<template>
  <div class="space-y-4">
    <div class="grid gap-4 lg:grid-cols-3">
      <SectionCard title="Content health" subtitle="Live validation of everything in the editor.">
        <div class="flex items-center gap-4">
          <div class="relative h-[88px] w-[88px] flex-none">
            <svg viewBox="0 0 84 84" class="h-[88px] w-[88px] -rotate-90">
              <circle cx="42" cy="42" r="34" fill="none" stroke-width="9" class="stroke-line-strong" />
              <circle cx="42" cy="42" r="34" fill="none" stroke-width="9" stroke-linecap="round"
                :stroke="health.score >= 80 ? '#16a34a' : health.score >= 50 ? '#d97706' : '#dc2626'"
                :stroke-dasharray="ring.c" :stroke-dashoffset="ring.offset" />
            </svg>
            <div class="absolute inset-0 flex items-center justify-center text-2xl font-semibold tabular-nums tracking-[-0.01em]">{{ health.score }}</div>
          </div>
          <div class="min-w-0 text-sm">
            <p><span class="font-semibold text-red-500">{{ errors.length }} error{{ errors.length === 1 ? '' : 's' }}</span> — block publishing</p>
            <p class="mt-1"><span class="font-semibold text-amber-500">{{ warnings.length }} warning{{ warnings.length === 1 ? '' : 's' }}</span> — worth fixing</p>
            <p class="mt-2 text-muted">{{ isDirty ? 'You have unpublished changes vs the loaded version.' : state.snapshotKind === 'submitted' ? 'Submitted for review — not live until the owner merges the pull request.' : state.snapshot ? 'Editor matches the loaded/published version.' : 'Not loaded from GitHub yet — showing draft/seed, which may differ from the live site.' }}</p>
          </div>
        </div>
        <div class="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" :aria-valuenow="health.score" aria-valuemin="0" aria-valuemax="100" aria-label="Content health score">
          <div class="h-full rounded-full bg-accent transition-all" :style="{ width: `${health.score}%` }" />
        </div>
      </SectionCard>

      <SectionCard title="At a glance" class="lg:col-span-2">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <button v-for="c in counts" :key="c.label" type="button" class="glass-soft rounded-[10px] p-4 text-left transition-colors hover:border-line-strong hover:bg-surface" @click="goSection(c.section)">
            <span class="block text-[28px] font-semibold leading-tight tabular-nums tracking-[-0.01em]">{{ c.value }}</span>
            <span class="block text-sm text-muted">{{ c.label }}</span>
            <span v-if="c.extra" class="block text-xs text-muted">{{ c.extra }}</span>
          </button>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button type="button" class="btn-accent min-h-11 rounded-[9px] px-4 py-2 text-sm font-medium" @click="goSection('publish')"><span class="inline-flex items-center gap-1.5"><AppIcon name="rocket" :size="16" />Publish to GitHub</span></button>
          <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 btn-secondary px-4 py-2"><AppIcon name="eye" :size="16" />View live site</a>
          <button v-else type="button" class="btn-secondary px-4 py-2" @click="goSection('publish')"><span class="inline-flex items-center gap-1.5">Set up your GitHub repo<AppIcon name="arrow-right" :size="16" /></span></button>
          <button type="button" class="btn-secondary px-4 py-2" @click="exportJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Export content.json</span></button>
          <label class="cursor-pointer btn-secondary px-4 py-2">
<span class="inline-flex items-center gap-1.5"><AppIcon name="upload" :size="16" />Import JSON…</span>
            <input type="file" accept="application/json,.json" class="sr-only" @change="onImport" />
          </label>
          <button type="button" class="btn-secondary px-4 py-2" @click="copyJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="copy" :size="15" />Copy JSON</span></button>
        </div>
      </SectionCard>
    </div>

    <SectionCard v-if="errors.length || warnings.length" title="Issues to fix" subtitle="Click an issue to jump to its section. Errors must be fixed before publishing.">
      <ul class="divide-y divide-line">
        <li v-for="issue in [...errors, ...warnings]" :key="issue.path + issue.message">
          <button type="button" class="flex w-full items-start gap-3 rounded-[9px] px-3 py-2.5 text-left text-sm transition-colors hover:bg-surface-2" @click="goSection(sectionForPath(issue.path))">
            <span class="mt-0.5 flex-none rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
              :class="issue.severity === 'error' ? 'bg-red-500/12 text-red-600 dark:text-red-400' : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'">{{ issue.severity }}</span>
            <span><span class="block">{{ issue.message }}</span><span class="block font-mono text-xs text-muted">{{ issue.path }}</span></span>
          </button>
        </li>
      </ul>
    </SectionCard>
    <SectionCard v-else title="All clear" icon="check" :subtitle="state.snapshot ? 'No validation issues in the editor content.' : 'No validation issues — but load from GitHub first so you are editing the live content, not draft/seed.'" />

    <SectionCard title="Draft management" subtitle="Edits autosave on this device. Nothing goes live until you publish.">
      <p class="text-sm text-muted">
        {{ state.draftSaveFailed ? 'Draft autosave FAILED on this device (storage full or blocked) — export content.json as a backup.' : state.draftSavedAt ? `Draft last saved ${new Date(state.draftSavedAt).toLocaleString()}.` : 'No draft saved yet — start editing and it will autosave.' }}
        {{ state.draftRestored ? 'A previous draft was restored on load.' : '' }}
      </p>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="btn-secondary px-4 py-2" @click="resetToSeed">Reset to seed</button>
        <button type="button" class="rounded-[9px] border border-red-400/50 px-4 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10" @click="discardDraft"><span class="inline-flex items-center gap-1.5"><AppIcon name="trash-2" :size="15" />Discard draft</span></button>
      </div>
    </SectionCard>
  </div>
</template>
