<script setup lang="ts">
/**
 * Loading placeholder shown while a lazy section chunk downloads or a
 * blocking fetch (licenses, team access) is in flight. Purely visual:
 * the shimmer blocks are aria-hidden and the wrapper announces the
 * load to assistive tech via role="status". Theme-aware through the
 * --surface-2 token; animation stops under prefers-reduced-motion
 * (see .skeleton in style.css).
 */
withDefaults(defineProps<{
  /** section: card + field lines · list: stacked rows · rows: avatar rows */
  variant?: 'section' | 'list' | 'rows'
  label?: string
}>(), { variant: 'section', label: 'Loading…' })
</script>
<template>
  <div role="status" :aria-label="label" aria-busy="true">
    <span class="sr-only">{{ label }}</span>
    <div v-if="variant === 'section'" aria-hidden="true" class="space-y-4">
      <div class="glass rounded-[14px] p-5 sm:p-6">
        <div class="skeleton h-5 w-44 rounded-md" />
        <div class="skeleton mt-2.5 h-3.5 w-72 max-w-full rounded-md" />
        <div class="mt-6 grid gap-4 sm:grid-cols-2">
          <div v-for="n in 4" :key="n">
            <div class="skeleton h-3.5 w-24 rounded-md" />
            <div class="skeleton mt-2 h-11 w-full rounded-[9px]" />
          </div>
        </div>
        <div class="skeleton mt-5 h-11 w-36 rounded-[9px]" />
      </div>
      <div class="glass rounded-[14px] p-5 sm:p-6">
        <div class="skeleton h-5 w-36 rounded-md" />
        <div class="skeleton mt-3 h-3.5 w-full rounded-md" />
        <div class="skeleton mt-2 h-3.5 w-2/3 rounded-md" />
      </div>
    </div>
    <div v-else-if="variant === 'list'" aria-hidden="true" class="space-y-2">
      <div v-for="n in 3" :key="n" class="glass rounded-[12px] px-4 py-3.5">
        <div class="flex items-center gap-3">
          <div class="skeleton h-4 w-40 max-w-[45%] rounded-md" />
          <div class="skeleton h-5 w-16 rounded-full" />
          <div class="skeleton ml-auto h-3.5 w-24 rounded-md" />
        </div>
        <div class="skeleton mt-2.5 h-3.5 w-3/5 rounded-md" />
        <div class="mt-3 flex gap-2">
          <div class="skeleton h-9 w-24 rounded-[9px]" />
          <div class="skeleton h-9 w-24 rounded-[9px]" />
        </div>
      </div>
    </div>
    <div v-else aria-hidden="true" class="space-y-2">
      <div v-for="n in 3" :key="n" class="glass flex items-center gap-3 rounded-[12px] px-4 py-2.5">
        <div class="skeleton h-9 w-9 shrink-0 rounded-full" />
        <div class="min-w-0 flex-1">
          <div class="skeleton h-4 w-36 max-w-[60%] rounded-md" />
          <div class="skeleton mt-1.5 h-3 w-20 rounded-md" />
        </div>
        <div class="skeleton h-9 w-24 shrink-0 rounded-[9px]" />
      </div>
    </div>
  </div>
</template>
