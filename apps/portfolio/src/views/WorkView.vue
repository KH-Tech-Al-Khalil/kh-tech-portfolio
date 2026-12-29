<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import {
  PROJECT_CATEGORIES,
  PROJECT_CATEGORY_DESCRIPTIONS,
  PROJECT_PLATFORMS,
  PROJECT_PLATFORM_DESCRIPTIONS,
  byOrder,
} from '@kh-tech/shared'
import { categoryLabel, content, platformLabel } from '../lib/content'
import ProjectCard from '../components/ProjectCard.vue'
import SectionHeading from '../components/SectionHeading.vue'

const query = ref('')
const category = ref('all')
const platform = ref('all')
// Only offer filters that match published work, in canonical taxonomy
// order — no empty chips for project types/platforms with no projects yet.
const categories = computed(() => [
  { value: 'all', label: 'All' },
  ...PROJECT_CATEGORIES.filter((option) =>
    content.projects.some((project) => project.category === option.value),
  ),
])
const platforms = computed(() => [
  { value: 'all', label: 'All' },
  ...PROJECT_PLATFORMS.filter((option) =>
    content.projects.some((project) => project.platform === option.value),
  ),
])
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return byOrder(content.projects).filter((p) => {
    if (category.value !== 'all' && p.category !== category.value) return false
    if (platform.value !== 'all' && p.platform !== platform.value) return false
    if (!q) return true
    const haystack = [
      p.title, p.client, p.year, p.summary, p.category, categoryLabel[p.category],
      PROJECT_CATEGORY_DESCRIPTIONS[p.category], p.platform,
      platformLabel[p.platform], PROJECT_PLATFORM_DESCRIPTIONS[p.platform],
      ...p.tags, ...p.stack, ...p.services, ...p.deliverables,
    ].join(' ').toLowerCase()
    // Every word must match somewhere ("menu react" finds a React menu app),
    // not just the exact phrase.
    return q.split(/\s+/).every((term) => haystack.includes(term))
  })
})
function reset() { query.value = ''; category.value = 'all'; platform.value = 'all' }
</script>
<template>
  <div class="wrap pb-4 pt-14 sm:pt-20">
    <SectionHeading index="01" eyebrow="Portfolio" title="Our work"
      lead="Search and filter case studies by what we did — UI/UX design, web front-end, mobile apps and full products — and by platform or technology." />
    <template v-if="content.projects.length">
      <div class="card p-5 sm:p-6">
        <label class="block">
          <span class="field-label">Search projects</span>
          <span class="relative block">
            <AppIcon name="search" :size="18" class="muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input v-model="query" type="search" class="input pl-11" placeholder="Search title, client, project type, platform, tags or stack…" aria-label="Search projects" />
          </span>
        </label>
        <div class="mt-6 grid gap-5 border-t pt-5 sm:grid-cols-2">
          <div>
            <p class="meta-label mb-2.5" id="filter-category-label">Project type — what we did</p>
            <div class="flex flex-wrap gap-2" role="group" aria-labelledby="filter-category-label">
              <button v-for="c in categories" :key="c.value" type="button" class="chip chip-btn"
                :aria-pressed="category === c.value" @click="category = c.value">{{ c.label }}</button>
            </div>
          </div>
          <div>
            <p class="meta-label mb-2.5" id="filter-platform-label">Platform / technology</p>
            <div class="flex flex-wrap gap-2" role="group" aria-labelledby="filter-platform-label">
              <button v-for="p in platforms" :key="p.value" type="button" class="chip chip-btn"
                :aria-pressed="platform === p.value" @click="platform = p.value">{{ p.label }}</button>
            </div>
          </div>
        </div>
      </div>
      <p class="muted tabular mt-8 text-sm font-medium" aria-live="polite">
        Showing {{ filtered.length }} of {{ content.projects.length }} projects
      </p>
      <div v-if="filtered.length" class="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <ProjectCard v-for="project in filtered" :key="project.id" :project="project" />
      </div>
      <div v-else class="card mt-4 px-6 py-14 text-center">
        <div class="icon-box mx-auto"><AppIcon name="search" :size="24" :stroke-width="1.8" /></div>
        <h2 class="mt-5 text-2xl font-semibold">No projects match</h2>
        <p class="muted mx-auto mt-2 max-w-md">Try a different search term, or clear the filters to see everything.</p>
        <button type="button" class="btn-primary mt-7" @click="reset">Clear search &amp; filters</button>
      </div>
    </template>
    <div v-else class="card px-6 py-14 sm:px-12">
      <div class="icon-box"><AppIcon name="layout-grid" :size="24" :stroke-width="1.8" /></div>
      <h2 class="mt-6 text-2xl font-semibold sm:text-3xl">Case studies coming soon</h2>
      <p class="muted mt-3 max-w-xl">We are preparing our project showcase. In the meantime, explore our services — or tell us about your product and let's build the next case study together.</p>
      <div class="mt-8 flex flex-wrap gap-3">
        <RouterLink to="/contact" class="btn-primary">Start a project<AppIcon name="arrow-right" :size="16" /></RouterLink>
        <RouterLink to="/" class="btn-ghost">Explore our services</RouterLink>
      </div>
    </div>
  </div>
</template>
