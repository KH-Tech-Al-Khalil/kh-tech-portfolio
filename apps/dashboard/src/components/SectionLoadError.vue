<script setup lang="ts">
import AppIcon from './AppIcon.vue'

/**
 * Shown when a lazy section chunk cannot be downloaded — offline
 * before that section was ever visited, or a stale chunk name after
 * a new deploy. Reloading fetches the current shell and chunk names;
 * the autosaved draft on this device is not affected.
 */
function reload() { window.location.reload() }
</script>
<template>
  <section class="glass rounded-[14px] p-6" role="alert" aria-labelledby="section-load-error-title">
    <h2 id="section-load-error-title" class="flex items-center gap-2 text-lg font-semibold">
      <AppIcon name="triangle-alert" :size="18" class="text-amber-500" />This section could not be loaded
    </h2>
    <p class="mt-2 text-sm leading-relaxed text-ink/80">
      The dashboard loads each section on demand. This one is not cached on
      this device yet and could not be downloaded — check your connection,
      or reload if the dashboard was just updated. Your autosaved draft is safe.
    </p>
    <button type="button"
      class="btn-accent mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-[9px] px-4 py-2 text-sm font-medium"
      @click="reload">
      <AppIcon name="refresh-cw" :size="16" />Reload dashboard
    </button>
  </section>
</template>
