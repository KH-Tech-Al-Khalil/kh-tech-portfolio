<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{ title: string; subtitle?: string; icon?: string }>()
</script>
<template>
  <section class="glass rounded-3xl p-5 sm:p-6">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="flex items-center gap-2 text-lg font-semibold"><AppIcon v-if="icon" :name="icon" :size="19" class="text-emerald-500" />{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 text-sm opacity-60">{{ subtitle }}</p>
      </div>
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>
