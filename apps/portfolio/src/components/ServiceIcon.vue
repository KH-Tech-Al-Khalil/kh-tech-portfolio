<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{ name: string }>()
</script>
<template>
  <AppIcon :name="name" :size="24" :stroke-width="1.8" />
</template>
