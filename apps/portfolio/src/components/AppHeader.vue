<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import LazyImage from './LazyImage.vue'
import { useRoute } from 'vue-router'
import { assetUrl, content } from '../lib/content'
import { theme, toggleTheme } from '../lib/theme'
const open = ref(false)
const logoFailed = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => { open.value = false })
const links = [
  { to: '/', label: 'Home' }, { to: '/work', label: 'Work' },
  { to: '/team', label: 'Team' }, { to: '/contact', label: 'Contact' },
]
</script>
<template>
  <header class="site-header sticky top-0 z-40">
    <div class="wrap flex h-16 items-center justify-between gap-4">
      <RouterLink to="/" class="flex items-center gap-2.5 no-underline" :aria-label="`${content.site.brandName}-${content.site.brandSuffix} home`">
        <!-- Header logo: above the fold on every route, so eager (the
             hero H1 / project cover is the LCP candidate, not this). -->
        <LazyImage v-if="content.site.logo && !logoFailed" :src="assetUrl(content.site.logo)" alt=""
          :width="36" :height="36" loading="eager"
          class="h-9 w-9 flex-none rounded-[9px] border" @error="logoFailed = true" />
        <span v-else aria-hidden="true" class="flex h-9 w-9 items-center justify-center rounded-[9px] font-display text-sm font-bold text-white"
          style="background: var(--accent-solid)">{{ content.site.brandName }}</span>
        <span class="font-display text-[1.0625rem] font-semibold tracking-tight">{{ content.site.brandName }}-<span class="accent">{{ content.site.brandSuffix }}</span></span>
      </RouterLink>
      <nav class="hidden items-center md:flex" aria-label="Primary">
        <RouterLink v-for="l in links" :key="l.to" :to="l.to"
          class="nav-link" active-class="is-active">{{ l.label }}</RouterLink>
      </nav>
      <div class="flex items-center gap-2">
        <RouterLink to="/contact" class="btn-primary btn-sm mr-1 hidden lg:inline-flex">Start a project</RouterLink>
        <button type="button" class="icon-btn" @click="toggleTheme"
          :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'" :aria-pressed="theme === 'dark'">
          <AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" :size="18" />
        </button>
        <button type="button" class="icon-btn md:hidden" @click="open = !open"
          :aria-expanded="open" aria-controls="mobile-nav" aria-label="Toggle navigation menu">
          <AppIcon :name="open ? 'x' : 'menu'" :size="18" />
        </button>
      </div>
    </div>
    <nav v-if="open" id="mobile-nav" class="border-t md:hidden" aria-label="Mobile"
      style="background: var(--surface)">
      <ul class="wrap py-2">
        <li v-for="l in links" :key="l.to" class="border-b last:border-b-0">
          <RouterLink :to="l.to" class="block py-3 font-medium no-underline" active-class="accent">{{ l.label }}</RouterLink>
        </li>
      </ul>
    </nav>
  </header>
</template>
