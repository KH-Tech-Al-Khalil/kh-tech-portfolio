<script setup lang="ts">
defineProps<{
  title: string; subtitle?: string; open: boolean
  isFirst: boolean; isLast: boolean; badge?: string
}>()
defineEmits<{ toggle: []; up: []; down: []; duplicate: []; remove: [] }>()
</script>
<template>
  <article class="glass overflow-hidden rounded-3xl">
    <div class="flex items-center gap-2 p-4">
      <button type="button" class="min-w-0 flex-1 text-left" :aria-expanded="open" @click="$emit('toggle')">
        <span class="flex items-center gap-2">
          <span class="truncate font-semibold">{{ title || '(untitled)' }}</span>
          <span v-if="badge" class="chip flex-none">{{ badge }}</span>
        </span>
        <span v-if="subtitle" class="mt-0.5 block truncate text-sm opacity-60">{{ subtitle }}</span>
      </button>
      <button type="button" class="icon-btn" :disabled="isFirst" aria-label="Move up" title="Move up" @click="$emit('up')">↑</button>
      <button type="button" class="icon-btn" :disabled="isLast" aria-label="Move down" title="Move down" @click="$emit('down')">↓</button>
      <button type="button" class="icon-btn" aria-label="Duplicate" title="Duplicate" @click="$emit('duplicate')">⧉</button>
      <button type="button" class="icon-btn danger" aria-label="Delete" title="Delete" @click="$emit('remove')">🗑</button>
      <button type="button" class="icon-btn" :aria-label="open ? 'Collapse' : 'Expand'" @click="$emit('toggle')">{{ open ? '▾' : '▸' }}</button>
    </div>
    <div v-if="open" class="border-t border-current/10 p-4 sm:p-5">
      <slot />
    </div>
  </article>
</template>
