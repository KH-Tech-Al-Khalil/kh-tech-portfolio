<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { content } from '../lib/content'
import SectionHeading from '../components/SectionHeading.vue'
import SocialLinks from '../components/SocialLinks.vue'

const site = content.site
const name = ref(''); const email = ref(''); const message = ref('')
const errors = ref<Record<string, string>>({})
const composed = ref(false)

const mailtoHref = computed(() => {
  const subject = encodeURIComponent(`Project enquiry from ${name.value.trim() || 'your website'}`)
  const body = encodeURIComponent(`Hi KH-TECH,\n\n${message.value.trim()}\n\n— ${name.value.trim()} (${email.value.trim()})`)
  return `mailto:${site.email}?subject=${subject}&body=${body}`
})

function validate(): boolean {
  const e: Record<string, string> = {}
  if (name.value.trim().length < 2) e.name = 'Please enter your name.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) e.email = 'Please enter a valid email address.'
  if (message.value.trim().length < 10) e.message = 'Tell us a little more (at least 10 characters).'
  errors.value = e
  return Object.keys(e).length === 0
}
function submit() {
  composed.value = false
  if (!validate()) return
  composed.value = true
  window.location.href = mailtoHref.value
}
</script>
<template>
  <div class="mx-auto max-w-6xl px-5 pt-14">
    <SectionHeading eyebrow="Contact" title="Let's build something people love" lead="Tell us about your product, timeline and goals. The form opens your email app with everything pre-filled — no account, no backend." />
    <div class="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <div class="space-y-5">
        <section class="glass-card p-7" aria-labelledby="direct-title">
          <h2 id="direct-title" class="text-xl font-extrabold">Direct</h2>
          <p class="mt-4"><span class="muted block text-sm font-bold uppercase tracking-wider">Email</span>
            <a :href="`mailto:${site.email}`" class="inline-flex items-center gap-2 text-lg font-bold"><AppIcon name="mail" :size="18" class="gradient-text" />{{ site.email }}</a></p>
          <p v-if="site.phone" class="mt-4"><span class="muted block text-sm font-bold uppercase tracking-wider">Phone</span>
            <a :href="`tel:${site.phone.replace(/[^+\d]/g, '')}`" class="inline-flex items-center gap-2 text-lg font-bold"><AppIcon name="phone" :size="18" class="gradient-text" />{{ site.phone }}</a></p>
          <p class="mt-4"><span class="muted block text-sm font-bold uppercase tracking-wider">Location</span><span class="inline-flex items-center gap-2"><AppIcon name="map-pin" :size="17" class="gradient-text" />{{ site.location }}</span></p>
          <p class="mt-5 flex items-center gap-2.5 font-bold">
            <span v-if="site.availabilityOpen" class="pulse-dot" aria-hidden="true" />{{ site.availability }}
          </p>
          <div class="mt-6"><SocialLinks :socials="site.socials" /></div>
        </section>
        <section class="glass-card p-7" aria-labelledby="expect-title">
          <h2 id="expect-title" class="text-xl font-extrabold">What happens next?</h2>
          <ol class="muted mt-4 list-decimal space-y-2 pl-5 leading-relaxed">
            <li>We reply with questions, honest scope and a rough timeline.</li>
            <li>A short call to align on goals, budget and fit.</li>
            <li>A written proposal — design, build, or both.</li>
          </ol>
        </section>
      </div>

      <form class="glass-card h-fit p-7 sm:p-9" novalidate @submit.prevent="submit" aria-labelledby="form-title">
        <h2 id="form-title" class="text-2xl font-black">Send a message</h2>
        <div class="mt-6 space-y-5">
          <div>
            <label for="contact-name" class="mb-2 block font-bold">Your name</label>
            <input id="contact-name" v-model="name" class="input" type="text" autocomplete="name" placeholder="Jane Smith"
              :aria-invalid="!!errors.name" :aria-describedby="errors.name ? 'err-name' : undefined" />
            <p v-if="errors.name" id="err-name" class="mt-1.5 text-sm font-semibold text-red-600 dark:text-red-400" role="alert">{{ errors.name }}</p>
          </div>
          <div>
            <label for="contact-email" class="mb-2 block font-bold">Email</label>
            <input id="contact-email" v-model="email" class="input" type="email" autocomplete="email" placeholder="jane@company.com"
              :aria-invalid="!!errors.email" :aria-describedby="errors.email ? 'err-email' : undefined" />
            <p v-if="errors.email" id="err-email" class="mt-1.5 text-sm font-semibold text-red-600 dark:text-red-400" role="alert">{{ errors.email }}</p>
          </div>
          <div>
            <label for="contact-message" class="mb-2 block font-bold">About your project</label>
            <textarea id="contact-message" v-model="message" class="input min-h-40 resize-y" placeholder="What are we designing or building? Timeline, goals, links — anything helps."
              :aria-invalid="!!errors.message" :aria-describedby="errors.message ? 'err-message' : undefined" />
            <p v-if="errors.message" id="err-message" class="mt-1.5 text-sm font-semibold text-red-600 dark:text-red-400" role="alert">{{ errors.message }}</p>
          </div>
        </div>
        <button type="submit" class="btn-primary mt-7 w-full justify-center sm:w-auto">Compose email<AppIcon name="mail" :size="17" /></button>
        <p v-if="composed" class="mt-4 font-semibold text-green-700 dark:text-green-400" role="status">
          Your email app should open with the message ready to send. If it didn't,
          <a :href="mailtoHref" class="underline">tap here</a> or write to {{ site.email }}.
        </p>
        <p class="muted mt-4 text-sm">This opens your own email client addressed to {{ site.email }} — nothing is sent until you press send there.</p>
      </form>
    </div>
  </div>
</template>
