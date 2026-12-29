<script setup lang="ts">
import SectionCard from '../components/SectionCard.vue'
import TextField from '../components/TextField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import ListEditor from '../components/ListEditor.vue'
import ImageField from '../components/ImageField.vue'
import { computed } from 'vue'
import { issueFor, siteUrl, state } from '../lib/store'
// Computed: Load/import/reset replaces state.content wholesale.
const seo = computed(() => state.content.seo)
</script>
<template>
  <SectionCard title="SEO & sharing" subtitle="How the site appears in search results and social previews.">
    <div class="space-y-4">
      <TextField v-model="seo.title" label="Page title" hint="Aim for ~50–60 characters." :error="issueFor('seo.title')" />
      <p class="-mt-2 text-right text-xs text-muted">{{ seo.title.length }} chars</p>
      <TextAreaField v-model="seo.description" label="Meta description" :rows="3" counter
        hint="Aim for 120–160 characters." :error="issueFor('seo.description')" />
      <ImageField v-model="seo.ogImage" label="Open Graph image (og:image)" subdir="misc" :error="issueFor('seo.ogImage')"
        hint="Recommended 1200×630. A relative /images/… path is fine — the build publishes it as a full URL for social scrapers." />
      <ListEditor v-model="seo.keywords" label="Keywords" placeholder="Add keyword…" />
      <div class="glass-soft rounded-[10px] p-4">
        <p class="text-xs uppercase tracking-wide text-muted">Search preview</p>
        <p class="mt-1 truncate text-base font-medium text-blue-600 dark:text-blue-400">{{ seo.title || 'Page title' }}</p>
        <p class="text-xs text-green-600 dark:text-green-400">{{ siteUrl ? siteUrl.replace('https://', '').replace(/\/$/, '') : 'your-username.github.io/your-repo' }}</p>
        <p class="mt-1 line-clamp-2 text-sm text-muted">{{ seo.description || 'Meta description…' }}</p>
      </div>
    </div>
  </SectionCard>
</template>
