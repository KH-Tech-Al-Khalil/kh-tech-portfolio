<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { byOrder } from '@kh-tech/shared'
import { assetUrl, content, trackLabel } from '../lib/content'
import ProjectCard from '../components/ProjectCard.vue'
import TeamCard from '../components/TeamCard.vue'
import ServiceIcon from '../components/ServiceIcon.vue'
import SectionHeading from '../components/SectionHeading.vue'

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
</script>
<template>
  <div class="mx-auto max-w-6xl px-5">
    <!-- Hero -->
    <section class="reveal pb-16 pt-16 text-center sm:pt-24" aria-labelledby="hero-title">
      <p v-if="site.availability" class="glass-card mx-auto mb-7 inline-flex items-center gap-2.5 !rounded-full px-5 py-2.5 text-sm font-bold">
        <span v-if="site.availabilityOpen" class="pulse-dot" aria-hidden="true" />
        {{ site.availability }}
      </p>
      <p class="eyebrow">{{ site.heroEyebrow }}</p>
      <h1 id="hero-title" class="mx-auto mt-4 max-w-4xl text-4xl font-black leading-[1.08] tracking-tight sm:text-6xl">
        {{ site.heroTitleTop }} <span class="gradient-text">{{ site.heroTitleAccent }}</span><br class="hidden sm:block" />
        {{ site.heroTitleBottom }}
      </h1>
      <p class="muted mx-auto mt-6 max-w-2xl text-lg leading-relaxed">{{ site.heroLead }}</p>
      <div class="mt-9 flex flex-wrap justify-center gap-3">
        <RouterLink to="/work" class="btn-primary">See our work<AppIcon name="arrow-right" :size="17" /></RouterLink>
        <RouterLink to="/contact" class="btn-ghost">Start a project</RouterLink>
      </div>
      <dl v-if="site.stats.length" class="mt-14 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div v-for="stat in site.stats" :key="stat.label" class="glass-card glass-hover p-6">
          <dt class="order-2 muted mt-1 text-sm font-semibold">{{ stat.label }}</dt>
          <dd class="gradient-text text-3xl font-black">{{ stat.value }}</dd>
        </div>
      </dl>
    </section>

    <!-- Marquee -->
    <div v-if="site.marquee.length" class="marquee glass-card !rounded-full py-4" aria-label="Capabilities">
      <div class="marquee-track px-6">
        <span v-for="(item, i) in [...site.marquee, ...site.marquee]" :key="i" class="flex items-center gap-11 whitespace-nowrap font-extrabold" :aria-hidden="i >= site.marquee.length">
          {{ item }} <AppIcon name="sparkles" :size="16" class="gradient-text" />
        </span>
      </div>
    </div>

    <!-- Services -->
    <section v-if="services.length" class="pt-24" aria-labelledby="services-title">
      <SectionHeading eyebrow="What we do" title="Design and code, one team" lead="No hand-off gap: the people who design your product are the people who build it." />
      <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <article v-for="service in services" :key="service.id" class="glass-card glass-hover p-7">
          <div class="flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-lg"
            style="background: linear-gradient(135deg, hsl(var(--accent-hue) 85% 55%), hsl(calc(var(--accent-hue) + 65) 88% 45%))">
            <ServiceIcon :name="service.icon" />
          </div>
          <p class="eyebrow mt-5 !text-[0.68rem]">{{ trackLabel[service.track] }}</p>
          <h3 class="mt-1 text-xl font-extrabold">{{ service.title }}</h3>
          <p class="muted mt-2 leading-relaxed">{{ service.description }}</p>
          <ul class="mt-4 space-y-1.5 text-sm font-medium">
            <li v-for="point in service.points" :key="point" class="flex items-start gap-2"><AppIcon name="check" :size="16" class="mt-0.5 gradient-text" />{{ point }}</li>
          </ul>
        </article>
      </div>
    </section>

    <!-- Featured work (hidden until real projects are published) -->
    <section v-if="featured.length" class="pt-24" aria-labelledby="featured-title">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading eyebrow="Selected work" title="Featured projects" />
        <RouterLink to="/work" class="btn-ghost mb-10">All projects<AppIcon name="arrow-right" :size="16" /></RouterLink>
      </div>
      <div class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <ProjectCard v-for="project in featured" :key="project.id" :project="project" />
      </div>
    </section>

    <!-- Process -->
    <section v-if="process.length" class="pt-24" aria-labelledby="process-title">
      <SectionHeading eyebrow="How we work" title="From idea to shipped product" />
      <ol class="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <li v-for="step in process" :key="step.id" class="glass-card glass-hover p-7">
          <p class="gradient-text text-4xl font-black">{{ step.number }}</p>
          <h3 class="mt-3 text-lg font-extrabold">{{ step.title }}</h3>
          <p class="muted mt-2 leading-relaxed">{{ step.description }}</p>
          <p class="chip mt-4"><AppIcon name="clock" :size="13" />{{ step.duration }}</p>
        </li>
      </ol>
    </section>

    <!-- Team preview (hidden until team members are published) -->
    <section v-if="team.length" class="pt-24" aria-labelledby="team-title">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading eyebrow="The studio" title="Meet KH-TECH" lead="A designer and a front-end developer — small on purpose, senior by default." />
        <RouterLink to="/team" class="btn-ghost mb-10">Full team<AppIcon name="arrow-right" :size="16" /></RouterLink>
      </div>
      <div class="grid gap-5 md:grid-cols-2">
        <TeamCard v-for="member in team" :key="member.id" :member="member" />
      </div>
    </section>

    <!-- Testimonials -->
    <section v-if="testimonials.length" class="pt-24" aria-labelledby="testimonials-title">
      <SectionHeading eyebrow="Kind words" title="What clients say" />
      <div class="grid gap-5 md:grid-cols-2">
        <figure v-for="t in testimonials" :key="t.id" class="glass-card glass-hover p-7">
          <p v-if="t.rating" class="flex gap-0.5 text-amber-500" role="img" :aria-label="`Rated ${t.rating} out of 5`"><AppIcon v-for="n in 5" :key="n" name="star" :size="17" :filled="n <= starCount(t.rating)" :class="n <= starCount(t.rating) ? '' : 'opacity-30'" /></p>
          <blockquote class="mt-3 text-lg leading-relaxed">“{{ t.quote }}”</blockquote>
          <figcaption class="mt-5 flex items-center gap-3">
            <img v-if="t.avatar" :src="assetUrl(t.avatar)" :alt="`Portrait of ${t.name}`" class="h-11 w-11 rounded-full object-cover" />
            <span><strong class="block">{{ t.name }}</strong><span class="muted text-sm">{{ t.role }}<template v-if="t.company">, {{ t.company }}</template></span></span>
          </figcaption>
        </figure>
      </div>
    </section>

    <!-- Contact CTA -->
    <section class="pt-24" aria-labelledby="cta-title">
      <div class="glass-card overflow-hidden p-10 text-center sm:p-14">
        <p class="eyebrow">Have a product in mind?</p>
        <h2 id="cta-title" class="mx-auto mt-3 max-w-2xl text-3xl font-black tracking-tight sm:text-4xl">
          Let's design it, <span class="gradient-text">then build it.</span>
        </h2>
        <p class="muted mx-auto mt-4 max-w-xl text-lg">{{ site.availability }}. Tell us about your project — we reply with honest scope and timeline.</p>
        <RouterLink to="/contact" class="btn-primary mt-8">Start a conversation<AppIcon name="arrow-right" :size="17" /></RouterLink>
      </div>
    </section>
  </div>
</template>
