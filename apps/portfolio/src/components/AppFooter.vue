<script setup lang="ts">
import { ref } from 'vue'
import { assetUrl, content, hasSocials } from '../lib/content'
import SocialLinks from './SocialLinks.vue'
import LazyImage from './LazyImage.vue'
const year = new Date().getFullYear()
const logoFailed = ref(false)
</script>
<template>
  <footer class="mt-24 border-t" style="background: var(--surface)">
    <div class="wrap grid gap-12 py-16 md:grid-cols-[1.5fr_1fr_1fr]">
      <div>
        <div class="flex items-center gap-2.5">
          <LazyImage v-if="content.site.logo && !logoFailed" :src="assetUrl(content.site.logo)" alt=""
            :width="40" :height="40" class="h-10 w-10 flex-none rounded-[10px] border"
            @error="logoFailed = true" />
          <p class="font-display text-xl font-semibold tracking-tight">{{ content.site.brandName }}-<span class="accent">{{ content.site.brandSuffix }}</span></p>
        </div>
        <p v-if="content.site.tagline" class="muted mt-4 max-w-sm">{{ content.site.tagline }}</p>
        <div v-if="hasSocials(content.site.socials)" class="mt-6"><SocialLinks :socials="content.site.socials" /></div>
      </div>
      <nav aria-label="Footer">
        <h2 class="meta-label">Explore</h2>
        <ul class="mt-4 space-y-2.5">
          <li><RouterLink to="/" class="footer-link">Home</RouterLink></li>
          <li><RouterLink to="/work" class="footer-link">Work</RouterLink></li>
          <li><RouterLink to="/team" class="footer-link">Team</RouterLink></li>
          <li><RouterLink to="/contact" class="footer-link">Contact</RouterLink></li>
        </ul>
      </nav>
      <div>
        <h2 class="meta-label">Get in touch</h2>
        <p v-if="content.site.email" class="mt-4"><a :href="`mailto:${content.site.email}`" class="text-link">{{ content.site.email }}</a></p>
        <p v-if="content.site.location" class="muted mt-2.5 text-[0.9375rem]">{{ content.site.location }}</p>
        <p v-if="content.site.availability" class="mt-2.5 flex items-center gap-2.5 text-[0.9375rem] font-medium">
          <span v-if="content.site.availabilityOpen" class="status-dot" aria-hidden="true" />
          {{ content.site.availability }}
        </p>
      </div>
    </div>
    <div class="border-t">
      <div class="wrap flex flex-wrap justify-between gap-2 py-6 text-sm muted">
        <p>© {{ year }} {{ content.site.brandName }}-{{ content.site.brandSuffix }}. All rights reserved.</p>
        <p v-if="content.site.footerNote">{{ content.site.footerNote }}</p>
      </div>
    </div>
  </footer>
</template>
