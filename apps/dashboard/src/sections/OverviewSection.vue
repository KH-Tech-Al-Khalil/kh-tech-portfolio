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
        <div class="flex items-center gap-5">
          <div class="relative h-24 w-24 flex-none">
            <svg viewBox="0 0 84 84" class="h-24 w-24 -rotate-90">
              <circle cx="42" cy="42" r="34" fill="none" stroke-width="9" class="stroke-slate-400/25" />
              <circle cx="42" cy="42" r="34" fill="none" stroke-width="9" stroke-linecap="round"
                :stroke="health.score >= 80 ? '#22c55e' : health.score >= 50 ? '#f59e0b' : '#ef4444'"
                :stroke-dasharray="ring.c" :stroke-dashoffset="ring.offset" />
            </svg>
            <div class="absolute inset-0 flex items-center justify-center text-2xl font-bold">{{ health.score }}</div>
          </div>
          <div class="text-sm">
            <p><span class="font-semibold text-red-500">{{ errors.length }} error{{ errors.length === 1 ? '' : 's' }}</span> — block publishing</p>
            <p class="mt-1"><span class="font-semibold text-amber-500">{{ warnings.length }} warning{{ warnings.length === 1 ? '' : 's' }}</span> — worth fixing</p>
            <p class="mt-2 opacity-60">{{ isDirty ? 'You have unpublished changes vs the loaded version.' : state.snapshot ? 'Editor matches the loaded/published version.' : 'Not loaded from GitHub yet — showing draft/seed.' }}</p>
          </div>
        </div>
        <div class="mt-4 h-2 overflow-hidden rounded-full bg-slate-400/20" role="progressbar" :aria-valuenow="health.score" aria-valuemin="0" aria-valuemax="100" aria-label="Content health score">
          <div class="h-full rounded-full transition-all" :style="{ width: `${health.score}%`, background: 'linear-gradient(90deg, hsl(var(--accent-hue) 85% 56%), hsl(calc(var(--accent-hue) + 60) 85% 52%))' }" />
        </div>
      </SectionCard>

      <SectionCard title="At a glance" class="lg:col-span-2">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <button v-for="c in counts" :key="c.label" type="button" class="glass-soft rounded-2xl p-4 text-left transition hover:scale-[1.02]" @click="goSection(c.section)">
            <span class="block text-3xl font-bold">{{ c.value }}</span>
            <span class="block text-sm opacity-70">{{ c.label }}</span>
            <span v-if="c.extra" class="block text-xs opacity-50">{{ c.extra }}</span>
          </button>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button type="button" class="btn-accent rounded-xl px-4 py-2 text-sm font-medium" @click="goSection('publish')"><span class="inline-flex items-center gap-1.5"><AppIcon name="rocket" :size="16" />Publish to GitHub</span></button>
          <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20"><AppIcon name="eye" :size="16" />View live site</a>
          <button v-else type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="goSection('publish')"><span class="inline-flex items-center gap-1.5">Set up your GitHub repo<AppIcon name="arrow-right" :size="16" /></span></button>
          <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="exportJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Export content.json</span></button>
          <label class="cursor-pointer rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20">
<span class="inline-flex items-center gap-1.5"><AppIcon name="upload" :size="16" />Import JSON…</span>
            <input type="file" accept="application/json,.json" class="sr-only" @change="onImport" />
          </label>
          <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="copyJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="copy" :size="15" />Copy JSON</span></button>
        </div>
      </SectionCard>
    </div>

    <SectionCard v-if="errors.length || warnings.length" title="Issues to fix" subtitle="Click an issue to jump to its section. Errors must be fixed before publishing.">
      <ul class="space-y-2">
        <li v-for="issue in [...errors, ...warnings]" :key="issue.path + issue.message">
          <button type="button" class="glass-soft flex w-full items-start gap-3 rounded-2xl p-3 text-left text-sm hover:bg-white/25" @click="goSection(sectionForPath(issue.path))">
            <span class="mt-0.5 flex-none rounded-full px-2 py-0.5 text-[11px] font-bold uppercase"
              :class="issue.severity === 'error' ? 'bg-red-500/20 text-red-500' : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'">{{ issue.severity }}</span>
            <span><span class="block">{{ issue.message }}</span><span class="block font-mono text-xs opacity-50">{{ issue.path }}</span></span>
          </button>
        </li>
      </ul>
    </SectionCard>
    <SectionCard v-else title="All clear" icon="check" subtitle="No validation issues. Your content is ready to publish." />

    <SectionCard title="Draft management" subtitle="Edits autosave on this device. Nothing goes live until you publish.">
      <p class="text-sm opacity-70">
        {{ state.draftSavedAt ? `Draft last saved ${new Date(state.draftSavedAt).toLocaleString()}.` : 'No draft saved yet — start editing and it will autosave.' }}
        {{ state.draftRestored ? 'A previous draft was restored on load.' : '' }}
      </p>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="resetToSeed">Reset to seed</button>
        <button type="button" class="rounded-xl border border-red-400/50 px-4 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10" @click="discardDraft"><span class="inline-flex items-center gap-1.5"><AppIcon name="trash-2" :size="15" />Discard draft</span></button>
      </div>
    </SectionCard>
  </div>
</template>
