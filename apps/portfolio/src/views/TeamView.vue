<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { byOrder } from '@kh-tech/shared'
import { content } from '../lib/content'
import TeamCard from '../components/TeamCard.vue'
import SectionHeading from '../components/SectionHeading.vue'
const design = computed(() => byOrder(content.team).filter((m) => m.track === 'design'))
const frontend = computed(() => byOrder(content.team).filter((m) => m.track === 'frontend'))
const both = computed(() => byOrder(content.team).filter((m) => m.track === 'both'))
</script>
<template>
  <div class="wrap pb-4 pt-14 sm:pt-20">
    <SectionHeading index="01" eyebrow="The studio" title="Meet the team"
      lead="One team, one workflow: UI/UX design, web and mobile front-end under the same roof, from Hama and Homs to clients worldwide." />

    <section v-if="frontend.length" aria-labelledby="frontend-title">
      <h2 id="frontend-title" class="eyebrow mb-6"><AppIcon name="code" :size="15" />Front-End</h2>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="m in frontend" :key="m.id" :member="m" detailed />
      </div>
    </section>

    <section v-if="design.length" aria-labelledby="design-title" class="mt-14">
      <h2 id="design-title" class="eyebrow mb-6"><AppIcon name="pen-tool" :size="15" />Design</h2>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="m in design" :key="m.id" :member="m" detailed />
      </div>
    </section>

    <section v-if="both.length" aria-labelledby="both-title" class="mt-14">
      <h2 id="both-title" class="eyebrow mb-6"><AppIcon name="layers" :size="15" />Design + Code</h2>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="m in both" :key="m.id" :member="m" detailed />
      </div>
    </section>

    <div v-if="!content.team.length" class="card px-6 py-14 sm:px-12">
      <div class="icon-box"><AppIcon name="users" :size="24" :stroke-width="1.8" /></div>
      <h2 class="mt-6 text-2xl font-semibold sm:text-3xl">Team profiles coming soon</h2>
      <p class="muted mt-3 max-w-xl">We are putting the finishing touches on our team page. Until then, our services and process show exactly how we work.</p>
      <RouterLink to="/" class="btn-ghost mt-8">Explore our services</RouterLink>
    </div>

    <section class="cta-panel mt-20 p-8 sm:p-12" aria-labelledby="team-cta">
      <p class="eyebrow">Work with us</p>
      <div class="mt-5 grid items-end gap-8 lg:grid-cols-[1fr_auto]">
        <div>
          <h2 id="team-cta" class="h-section max-w-xl">{{ content.team.length ? 'Want this team on your product?' : 'Want to work with us?' }}</h2>
          <p v-if="content.site.availability || content.site.location" class="muted mt-4 max-w-xl text-lg">{{ [content.site.availability, content.site.location].filter(Boolean).join(' — ') }}.</p>
        </div>
        <RouterLink to="/contact" class="btn-primary">Contact us<AppIcon name="arrow-right" :size="17" /></RouterLink>
      </div>
    </section>
  </div>
</template>
