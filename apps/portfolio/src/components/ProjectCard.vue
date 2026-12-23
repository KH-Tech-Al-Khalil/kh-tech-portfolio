<script setup lang="ts">
import type { Project } from '@kh-tech/shared'
import AppIcon from './AppIcon.vue'
import { assetUrl, categoryLabel, platformLabel } from '../lib/content'
defineProps<{ project: Project }>()
</script>
<template>
  <article class="glass-card glass-hover overflow-hidden">
    <RouterLink :to="`/work/${project.slug}`" class="block no-underline" :aria-label="`View ${project.title}`">
      <img :src="assetUrl(project.cover)" :alt="project.coverAlt" loading="lazy" class="aspect-[3/2] w-full object-cover" />
      <div class="p-6">
        <p class="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
          <span class="gradient-text">{{ categoryLabel[project.category] }}</span>
          <span class="muted">· {{ platformLabel[project.platform] }} · {{ project.year }}</span>
          <span v-if="project.featured" class="chip !py-0.5 normal-case tracking-normal"><AppIcon name="star" :size="12" filled />Featured</span>
        </p>
        <h3 class="mt-2 text-xl font-extrabold leading-snug">{{ project.title }}</h3>
        <p class="muted mt-2 leading-relaxed">{{ project.summary }}</p>
        <ul class="mt-4 flex flex-wrap gap-2" aria-label="Tags">
          <li v-for="tag in project.tags" :key="tag" class="chip">{{ tag }}</li>
        </ul>
        <span class="mt-5 inline-flex items-center gap-1.5 font-bold gradient-text">View case study<AppIcon name="arrow-right" :size="16" /></span>
      </div>
    </RouterLink>
  </article>
</template>
