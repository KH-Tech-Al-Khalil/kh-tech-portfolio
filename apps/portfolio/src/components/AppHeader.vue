<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { useRoute } from 'vue-router'
import { assetUrl, content } from '../lib/content'
import { theme, toggleTheme } from '../lib/theme'
const open = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => { open.value = false })
const links = [
  { to: '/', label: 'Home' }, { to: '/work', label: 'Work' },
  { to: '/team', label: 'Team' }, { to: '/contact', label: 'Contact' },
]
</script>
<template>
  <header class="glass-bar sticky top-0 z-40">
    <div class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
      <RouterLink to="/" class="flex items-center gap-3 no-underline" :aria-label="`${content.site.brandName}-${content.site.brandSuffix} home`">
        <img v-if="content.site.logo" :src="assetUrl(content.site.logo)" alt="" width="44" height="44"
          class="h-11 w-11 rounded-2xl object-cover shadow-lg ring-1 ring-black/10 dark:ring-white/15" />
        <span v-else aria-hidden="true" class="flex h-11 w-11 items-center justify-center rounded-2xl font-black text-white shadow-lg"
          style="background: linear-gradient(135deg, hsl(var(--accent-hue) 85% 55%), hsl(calc(var(--accent-hue) + 65) 88% 45%))">{{ content.site.brandName }}</span>
        <span class="text-lg font-black tracking-tight">{{ content.site.brandName }}-<span class="gradient-text">{{ content.site.brandSuffix }}</span></span>
      </RouterLink>
      <nav class="hidden items-center gap-1 md:flex" aria-label="Primary">
        <RouterLink v-for="l in links" :key="l.to" :to="l.to"
          class="rounded-full px-4 py-2 font-semibold no-underline opacity-80 transition hover:opacity-100"
          active-class="!opacity-100 gradient-text" exact-active-class="!opacity-100 gradient-text">{{ l.label }}</RouterLink>
      </nav>
      <div class="flex items-center gap-2">
        <button type="button" class="chip chip-btn !px-3.5 !py-2.5 text-base" @click="toggleTheme"
          :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'" :aria-pressed="theme === 'dark'">
          <AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" :size="19" />
        </button>
        <button type="button" class="chip chip-btn !px-3.5 !py-2.5 text-base md:hidden" @click="open = !open"
          :aria-expanded="open" aria-controls="mobile-nav" aria-label="Toggle navigation menu">
          <AppIcon :name="open ? 'x' : 'menu'" :size="19" />
        </button>
      </div>
    </div>
    <nav v-if="open" id="mobile-nav" class="mx-auto max-w-6xl px-5 pb-4 md:hidden" aria-label="Mobile">
      <ul class="glass-card space-y-1 p-3">
        <li v-for="l in links" :key="l.to">
          <RouterLink :to="l.to" class="block rounded-xl px-4 py-3 font-bold no-underline" active-class="gradient-text">{{ l.label }}</RouterLink>
        </li>
      </ul>
    </nav>
  </header>
</template>
