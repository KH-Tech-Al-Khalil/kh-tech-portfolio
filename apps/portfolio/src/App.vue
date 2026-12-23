<script setup lang="ts">
import AppHeader from './components/AppHeader.vue'
import AppFooter from './components/AppFooter.vue'
</script>
<template>
  <a href="#main" class="skip-link">Skip to content</a>
  <div class="ambient" aria-hidden="true">
    <div class="blob" style="width:420px;height:420px;top:-120px;right:-80px;background:hsl(calc(var(--accent-hue) + 60) 90% 60%)" />
    <div class="blob" style="width:380px;height:380px;top:38%;left:-160px;background:hsl(var(--accent-hue) 90% 62%);animation-delay:-6s" />
    <div class="blob" style="width:340px;height:340px;bottom:-140px;right:22%;background:hsl(calc(var(--accent-hue) - 60) 90% 58%);animation-delay:-12s" />
  </div>
  <AppHeader />
  <main id="main" tabindex="-1">
    <RouterView />
  </main>
  <AppFooter />
</template>
