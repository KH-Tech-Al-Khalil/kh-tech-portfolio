<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import type { SocialLinks } from '@kh-tech/shared'
import { externalUrl } from '../lib/content'
const props = defineProps<{ socials: SocialLinks; label?: string }>()
const labels: Record<string, string> = {
  linkedin: 'LinkedIn', github: 'GitHub', dribbble: 'Dribbble', behance: 'Behance',
  website: 'Website', x: 'X', instagram: 'Instagram',
}
const items = computed(() =>
  Object.entries(props.socials).filter(([, v]) => v).map(([k, v]) => ({ key: k, label: labels[k] ?? k, href: externalUrl(v as string) })),
)
</script>
<template>
  <ul v-if="items.length" class="flex flex-wrap gap-2" :aria-label="label ?? 'Social links'">
    <li v-for="item in items" :key="item.key">
      <a :href="item.href" target="_blank" rel="noopener noreferrer" class="chip chip-btn" :aria-label="`${item.label} (opens in new tab)`">{{ item.label }}<AppIcon name="arrow-up-right" :size="13" /></a>
    </li>
  </ul>
</template>
