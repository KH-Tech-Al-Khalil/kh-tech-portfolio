<script setup lang="ts">
import { ref } from 'vue'
import type { Project } from '@kh-tech/shared'
import AppIcon from './AppIcon.vue'
import LazyImage from './LazyImage.vue'
import { assetUrl, categoryLabel, platformLabel } from '../lib/content'
defineProps<{ project: Project }>()
const coverFailed = ref(false)
</script>
<template>
  <article class="card card-hover group overflow-hidden">
    <RouterLink :to="`/work/${project.slug}`" class="block no-underline" :aria-label="`View ${project.title}`">
      <div class="overflow-hidden border-b">
        <LazyImage v-if="project.cover && !coverFailed" :src="assetUrl(project.cover)" :alt="project.coverAlt"
          :width="1200" :height="800" class="aspect-[3/2] w-full"
          img-class="transition-[opacity,transform] duration-300 group-hover:scale-[1.03]"
          @error="coverFailed = true" />
        <div v-else class="img-placeholder aspect-[3/2] w-full" aria-hidden="true">
          <AppIcon name="image" :size="36" :stroke-width="1.5" />
        </div>
      </div>
      <div class="p-6">
        <p class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.8125rem] font-semibold uppercase tracking-[0.08em]">
          <span class="accent">{{ categoryLabel[project.category] }}</span>
          <span class="muted font-medium normal-case tracking-normal">· {{ platformLabel[project.platform] }} · <span class="tabular">{{ project.year }}</span></span>
          <span v-if="project.featured" class="chip ml-auto"><AppIcon name="star" :size="12" filled />Featured</span>
        </p>
        <h3 class="mt-3 text-xl font-semibold leading-snug">{{ project.title }}</h3>
        <p class="muted mt-2 line-clamp-3">{{ project.summary }}</p>
        <ul v-if="project.tags.length" class="mt-4 flex flex-wrap gap-1.5" aria-label="Tags">
          <li v-for="tag in project.tags" :key="tag" class="chip">{{ tag }}</li>
        </ul>
        <span class="accent mt-5 inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold">
          View case study
          <AppIcon name="arrow-right" :size="16" class="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </div>
    </RouterLink>
  </article>
</template>
