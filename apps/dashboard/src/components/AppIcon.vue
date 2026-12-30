<script setup lang="ts">
import { computed } from 'vue'
import { ICONS, resolveIcon } from '@kh-tech/shared'

const props = withDefaults(
  defineProps<{ name: string; size?: number; filled?: boolean; strokeWidth?: number }>(),
  { size: 18, filled: false, strokeWidth: 2 },
)
const body = computed(() => ICONS[resolveIcon(props.name)])
</script>
<template>
  <svg
    viewBox="0 0 24 24"
    :width="size"
    :height="size"
    :fill="filled ? 'currentColor' : 'none'"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    class="shrink-0"
    v-html="body"
  />
</template>
