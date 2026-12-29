<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { byOrder } from '@kh-tech/shared'
import { assetUrl, content, trackLabel } from '../lib/content'
import ProjectCard from '../components/ProjectCard.vue'
import TeamCard from '../components/TeamCard.vue'
import ServiceIcon from '../components/ServiceIcon.vue'
import SectionHeading from '../components/SectionHeading.vue'
import LazyImage from '../components/LazyImage.vue'

const site = content.site
const services = computed(() => byOrder(content.services))
const process = computed(() => byOrder(content.process))
const team = computed(() => byOrder(content.team))
const testimonials = computed(() => byOrder(content.testimonials))
const featured = computed(() => {
  const sorted = byOrder(content.projects)
  const picked = sorted.filter((p) => p.featured)
  return (picked.length ? picked : sorted).slice(0, 3)
})
const starCount = (rating: number) => Math.max(0, Math.min(5, Math.round(rating)))
const pad = (n: number) => String(n).padStart(2, '0')
const logoFailed = ref(false)
const failedAvatars = ref<Set<string>>(new Set())
</script>
<template>
  <div class="wrap">
    <!-- Hero: left-aligned editorial composition -->
    <section class="reveal pb-16 pt-14 sm:pt-20 lg:pb-20 lg:pt-24" aria-labelledby="hero-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="eyebrow">{{ site.heroEyebrow }}</p>
        <p v-if="site.availability" class="flex items-center gap-2.5 text-sm font-medium">
          <span v-if="site.availabilityOpen" class="status-dot" aria-hidden="true" />
          {{ site.availability }}
        </p>
      </div>

      <div class="mt-10 grid gap-12 lg:grid-cols-[1fr_17rem] lg:gap-16">
        <div>
          <h1 id="hero-title" class="h-display max-w-3xl">
            {{ site.heroTitleTop }} <span class="accent">{{ site.heroTitleAccent }}</span><br class="hidden sm:block" />
            {{ site.heroTitleBottom }}
          </h1>
          <p class="lead mt-6 max-w-xl">{{ site.heroLead }}</p>
          <div class="mt-9 flex flex-wrap gap-3">
            <RouterLink to="/work" class="btn-primary">See our work<AppIcon name="arrow-right" :size="17" /></RouterLink>
            <RouterLink to="/contact" class="btn-ghost">Start a project</RouterLink>
          </div>
        </div>

        <!-- Studio spec sheet -->
        <aside class="hidden self-end lg:block" aria-label="Studio details">
          <!-- Hero logo: above the fold (desktop aside) and the same URL
               as the header logo, so eager; not the LCP element. -->
          <LazyImage v-if="site.logo && !logoFailed" :src="assetUrl(site.logo)" alt=""
            :width="72" :height="72" loading="eager"
            class="h-[4.5rem] w-[4.5rem] rounded-[14px] border" @error="logoFailed = true" />
          <dl class="mt-6 space-y-4 border-t pt-5 text-sm">
            <div v-if="site.tagline">
              <dt class="meta-label">Focus</dt>
              <dd class="mt-1 font-medium">{{ site.tagline }}</dd>
            </div>
            <div v-if="site.location">
              <dt class="meta-label">Based in</dt>
              <dd class="mt-1 font-medium">{{ site.location }}</dd>
            </div>
            <div v-if="site.email">
              <dt class="meta-label">Contact</dt>
              <dd v-if="site.email" class="mt-1"><a :href="`mailto:${site.email}`" class="text-link break-all">{{ site.email }}</a></dd>
            </div>
          </dl>
        </aside>
      </div>

      <!-- Stats: divided row, tabular numbers -->
      <dl v-if="site.stats.length" class="mt-16 grid grid-cols-2 border-t lg:grid-cols-4">
        <div v-for="(stat, i) in site.stats" :key="stat.label"
          class="flex flex-col border-b py-6 pr-6 lg:border-b-0"
          :class="i > 0 ? 'lg:border-l lg:pl-6' : ''">
          <dt class="muted order-2 mt-1.5 text-sm">{{ stat.label }}</dt>
          <dd class="tabular order-1 font-display text-3xl font-semibold tracking-tight">{{ stat.value }}</dd>
        </div>
      </dl>
    </section>

    <!-- Marquee: bordered strip -->
    <div v-if="site.marquee.length" class="marquee py-3.5" role="region" aria-label="Capabilities">
      <div class="marquee-track">
        <span v-for="(item, i) in [...site.marquee, ...site.marquee]" :key="i" class="marquee-item"
          :aria-hidden="i >= site.marquee.length">
          {{ item }}<span class="marquee-sep" aria-hidden="true" />
        </span>
      </div>
    </div>

    <!-- Clients (dashboard-managed; hidden when the list is empty) -->
    <section v-if="site.clients.length" class="border-b py-10" aria-labelledby="clients-title">
      <h2 id="clients-title" class="meta-label">Clients</h2>
      <ul class="mt-4 flex flex-wrap items-center gap-x-10 gap-y-3">
        <li v-for="client in site.clients" :key="client"
          class="font-display text-lg font-semibold tracking-tight" style="color: var(--muted)">{{ client }}</li>
      </ul>
    </section>

    <!-- Services -->
    <section v-if="services.length" class="py-20 sm:py-24" aria-labelledby="services-title">
      <SectionHeading index="01" id="services-title" eyebrow="What we do" title="Design and code, one team"
        lead="No hand-off gap: the people who design your product are the people who build it." />
      <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <article v-for="(service, i) in services" :key="service.id" class="card card-hover p-6 sm:p-7">
          <div class="flex items-start justify-between">
            <div class="icon-box"><ServiceIcon :name="service.icon" /></div>
            <span class="tabular muted font-display text-sm" aria-hidden="true">{{ pad(i + 1) }}</span>
          </div>
          <p class="accent mt-6 text-[0.8125rem] font-semibold uppercase tracking-[0.1em]">{{ trackLabel[service.track] }}</p>
          <h3 class="mt-1.5 text-xl font-semibold">{{ service.title }}</h3>
          <p class="muted mt-2">{{ service.description }}</p>
          <ul v-if="service.points.length" class="mt-5 space-y-2 border-t pt-4 text-[0.9375rem]">
            <li v-for="point in service.points" :key="point" class="flex items-start gap-2.5">
              <AppIcon name="check" :size="16" class="accent-2 mt-1" />{{ point }}
            </li>
          </ul>
        </article>
      </div>
    </section>

    <!-- Featured work (hidden until real projects are published) -->
    <section v-if="featured.length" class="border-t py-20 sm:py-24" aria-labelledby="featured-title">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <SectionHeading index="02" id="featured-title" eyebrow="Selected work" title="Featured projects" />
        <RouterLink to="/work" class="btn-ghost btn-sm mt-1">All projects<AppIcon name="arrow-right" :size="16" /></RouterLink>
      </div>
      <div class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <ProjectCard v-for="project in featured" :key="project.id" :project="project" />
      </div>
    </section>

    <!-- Process: numbered steps on a connecting line -->
    <section v-if="process.length" class="border-t py-20 sm:py-24" aria-labelledby="process-title">
      <SectionHeading index="03" id="process-title" eyebrow="How we work" title="From idea to shipped product" />
      <ol class="grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        <li v-for="(step, i) in process" :key="step.id">
          <div class="flex items-center gap-3" aria-hidden="true">
            <span class="tabular accent font-display text-lg font-semibold">{{ step.number }}</span>
            <span class="h-px flex-1" :style="{ background: i === process.length - 1 ? 'transparent' : 'var(--border-strong)' }" />
            <span class="h-[7px] w-[7px] flex-none rotate-45" :style="{ background: 'var(--accent-2)' }" />
          </div>
          <h3 class="mt-5 text-lg font-semibold">{{ step.title }}</h3>
          <p class="muted mt-2">{{ step.description }}</p>
          <p class="muted mt-4 flex items-center gap-1.5 text-sm font-medium">
            <AppIcon name="clock" :size="14" />{{ step.duration }}
          </p>
        </li>
      </ol>
    </section>

    <!-- Team preview (hidden until team members are published) -->
    <section v-if="team.length" class="border-t py-20 sm:py-24" aria-labelledby="team-title">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <SectionHeading index="04" id="team-title" eyebrow="The studio" title="Meet KH-TECH"
          lead="UI/UX design, web and mobile front-end — one team, senior by default." />
        <RouterLink to="/team" class="btn-ghost btn-sm mt-1">Full team<AppIcon name="arrow-right" :size="16" /></RouterLink>
      </div>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="member in team" :key="member.id" :member="member" />
      </div>
    </section>

    <!-- Testimonials -->
    <section v-if="testimonials.length" class="border-t py-20 sm:py-24" aria-labelledby="testimonials-title">
      <SectionHeading index="05" id="testimonials-title" eyebrow="Kind words" title="What clients say" />
      <div class="grid gap-5 md:grid-cols-2">
        <figure v-for="t in testimonials" :key="t.id" class="card card-hover p-6 sm:p-7">
          <span class="block h-[3px] w-10" :style="{ background: 'var(--accent-2)' }" aria-hidden="true" />
          <p v-if="t.rating" class="mt-5 flex gap-0.5 text-amber-500" role="img" :aria-label="`Rated ${t.rating} out of 5`">
            <AppIcon v-for="n in 5" :key="n" name="star" :size="16" :filled="n <= starCount(t.rating)" :class="n <= starCount(t.rating) ? '' : 'opacity-30'" />
          </p>
          <blockquote class="mt-3 text-lg leading-relaxed">“{{ t.quote }}”</blockquote>
          <figcaption class="mt-6 flex items-center gap-3 border-t pt-5">
            <LazyImage v-if="t.avatar && !failedAvatars.has(t.id)" :src="assetUrl(t.avatar)" :alt="`Portrait of ${t.name}`"
              :width="44" :height="44" class="h-11 w-11 flex-none rounded-[10px] border"
              @error="failedAvatars.add(t.id)" />
            <span>
              <strong class="block font-semibold">{{ t.name }}</strong>
              <span class="muted text-sm">{{ t.role }}<template v-if="t.company">, {{ t.company }}</template></span>
            </span>
          </figcaption>
        </figure>
      </div>
    </section>

    <!-- Contact CTA -->
    <section class="border-t py-20 sm:py-24" aria-labelledby="cta-title">
      <div class="cta-panel p-8 sm:p-12 lg:p-14">
        <p class="eyebrow">Have a product in mind?</p>
        <div class="mt-5 grid items-end gap-8 lg:grid-cols-[1fr_auto]">
          <div>
            <h2 id="cta-title" class="h-section max-w-xl">
              Let's design it, <span class="accent-on-dark">then build it.</span>
            </h2>
            <p class="muted mt-4 max-w-xl text-lg"><template v-if="site.availability">{{ site.availability }}. </template>Tell us about your project — we reply with honest scope and timeline.</p>
          </div>
          <div class="flex flex-wrap gap-3">
            <RouterLink to="/contact" class="btn-primary">Start a conversation<AppIcon name="arrow-right" :size="17" /></RouterLink>
            <RouterLink to="/work" class="btn-ghost-dark">See our work</RouterLink>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
