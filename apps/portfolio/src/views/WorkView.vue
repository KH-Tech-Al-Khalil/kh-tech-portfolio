<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { byOrder } from '@kh-tech/shared'
import { content, platformLabel } from '../lib/content'
import ProjectCard from '../components/ProjectCard.vue'
import SectionHeading from '../components/SectionHeading.vue'

const query = ref('')
const category = ref('all')
const platform = ref('all')
const categories = [
  { value: 'all', label: 'All' }, { value: 'uiux', label: 'UI/UX' },
  { value: 'frontend', label: 'Front-End' }, { value: 'product', label: 'Product' },
]
const platforms = computed(() => ['all', ...new Set(byOrder(content.projects).map((p) => p.platform))])
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return byOrder(content.projects).filter((p) => {
    if (category.value !== 'all' && p.category !== category.value) return false
    if (platform.value !== 'all' && p.platform !== platform.value) return false
    if (!q) return true
    return [p.title, p.client, p.summary, ...p.tags, ...p.stack, ...p.services]
      .join(' ').toLowerCase().includes(q)
  })
})
function reset() { query.value = ''; category.value = 'all'; platform.value = 'all' }
</script>
<template>
  <div class="mx-auto max-w-6xl px-5 pt-14">
    <SectionHeading eyebrow="Portfolio" title="Our work" lead="Search and filter case studies across UI/UX, front-end and full product builds." />
    <template v-if="content.projects.length">
    <div class="glass-card p-5">
      <label class="block">
        <span class="mb-2 block text-sm font-bold">Search projects</span>
        <input v-model="query" type="search" class="input" placeholder="Search title, client, tags or stack…" aria-label="Search projects" />
      </label>
      <div class="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
        <button v-for="c in categories" :key="c.value" type="button" class="chip chip-btn !px-4 !py-2"
          :aria-pressed="category === c.value" @click="category = c.value">{{ c.label }}</button>
      </div>
      <div class="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by platform">
        <span class="muted text-sm font-bold">Platform:</span>
        <button v-for="p in platforms" :key="p" type="button" class="chip chip-btn !px-4 !py-2"
          :aria-pressed="platform === p" @click="platform = p">{{ p === 'all' ? 'All' : platformLabel[p] ?? p }}</button>
      </div>
    </div>
    <p class="muted mt-6 text-sm font-semibold" aria-live="polite">
      Showing {{ filtered.length }} of {{ content.projects.length }} projects
    </p>
    <div v-if="filtered.length" class="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      <ProjectCard v-for="project in filtered" :key="project.id" :project="project" />
    </div>
    <div v-else class="glass-card mt-4 p-12 text-center">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl" style="background: var(--glass); color: hsl(var(--accent-hue) 90% 72%)"><AppIcon name="search" :size="30" :stroke-width="1.8" /></div>
      <h2 class="mt-4 text-2xl font-extrabold">No projects match</h2>
      <p class="muted mx-auto mt-2 max-w-md">Try a different search term, or clear the filters to see everything.</p>
      <button type="button" class="btn-primary mt-6" @click="reset">Clear search &amp; filters</button>
    </div>
    </template>
    <div v-else class="glass-card p-12 text-center">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl" style="background: var(--glass); color: hsl(var(--accent-hue) 90% 72%)"><AppIcon name="layout-grid" :size="30" :stroke-width="1.8" /></div>
      <h2 class="mt-4 text-2xl font-extrabold">Case studies coming soon</h2>
      <p class="muted mx-auto mt-2 max-w-md">We are preparing our project showcase. In the meantime, explore our services — or tell us about your product and let's build the next case study together.</p>
      <div class="mt-6 flex flex-wrap justify-center gap-3">
        <RouterLink to="/contact" class="btn-primary">Start a project<AppIcon name="arrow-right" :size="16" /></RouterLink>
        <RouterLink to="/" class="btn-ghost">Explore our services</RouterLink>
      </div>
    </div>
  </div>
</template>
