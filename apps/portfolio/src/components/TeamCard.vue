<script setup lang="ts">
import { ref } from 'vue'
import type { TeamMember } from '@kh-tech/shared'
import AppIcon from './AppIcon.vue'
import { assetUrl, hasSocials, trackLabel } from '../lib/content'
import SocialLinks from './SocialLinks.vue'
import LazyImage from './LazyImage.vue'
withDefaults(defineProps<{ member: TeamMember; detailed?: boolean }>(), { detailed: false })
const photoFailed = ref(false)
</script>
<template>
  <article class="card card-hover p-6 sm:p-7">
    <div class="flex items-start gap-5">
      <LazyImage v-if="member.photo && !photoFailed" :src="assetUrl(member.photo)" :alt="`Portrait of ${member.name}`"
        :width="80" :height="80" class="h-20 w-20 flex-none rounded-[10px] border"
        @error="photoFailed = true" />
      <div v-else aria-hidden="true"
        class="initials-avatar flex h-20 w-20 flex-none items-center justify-center rounded-[10px] border font-display text-2xl font-semibold"
        :style="{ '--member-hue': member.hue }">
        {{ member.initials }}
      </div>
      <div class="min-w-0">
        <span class="chip"><AppIcon :name="member.track === 'design' ? 'pen-tool' : 'code'" :size="13" />{{ trackLabel[member.track] }}</span>
        <h3 class="mt-2.5 text-2xl font-semibold">{{ member.name }}</h3>
        <p class="accent mt-0.5 font-semibold">{{ member.role }}</p>
        <p v-if="member.location" class="muted mt-1 flex items-center gap-1.5 text-sm"><AppIcon name="map-pin" :size="14" />{{ member.location }}</p>
      </div>
    </div>
    <p v-if="member.bio" class="muted mt-5">{{ member.bio }}</p>
    <ul v-if="member.skills.length" class="mt-5 flex flex-wrap gap-1.5" :aria-label="`${member.name} skills`">
      <li v-for="skill in member.skills" :key="skill" class="chip">{{ skill }}</li>
    </ul>
    <div v-if="detailed && hasSocials(member.socials)" class="mt-5 border-t pt-5"><SocialLinks :socials="member.socials" :label="`${member.name} social links`" /></div>
  </article>
</template>
