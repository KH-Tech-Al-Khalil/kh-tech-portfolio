<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{ title: string; subtitle?: string; icon?: string }>()
</script>
<template>
  <section class="glass rounded-[14px] p-5 sm:p-6">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
      <div>
        <h2 class="flex items-center gap-2 text-base font-semibold tracking-[-0.01em]"><AppIcon v-if="icon" :name="icon" :size="18" class="text-accent" />{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 text-sm text-muted">{{ subtitle }}</p>
      </div>
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>
