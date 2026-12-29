<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import {
  PROJECT_CATEGORIES,
  PROJECT_CATEGORY_DESCRIPTIONS,
  PROJECT_CATEGORY_LABELS,
  PROJECT_PLATFORMS,
  PROJECT_PLATFORM_DESCRIPTIONS,
  PROJECT_PLATFORM_LABELS,
  emptyProject,
  slugify,
  type GalleryImage,
  type Project,
} from '@kh-tech/shared'
import CollectionShell from '../components/CollectionShell.vue'
import ItemCard from '../components/ItemCard.vue'
import TextField from '../components/TextField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import SelectField from '../components/SelectField.vue'
import ToggleField from '../components/ToggleField.vue'
import ListEditor from '../components/ListEditor.vue'
import PairListEditor from '../components/PairListEditor.vue'
import ImageField from '../components/ImageField.vue'
import GalleryManager from '../components/GalleryManager.vue'
import LazyImage from '../components/LazyImage.vue'
import { useCollection } from '../composables/useCollection'
import { previewSrc } from '../lib/helpers'
import { issueFor, siteUrl, state, toast } from '../lib/store'

const categoryFilter = ref('all')
const featuredOnly = ref(false)

const c = useCollection(() => state.content.projects, {
  searchText: (p) => [
    p.title, p.client, p.slug, p.category, PROJECT_CATEGORY_LABELS[p.category],
    PROJECT_CATEGORY_DESCRIPTIONS[p.category], p.platform,
    PROJECT_PLATFORM_LABELS[p.platform], PROJECT_PLATFORM_DESCRIPTIONS[p.platform],
    ...p.tags, ...p.stack, ...p.services,
  ].join(' '),
  label: (p) => p.title,
  idPrefix: 'proj',
  create: (order) => emptyProject(order),
})

const visible = computed(() => c.filtered.value.filter(({ item }) =>
  (categoryFilter.value === 'all' || item.category === categoryFilter.value) &&
  (!featuredOnly.value || item.featured),
))

/*
 * Auto-slug ONLY for brand-new projects (empty slug). Existing projects
 * keep their slug when the title changes — the slug is the public URL
 * (/work/<slug>), and silently rewriting it would break shared links.
 * (The previous watcher rewrote every untouched slug on any title edit,
 * destroying custom slugs.)
 */
const slugTouched = ref<Record<string, boolean>>(
  Object.fromEntries(state.content.projects.filter((p) => p.slug).map((p) => [p.id, true])),
)
watch(
  () => state.content.projects.map((p) => p.title),
  () => {
    for (const p of state.content.projects) {
      if (!slugTouched.value[p.id]) p.slug = slugify(p.title)
    }
  },
)
function onSlugInput(p: Project, v: string) {
  slugTouched.value[p.id] = true
  // Keep what the user typed (lowercased, spaces to hyphens) so editing
  // a slug is not fought keystroke-by-keystroke; validation flags any
  // remaining invalid characters before publishing.
  p.slug = v.toLowerCase().replace(/\s+/g, '-')
}
function addProject() {
  // A new project must be visible: clear filters that would hide it.
  categoryFilter.value = 'all'
  featuredOnly.value = false
  c.add()
}
function slugHint(p: Project): string {
  const dup = state.content.projects.some((o) => o.id !== p.id && o.slug === p.slug && p.slug)
  if (dup) return 'This slug is already used by another project — slugs must be unique.'
  return `URL: /work/${p.slug || '…'} — lowercase letters, numbers and hyphens. Changing it changes the public URL.`
}
function duplicateProject(index: number) {
  c.duplicate(index)
  const copy = state.content.projects[index + 1]
  if (copy) {
    slugTouched.value[copy.id] = true
    copy.title = copy.title ? `${copy.title} (copy)` : copy.title
    const base = `${copy.slug || 'project'}-copy`
    let candidate = base
    let n = 2
    while (state.content.projects.some((o) => o.id !== copy.id && o.slug === candidate)) {
      candidate = `${base}-${n++}`
    }
    copy.slug = candidate
    copy.gallery = copy.gallery.map((g) => ({ ...g, id: `${g.id}_copy_${Math.random().toString(36).slice(2, 6)}` }))
  }
}
function taxonomyWarning(p: Project): string {
  const designOnly = p.category === 'uiux'
  const mobile = p.category === 'mobile-app' || p.category === 'uiux-mobile'
  const web = p.category === 'web-frontend' || p.category === 'uiux-web'
  if (designOnly && p.platform !== 'figma' && p.platform !== 'other') {
    return 'Check this combination: design-only work is usually Figma / UI design — a build platform suggests KH-TECH also built it.'
  }
  if (!designOnly && p.platform === 'figma') {
    return 'Check this combination: Figma / UI design means no production build, but the project type says KH-TECH built it.'
  }
  if (mobile && (p.platform === 'vue' || p.platform === 'react')) {
    return 'Check this combination: Vue/React are web platforms, but the project type is a mobile app (React Native / Flutter).'
  }
  if (web && (p.platform === 'react-native' || p.platform === 'flutter')) {
    return 'Check this combination: React Native/Flutter are mobile platforms, but the project type is web front-end.'
  }
  return ''
}
function setCover(p: Project, img: GalleryImage) {
  p.cover = img.src
  if (img.alt) p.coverAlt = img.alt
  toast('success', 'Cover updated from gallery image.')
}
</script>
<template>
  <CollectionShell title="Projects" subtitle="Case studies with galleries. For each project, choose the project type (what KH-TECH did) and the platform / technology used. Order here is the work-grid order."
    v-model:search="c.search.value" add-label="Add project" empty-text="No projects match these filters."
    :count="state.content.projects.length" :filtered-count="visible.length" @add="addProject">
    <template #filters>
      <select v-model="categoryFilter" class="field max-w-56" aria-label="Filter by project type">
        <option value="all">All project types</option>
        <option v-for="option in PROJECT_CATEGORIES" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
      <label class="flex min-h-11 cursor-pointer items-center gap-2 rounded-[9px] border border-line bg-surface px-3 py-2 text-sm transition-colors hover:bg-surface-2">
        <input v-model="featuredOnly" type="checkbox" class="h-4 w-4" /> Featured only
      </label>
    </template>

    <ItemCard v-for="({ item: p, index: i }, pos) in visible" :key="p.id"
      :title="p.title" :subtitle="`${p.client || 'No client'} · ${p.year} · ${PROJECT_PLATFORM_LABELS[p.platform]} · ${p.gallery.length} gallery image(s)`"
      :badge="p.featured ? 'Featured' : PROJECT_CATEGORY_LABELS[p.category]" :badge-icon="p.featured ? 'star' : undefined"
      :open="c.openId.value === p.id" :is-first="pos === 0" :is-last="pos === visible.length - 1"
      @toggle="c.toggle(p.id)" @up="c.move(i, -1)" @down="c.move(i, 1)" @duplicate="duplicateProject(i)" @remove="c.remove(i)">
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="glass-soft aspect-[16/6] max-h-44 overflow-hidden rounded-[10px] sm:col-span-2">
          <LazyImage :src="previewSrc(p.cover, siteUrl)" :alt="p.coverAlt || p.title">
            <template #fallback>
              <span class="flex flex-col items-center gap-1.5 text-sm text-muted"><AppIcon name="image" :size="26" />{{ p.cover ? 'Cover preview unavailable — image may not be published yet' : 'No cover image yet' }}</span>
            </template>
          </LazyImage>
        </div>

        <TextField v-model="p.title" label="Title" :error="issueFor(`projects[${i}].title`)" />
        <TextField :model-value="p.slug" label="Slug" :hint="slugHint(p)" :error="issueFor(`projects[${i}].slug`)"
          @update:model-value="onSlugInput(p, $event)" />
        <TextField v-model="p.client" label="Client" />
        <TextField v-model="p.year" label="Year" placeholder="2026" />
        <SelectField v-model="p.category" label="Project type — what we did" :options="[...PROJECT_CATEGORIES]"
          :hint="PROJECT_CATEGORY_DESCRIPTIONS[p.category]" :error="issueFor(`projects[${i}].category`)" />
        <SelectField v-model="p.platform" label="Platform / technology" :options="[...PROJECT_PLATFORMS]"
          :hint="PROJECT_PLATFORM_DESCRIPTIONS[p.platform]" :error="issueFor(`projects[${i}].platform`)" />
        <p v-if="taxonomyWarning(p)" class="rounded-[9px] border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400 sm:col-span-2" role="status">
          {{ taxonomyWarning(p) }}
        </p>
        <TextAreaField v-model="p.summary" label="Summary (card one-liner)" :rows="2" class="sm:col-span-2" :error="issueFor(`projects[${i}].summary`)" />
        <ToggleField v-model="p.featured" label="Featured" hint="Shown in the home-page highlights. If none are featured, the first projects are shown instead." />
        <div />
        <ImageField v-model="p.cover" label="Cover image" subdir="projects" class="sm:col-span-2" :error="issueFor(`projects[${i}].cover`)" />
        <TextField v-model="p.coverAlt" label="Cover alt text" class="sm:col-span-2" :error="issueFor(`projects[${i}].coverAlt`)" />
        <TextField :model-value="p.liveUrl ?? ''" label="Live URL" placeholder="https://…" :error="issueFor(`projects[${i}].liveUrl`)" @update:model-value="p.liveUrl = $event" />
        <TextField :model-value="p.repoUrl ?? ''" label="Repo URL" placeholder="https://github.com/…" :error="issueFor(`projects[${i}].repoUrl`)" @update:model-value="p.repoUrl = $event" />

        <GalleryManager v-model="p.gallery" subdir="projects" class="sm:col-span-2" @set-cover="setCover(p, $event)" />

        <ListEditor v-model="p.tags" label="Tags" placeholder="Add a tag…" />
        <ListEditor v-model="p.services" label="Services" placeholder="e.g. UI/UX Design" />
        <ListEditor v-model="p.stack" label="Tech stack" placeholder="e.g. Vue 3" />
        <ListEditor v-model="p.deliverables" label="Deliverables" placeholder="e.g. Design system" />

        <TextAreaField v-model="p.challenge" label="Challenge" :rows="3" class="sm:col-span-2" />
        <TextAreaField v-model="p.approach" label="Approach" :rows="3" class="sm:col-span-2" />
        <TextAreaField v-model="p.outcome" label="Outcome" :rows="3" class="sm:col-span-2" />
        <PairListEditor v-model="p.metrics" label="Metrics" value-label="e.g. 3×" item-label="e.g. Faster checkout" class="sm:col-span-2" />
      </div>
    </ItemCard>
  </CollectionShell>
</template>
