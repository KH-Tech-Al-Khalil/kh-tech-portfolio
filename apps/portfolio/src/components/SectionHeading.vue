<script setup lang="ts">
defineProps<{ eyebrow: string; title: string; lead?: string }>()
</script>
<template>
  <div class="mb-10 max-w-2xl">
    <p class="eyebrow">{{ eyebrow }}</p>
    <h2 class="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{{ title }}</h2>
    <p v-if="lead" class="muted mt-3 text-lg leading-relaxed">{{ lead }}</p>
  </div>
</template>
