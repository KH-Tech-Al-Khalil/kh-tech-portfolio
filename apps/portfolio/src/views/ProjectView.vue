<script setup lang="ts">
import { computed, ref, shallowRef, type Component } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { useRoute } from 'vue-router'
import { byOrder } from '@kh-tech/shared'
import { assetUrl, categoryLabel, content, externalUrl, platformLabel } from '../lib/content'
import LazyImage from '../components/LazyImage.vue'

// The lightbox is only needed after a gallery click, so it ships as its
// own chunk (loaded manually rather than via defineAsyncComponent, which
// would pull extra runtime into the main bundle); hovering/focusing a
// gallery image warms it up in advance.
const Lightbox = shallowRef<Component | null>(null)
let lightboxLoading: Promise<void> | null = null
function loadLightbox() {
  lightboxLoading ??= import('../components/Lightbox.vue').then((m) => { Lightbox.value = m.default })
  return lightboxLoading
}

const route = useRoute()
const sorted = computed(() => byOrder(content.projects))
const index = computed(() => sorted.value.findIndex((p) => p.slug === route.params.slug))
const project = computed(() => (index.value >= 0 ? sorted.value[index.value] : undefined))
// No wrap-around: with two projects, wrapping made "Previous" and "Next"
// both point at the same project.
const prevProject = computed(() => (index.value > 0 ? sorted.value[index.value - 1] : undefined))
const nextProject = computed(() =>
  index.value >= 0 && index.value < sorted.value.length - 1 ? sorted.value[index.value + 1] : undefined)

const lightboxOpen = ref(false)
const lightboxIndex = ref(0)
function openLightbox(i: number) { lightboxIndex.value = i; lightboxOpen.value = true; void loadLightbox() }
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
const pad = (n: number) => String(n).padStart(2, '0')
const coverFailed = ref(false)
const failedGallery = ref<Set<string>>(new Set())
</script>
<template>
  <div v-if="!project" class="wrap pb-4 pt-16 sm:pt-24">
    <p class="eyebrow">Case study</p>
    <h1 class="h-display mt-6 max-w-2xl">Project <span class="accent">not found</span></h1>
    <p class="lead mt-5 max-w-xl">We couldn't find a project with that address. It may have been renamed or removed.</p>
    <RouterLink to="/work" class="btn-primary mt-9">Browse all work</RouterLink>
  </div>

  <article v-else class="wrap pb-4 pt-10 sm:pt-14">
    <RouterLink to="/work" class="text-link inline-flex items-center gap-1.5 text-[0.9375rem]">
      <AppIcon name="arrow-left" :size="16" />All work
    </RouterLink>
    <header class="mt-8 max-w-3xl">
      <p class="flex flex-wrap gap-1.5">
        <span class="chip">{{ categoryLabel[project.category] }}</span>
        <span class="chip">{{ platformLabel[project.platform] }}</span>
        <span v-if="project.featured" class="chip"><AppIcon name="star" :size="12" filled />Featured</span>
      </p>
      <h1 class="mt-5 text-[clamp(2.2rem,5vw,3.5rem)] font-semibold leading-[1.08]">{{ project.title }}</h1>
      <p class="lead mt-5">{{ project.summary }}</p>
      <div v-if="project.liveUrl || project.repoUrl" class="mt-7 flex flex-wrap gap-3">
        <a v-if="project.liveUrl" :href="externalUrl(project.liveUrl)" target="_blank" rel="noopener noreferrer" class="btn-primary">Visit live site<AppIcon name="external-link" :size="16" /></a>
        <a v-if="project.repoUrl" :href="externalUrl(project.repoUrl)" target="_blank" rel="noopener noreferrer" class="btn-ghost">View repository<AppIcon name="external-link" :size="16" /></a>
      </div>
    </header>

    <figure class="card mt-12 overflow-hidden">
      <!-- Likely LCP element on this route: eager + fetchpriority high.
           No <link rel=preload>: the cover is content/slug-driven, so it
           is not known when the static HTML is built. -->
      <LazyImage v-if="project.cover && !coverFailed" :src="assetUrl(project.cover)" :alt="project.coverAlt"
        :width="1600" :height="800" priority
        class="aspect-[3/2] w-full sm:aspect-[16/8]" @error="coverFailed = true" />
      <div v-else class="img-placeholder aspect-[3/2] w-full sm:aspect-[16/8]" aria-hidden="true">
        <AppIcon name="image" :size="44" :stroke-width="1.5" />
      </div>
    </figure>

    <!-- Facts: divided row -->
    <dl class="mt-10 grid grid-cols-2 border-y lg:grid-cols-4">
      <div v-if="project.client" class="py-5 pr-6">
        <dt class="meta-label">Client</dt>
        <dd class="mt-1.5 font-semibold">{{ project.client }}</dd>
      </div>
      <div v-if="project.year" class="py-5 pr-6 lg:border-l lg:pl-6">
        <dt class="meta-label">Year</dt>
        <dd class="tabular mt-1.5 font-semibold">{{ project.year }}</dd>
      </div>
      <div class="border-t py-5 pr-6 lg:border-l lg:border-t-0 lg:pl-6">
        <dt class="meta-label">Project type</dt>
        <dd class="mt-1.5 font-semibold">{{ categoryLabel[project.category] }}</dd>
      </div>
      <div class="border-t py-5 pr-6 lg:border-l lg:border-t-0 lg:pl-6">
        <dt class="meta-label">Platform / technology</dt>
        <dd class="mt-1.5 font-semibold">{{ platformLabel[project.platform] }}</dd>
      </div>
    </dl>

    <dl v-if="project.metrics.length" class="grid grid-cols-2 border-b lg:grid-cols-4">
      <div v-for="(m, i) in project.metrics" :key="m.label" class="flex flex-col py-6 pr-6" :class="i > 0 ? 'lg:border-l lg:pl-6' : ''">
        <dt class="muted order-2 mt-1.5 text-sm">{{ m.label }}</dt>
        <dd class="tabular accent order-1 font-display text-3xl font-semibold tracking-tight">{{ m.value }}</dd>
      </div>
    </dl>

    <div class="mt-14 grid items-start gap-12 lg:grid-cols-[1.6fr_1fr]">
      <div class="space-y-12">
        <section v-for="(s, i) in story" :key="s.title" :aria-label="s.title">
          <p class="eyebrow"><span class="index" aria-hidden="true">{{ pad(i + 1) }}</span>{{ s.title }}</p>
          <p class="muted mt-4 max-w-prose text-lg leading-relaxed">{{ s.body }}</p>
        </section>
      </div>
      <aside v-if="lists.length" class="card p-6 sm:p-7" aria-label="Project details">
        <div v-for="list in lists" :key="list.title" class="mb-6 border-b pb-6 last:mb-0 last:border-b-0 last:pb-0">
          <h2 class="meta-label">{{ list.title }}</h2>
          <ul class="mt-3 flex flex-wrap gap-1.5">
            <li v-for="item in list.items" :key="item" class="chip">{{ item }}</li>
          </ul>
        </div>
      </aside>
    </div>

    <section v-if="project.gallery.length" class="mt-20 border-t pt-16" aria-labelledby="gallery-title">
      <p class="eyebrow">Gallery</p>
      <h2 id="gallery-title" class="h-section mt-4">Inside the product</h2>
      <p class="muted mt-3">Select any image to view it larger. Use the arrow keys inside the viewer.</p>
      <div class="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <figure v-for="(img, i) in project.gallery" :key="img.id" class="card card-hover group overflow-hidden">
          <button type="button" class="block w-full cursor-pointer" @click="openLightbox(i)"
            @pointerenter="loadLightbox" @focus="loadLightbox"
            :aria-label="`Open larger view: ${img.caption || img.alt}`">
            <LazyImage v-if="img.src && !failedGallery.has(img.id)" :src="assetUrl(img.src)" :alt="img.alt"
              :width="1200" :height="800" class="aspect-[3/2] w-full"
              img-class="transition-[opacity,transform] duration-300 group-hover:scale-[1.03]"
              @error="failedGallery.add(img.id)" />
            <span v-else class="img-placeholder aspect-[3/2] w-full" aria-hidden="true">
              <AppIcon name="image" :size="36" :stroke-width="1.5" />
            </span>
          </button>
          <figcaption v-if="img.caption" class="border-t px-5 py-3.5 text-[0.9375rem] font-medium">{{ img.caption }}</figcaption>
        </figure>
      </div>
    </section>

    <nav v-if="prevProject || nextProject" class="mt-20 grid gap-5 border-t pt-10 sm:grid-cols-2" aria-label="More projects">
      <RouterLink v-if="prevProject" :to="`/work/${prevProject.slug}`" class="card card-hover block p-6 no-underline sm:p-7">
        <span class="meta-label flex items-center gap-1.5"><AppIcon name="arrow-left" :size="14" />Previous project</span>
        <span class="mt-2.5 block font-display text-xl font-semibold">{{ prevProject.title }}</span>
      </RouterLink>
      <RouterLink v-if="nextProject" :to="`/work/${nextProject.slug}`" class="card card-hover block p-6 text-right no-underline sm:p-7 sm:col-start-2">
        <span class="meta-label flex items-center justify-end gap-1.5">Next project<AppIcon name="arrow-right" :size="14" /></span>
        <span class="mt-2.5 block font-display text-xl font-semibold">{{ nextProject.title }}</span>
      </RouterLink>
    </nav>

    <component :is="Lightbox" v-if="lightboxOpen && Lightbox" :images="project.gallery"
      v-model:index="lightboxIndex" @close="lightboxOpen = false" />
  </article>
</template>
