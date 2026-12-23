<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { useRoute } from 'vue-router'
import { byOrder } from '@kh-tech/shared'
import { assetUrl, categoryLabel, content, platformLabel } from '../lib/content'
import Lightbox from '../components/Lightbox.vue'

const route = useRoute()
const sorted = computed(() => byOrder(content.projects))
const index = computed(() => sorted.value.findIndex((p) => p.slug === route.params.slug))
const project = computed(() => (index.value >= 0 ? sorted.value[index.value] : undefined))
const prevProject = computed(() => (sorted.value.length > 1 ? sorted.value[(index.value - 1 + sorted.value.length) % sorted.value.length] : undefined))
const nextProject = computed(() => (sorted.value.length > 1 ? sorted.value[(index.value + 1) % sorted.value.length] : undefined))

const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
function openLightbox(i: number) { lightboxIndex.value = i; lightboxOpen.value = true }
watch(project, (p) => {
  if (p) document.title = `${p.title} — ${content.seo.title}`
})
const story = computed(() => project.value ? [
  { title: 'The challenge', body: project.value.challenge },
  { title: 'Our approach', body: project.value.approach },
  { title: 'The outcome', body: project.value.outcome },
].filter((s) => s.body) : [])
const lists = computed(() => project.value ? [
  { title: 'Services', items: project.value.services },
  { title: 'Stack', items: project.value.stack },
  { title: 'Deliverables', items: project.value.deliverables },
  { title: 'Tags', items: project.value.tags },
].filter((l) => l.items.length) : [])
</script>
<template>
  <div v-if="!project" class="mx-auto max-w-3xl px-5 pt-24 text-center">
    <div class="glass-card p-12">
      <p class="gradient-text text-6xl font-black" aria-hidden="true">?</p>
      <h1 class="mt-4 text-3xl font-black">Project not found</h1>
      <p class="muted mx-auto mt-3 max-w-md text-lg">We couldn't find a project with that address. It may have been renamed or removed.</p>
      <RouterLink to="/work" class="btn-primary mt-8">Browse all work</RouterLink>
    </div>
  </div>

  <article v-else class="mx-auto max-w-6xl px-5 pt-12">
    <RouterLink to="/work" class="inline-flex items-center gap-1.5 font-bold no-underline gradient-text"><AppIcon name="arrow-left" :size="16" />All work</RouterLink>
    <header class="mt-6 max-w-3xl">
      <p class="flex flex-wrap gap-2">
        <span class="chip">{{ categoryLabel[project.category] }}</span>
        <span class="chip">{{ platformLabel[project.platform] }}</span>
        <span v-if="project.featured" class="chip"><AppIcon name="star" :size="12" filled />Featured</span>
      </p>
      <h1 class="mt-4 text-4xl font-black tracking-tight sm:text-5xl">{{ project.title }}</h1>
      <p class="muted mt-4 text-xl leading-relaxed">{{ project.summary }}</p>
      <div v-if="project.liveUrl || project.repoUrl" class="mt-6 flex flex-wrap gap-3">
        <a v-if="project.liveUrl" :href="project.liveUrl" target="_blank" rel="noopener noreferrer" class="btn-primary">Visit live site<AppIcon name="external-link" :size="16" /></a>
        <a v-if="project.repoUrl" :href="project.repoUrl" target="_blank" rel="noopener noreferrer" class="btn-ghost">View repository<AppIcon name="external-link" :size="16" /></a>
      </div>
    </header>

    <figure class="glass-card mt-10 overflow-hidden !rounded-3xl">
      <img :src="assetUrl(project.cover)" :alt="project.coverAlt" class="aspect-[3/2] w-full object-cover sm:aspect-[16/8]" />
    </figure>

    <dl class="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div class="glass-card p-6"><dt class="muted text-sm font-bold uppercase tracking-wider">Client</dt><dd class="mt-1 text-lg font-extrabold">{{ project.client }}</dd></div>
      <div class="glass-card p-6"><dt class="muted text-sm font-bold uppercase tracking-wider">Year</dt><dd class="mt-1 text-lg font-extrabold">{{ project.year }}</dd></div>
      <div class="glass-card p-6"><dt class="muted text-sm font-bold uppercase tracking-wider">Category</dt><dd class="mt-1 text-lg font-extrabold">{{ categoryLabel[project.category] }}</dd></div>
      <div class="glass-card p-6"><dt class="muted text-sm font-bold uppercase tracking-wider">Platform</dt><dd class="mt-1 text-lg font-extrabold">{{ platformLabel[project.platform] }}</dd></div>
    </dl>

    <div v-if="project.metrics.length" class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div v-for="m in project.metrics" :key="m.label" class="glass-card glass-hover p-6 text-center">
        <p class="gradient-text text-4xl font-black">{{ m.value }}</p>
        <p class="muted mt-1 font-semibold">{{ m.label }}</p>
      </div>
    </div>

    <div class="mt-12 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
      <div class="space-y-10">
        <section v-for="s in story" :key="s.title" :aria-label="s.title">
          <h2 class="text-2xl font-black">{{ s.title }}</h2>
          <p class="muted mt-3 text-lg leading-relaxed">{{ s.body }}</p>
        </section>
      </div>
      <aside class="glass-card h-fit p-7" aria-label="Project details">
        <div v-for="list in lists" :key="list.title" class="mb-6 last:mb-0">
          <h2 class="eyebrow">{{ list.title }}</h2>
          <ul class="mt-3 flex flex-wrap gap-2">
            <li v-for="item in list.items" :key="item" class="chip">{{ item }}</li>
          </ul>
        </div>
      </aside>
    </div>

    <section v-if="project.gallery.length" class="mt-16" aria-labelledby="gallery-title">
      <h2 id="gallery-title" class="text-3xl font-black tracking-tight">Gallery</h2>
      <p class="muted mt-2">Select any image to view it larger. Use the arrow keys inside the viewer.</p>
      <div class="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <figure v-for="(img, i) in project.gallery" :key="img.id" class="glass-card glass-hover overflow-hidden">
          <button type="button" class="block w-full cursor-pointer" @click="openLightbox(i)"
            :aria-label="`Open larger view: ${img.caption || img.alt}`">
            <img :src="assetUrl(img.src)" :alt="img.alt" loading="lazy" class="aspect-[3/2] w-full object-cover" />
          </button>
          <figcaption v-if="img.caption" class="p-4 font-semibold">{{ img.caption }}</figcaption>
        </figure>
      </div>
    </section>

    <nav v-if="prevProject && nextProject" class="mt-16 grid gap-5 sm:grid-cols-2" aria-label="More projects">
      <RouterLink :to="`/work/${prevProject.slug}`" class="glass-card glass-hover block p-7 no-underline">
        <span class="muted flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider"><AppIcon name="arrow-left" :size="14" />Previous project</span>
        <span class="mt-2 block text-xl font-extrabold">{{ prevProject.title }}</span>
      </RouterLink>
      <RouterLink :to="`/work/${nextProject.slug}`" class="glass-card glass-hover block p-7 text-right no-underline">
        <span class="muted flex items-center justify-end gap-1.5 text-sm font-bold uppercase tracking-wider">Next project<AppIcon name="arrow-right" :size="14" /></span>
        <span class="mt-2 block text-xl font-extrabold">{{ nextProject.title }}</span>
      </RouterLink>
    </nav>

    <Lightbox v-if="lightboxOpen" :images="project.gallery" v-model:index="lightboxIndex" @close="lightboxOpen = false" />
  </article>
</template>
