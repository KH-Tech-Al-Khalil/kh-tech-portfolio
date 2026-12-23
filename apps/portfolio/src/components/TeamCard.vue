<script setup lang="ts">
import type { TeamMember } from '@kh-tech/shared'
import AppIcon from './AppIcon.vue'
import { assetUrl, trackLabel } from '../lib/content'
import SocialLinks from './SocialLinks.vue'
withDefaults(defineProps<{ member: TeamMember; detailed?: boolean }>(), { detailed: false })
</script>
<template>
  <article class="glass-card glass-hover p-7">
    <div class="flex items-start gap-5">
      <img v-if="member.photo" :src="assetUrl(member.photo)" :alt="`Portrait of ${member.name}`" class="h-20 w-20 flex-none rounded-3xl object-cover shadow-lg" />
      <div v-else aria-hidden="true" class="flex h-20 w-20 flex-none items-center justify-center rounded-3xl text-2xl font-black text-white shadow-lg"
        :style="{ background: `linear-gradient(135deg, hsl(${member.hue} 85% 55%), hsl(${member.hue + 60} 88% 45%))` }">
        {{ member.initials }}
      </div>
      <div class="min-w-0">
        <span class="chip"><AppIcon :name="member.track === 'design' ? 'pen-tool' : 'code'" :size="13" />{{ trackLabel[member.track] }}</span>
        <h3 class="mt-2 text-2xl font-extrabold">{{ member.name }}</h3>
        <p class="font-semibold gradient-text">{{ member.role }}</p>
        <p class="muted mt-1 flex items-center gap-1.5 text-sm"><AppIcon name="map-pin" :size="14" />{{ member.location }}</p>
      </div>
    </div>
    <p class="muted mt-5 leading-relaxed">{{ member.bio }}</p>
    <ul class="mt-5 flex flex-wrap gap-2" :aria-label="`${member.name} skills`">
      <li v-for="skill in member.skills" :key="skill" class="chip">{{ skill }}</li>
    </ul>
    <div v-if="detailed" class="mt-5"><SocialLinks :socials="member.socials" :label="`${member.name} social links`" /></div>
  </article>
</template>
