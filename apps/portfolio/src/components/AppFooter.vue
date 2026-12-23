<script setup lang="ts">
import { assetUrl, content } from '../lib/content'
import SocialLinks from './SocialLinks.vue'
const year = new Date().getFullYear()
</script>
<template>
  <footer class="mt-24 border-t" style="border-color: var(--glass-edge)">
    <div class="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
      <div>
        <div class="flex items-center gap-3">
          <img v-if="content.site.logo" :src="assetUrl(content.site.logo)" alt="" width="48" height="48"
            class="h-12 w-12 rounded-2xl object-cover shadow-lg ring-1 ring-black/10 dark:ring-white/15" />
          <p class="text-2xl font-black">{{ content.site.brandName }}-<span class="gradient-text">{{ content.site.brandSuffix }}</span></p>
        </div>
        <p class="muted mt-2 max-w-sm leading-relaxed">{{ content.site.tagline }}</p>
        <div class="mt-5"><SocialLinks :socials="content.site.socials" /></div>
      </div>
      <nav aria-label="Footer">
        <h2 class="eyebrow">Explore</h2>
        <ul class="mt-4 space-y-2.5 font-semibold">
          <li><RouterLink to="/" class="no-underline hover:underline">Home</RouterLink></li>
          <li><RouterLink to="/work" class="no-underline hover:underline">Work</RouterLink></li>
          <li><RouterLink to="/team" class="no-underline hover:underline">Team</RouterLink></li>
          <li><RouterLink to="/contact" class="no-underline hover:underline">Contact</RouterLink></li>
        </ul>
      </nav>
      <div>
        <h2 class="eyebrow">Get in touch</h2>
        <p class="mt-4"><a :href="`mailto:${content.site.email}`" class="font-semibold">{{ content.site.email }}</a></p>
        <p class="muted mt-2">{{ content.site.location }}</p>
        <p class="muted mt-2">{{ content.site.availability }}</p>
      </div>
    </div>
    <div class="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-5 pb-10 text-sm muted">
      <p>© {{ year }} {{ content.site.brandName }}-{{ content.site.brandSuffix }}. All rights reserved.</p>
      <p>{{ content.site.footerNote }}</p>
    </div>
  </footer>
</template>
