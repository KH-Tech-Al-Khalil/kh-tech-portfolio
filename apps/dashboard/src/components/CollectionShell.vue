<script setup lang="ts">
defineProps<{ title: string; subtitle?: string; search: string; addLabel: string; emptyText: string; count: number; filteredCount: number }>()
defineEmits<{ 'update:search': [string]; add: [] }>()
</script>
<template>
  <div class="space-y-4">
    <div class="glass rounded-3xl p-5 sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">{{ title }} <span class="text-sm font-normal opacity-50">({{ count }})</span></h2>
          <p v-if="subtitle" class="mt-0.5 text-sm opacity-60">{{ subtitle }}</p>
        </div>
        <button type="button" class="btn-accent rounded-xl px-4 py-2 text-sm font-medium" @click="$emit('add')">{{ addLabel }}</button>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <input class="field max-w-sm flex-1" :value="search" placeholder="Search…" :aria-label="`Search ${title}`"
          @input="$emit('update:search', ($event.target as HTMLInputElement).value)" />
        <slot name="filters" />
      </div>
    </div>
    <p v-if="filteredCount === 0" class="glass rounded-3xl p-8 text-center text-sm opacity-60">{{ emptyText }}</p>
    <slot />
  </div>
</template>
