<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { byOrder } from '@kh-tech/shared'
import { content } from '../lib/content'
import TeamCard from '../components/TeamCard.vue'
import SectionHeading from '../components/SectionHeading.vue'
const design = computed(() => byOrder(content.team).filter((m) => m.track === 'design'))
const frontend = computed(() => byOrder(content.team).filter((m) => m.track === 'frontend'))
</script>
<template>
  <div class="mx-auto max-w-6xl px-5 pt-14">
    <SectionHeading eyebrow="The studio" title="Meet the team" lead="Two specialists, one workflow: design and front-end under the same roof, from Hama and Homs to clients worldwide." />
    <section v-if="frontend.length" aria-labelledby="frontend-title" class="mt-4">
      <h2 id="frontend-title" class="eyebrow mb-5 flex items-center gap-2"><AppIcon name="code" :size="16" />Front-End</h2>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="m in frontend" :key="m.id" :member="m" detailed />
      </div>
    </section>
    <section v-if="design.length" aria-labelledby="design-title" class="mt-12">
      <h2 id="design-title" class="eyebrow mb-5 flex items-center gap-2"><AppIcon name="pen-tool" :size="16" />Design</h2>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="m in design" :key="m.id" :member="m" detailed />
      </div>
    </section>
    <section class="glass-card mt-14 p-10 text-center" aria-labelledby="team-cta">
      <h2 id="team-cta" class="text-2xl font-black">Want this team on your product?</h2>
      <p class="muted mx-auto mt-2 max-w-lg">{{ content.site.availability }} — {{ content.site.location }}.</p>
      <RouterLink to="/contact" class="btn-primary mt-6">Contact us<AppIcon name="arrow-right" :size="17" /></RouterLink>
    </section>
  </div>
</template>
