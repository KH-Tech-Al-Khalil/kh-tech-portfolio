<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{ title: string; subtitle?: string; search: string; addLabel: string; emptyText: string; count: number; filteredCount: number }>()
defineEmits<{ 'update:search': [string]; add: [] }>()
</script>
<template>
  <div class="space-y-4">
    <div class="glass rounded-[14px] p-5 sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold tracking-[-0.01em]">{{ title }} <span class="text-sm font-normal tabular-nums text-muted">({{ count }})</span></h2>
          <p v-if="subtitle" class="mt-0.5 text-sm text-muted">{{ subtitle }}</p>
        </div>
        <button type="button" class="btn-accent min-h-11 rounded-[9px] px-4 py-2 text-sm font-medium" @click="$emit('add')"><span class="inline-flex items-center gap-1.5"><AppIcon name="plus" :size="16" />{{ addLabel.replace(/^\+\s*/, '') }}</span></button>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <input class="field max-w-sm flex-1" :value="search" placeholder="Search…" :aria-label="`Search ${title}`"
          @input="$emit('update:search', ($event.target as HTMLInputElement).value)" />
        <slot name="filters" />
      </div>
    </div>
    <div v-if="filteredCount === 0" class="rounded-[14px] border border-dashed border-line-strong bg-surface px-6 py-10 text-center text-sm text-muted"><AppIcon name="search" :size="22" class="mx-auto mb-2.5 text-muted" /><p>{{ count === 0 ? `Nothing here yet — use “${addLabel}” to create the first one.` : emptyText }}</p></div>
    <slot />
  </div>
</template>
