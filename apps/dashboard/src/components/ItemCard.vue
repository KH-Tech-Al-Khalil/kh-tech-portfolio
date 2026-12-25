<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{
  title: string; subtitle?: string; open: boolean
  isFirst: boolean; isLast: boolean; badge?: string; badgeIcon?: string
}>()
defineEmits<{ toggle: []; up: []; down: []; duplicate: []; remove: [] }>()
</script>
<template>
  <article class="glass overflow-hidden rounded-[14px]">
    <div class="flex items-center gap-1.5 px-4 py-3 sm:px-5">
      <button type="button" class="min-w-0 flex-1 text-left" :aria-expanded="open" @click="$emit('toggle')">
        <span class="flex items-center gap-2">
          <span class="truncate text-[15px] font-semibold tracking-[-0.01em]">{{ title || '(untitled)' }}</span>
          <span v-if="badge" class="chip flex-none"><AppIcon v-if="badgeIcon" :name="badgeIcon" :size="12" filled />{{ badge }}</span>
        </span>
        <span v-if="subtitle" class="mt-0.5 block truncate text-sm text-muted">{{ subtitle }}</span>
      </button>
      <button type="button" class="icon-btn" :disabled="isFirst" aria-label="Move up" title="Move up" @click="$emit('up')"><AppIcon name="chevron-up" :size="16" /></button>
      <button type="button" class="icon-btn" :disabled="isLast" aria-label="Move down" title="Move down" @click="$emit('down')"><AppIcon name="chevron-down" :size="16" /></button>
      <button type="button" class="icon-btn" aria-label="Duplicate" title="Duplicate" @click="$emit('duplicate')"><AppIcon name="copy" :size="15" /></button>
      <button type="button" class="icon-btn danger" aria-label="Delete" title="Delete" @click="$emit('remove')"><AppIcon name="trash-2" :size="15" /></button>
      <button type="button" class="icon-btn" :aria-label="open ? 'Collapse' : 'Expand'" @click="$emit('toggle')"><AppIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" /></button>
    </div>
    <div v-if="open" class="border-t border-line bg-surface p-4 sm:p-5">
      <slot />
    </div>
  </article>
</template>
