<script setup lang="ts">
defineProps<{ eyebrow: string; title: string; lead?: string; index?: string; id?: string }>()
</script>
<template>
  <div class="mb-12 max-w-2xl">
    <p class="eyebrow">
      <span v-if="index" class="index" aria-hidden="true">{{ index }}</span>
      {{ eyebrow }}
    </p>
    <h2 :id="id" class="h-section mt-4">{{ title }}</h2>
    <p v-if="lead" class="lead mt-4">{{ lead }}</p>
  </div>
</template>
