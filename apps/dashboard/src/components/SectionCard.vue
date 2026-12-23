<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>()
</script>
<template>
  <section class="glass rounded-3xl p-5 sm:p-6">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold">{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 text-sm opacity-60">{{ subtitle }}</p>
      </div>
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>
