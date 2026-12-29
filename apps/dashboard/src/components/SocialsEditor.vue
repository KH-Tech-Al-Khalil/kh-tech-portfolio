<script setup lang="ts">
import type { SocialLinks } from '@kh-tech/shared'
import { SOCIAL_KEYS } from '../lib/helpers'
import { issueFor } from '../lib/store'
import TextField from './TextField.vue'
defineProps<{ modelValue: SocialLinks; basePath?: string }>()
const labels: Record<string, string> = {
  linkedin: 'LinkedIn URL', github: 'GitHub URL', dribbble: 'Dribbble URL',
  behance: 'Behance URL', website: 'Website URL', x: 'X (Twitter) URL', instagram: 'Instagram URL',
}
</script>
<template>
  <div class="grid gap-3 sm:grid-cols-2">
    <TextField v-for="key in SOCIAL_KEYS" :key="key" :label="labels[key]"
      :model-value="modelValue[key] ?? ''" placeholder="https://…"
      :error="basePath ? issueFor(`${basePath}.socials.${key}`) : undefined"
      @update:model-value="modelValue[key] = $event || undefined" />
  </div>
</template>
