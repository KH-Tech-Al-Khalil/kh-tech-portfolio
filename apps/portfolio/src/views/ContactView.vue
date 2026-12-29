<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { brand, content, hasSocials } from '../lib/content'
import SectionHeading from '../components/SectionHeading.vue'
import SocialLinks from '../components/SocialLinks.vue'

const site = content.site
const name = ref(''); const email = ref(''); const message = ref('')
const errors = ref<Record<string, string>>({})
const composed = ref(false)

const mailtoHref = computed(() => {
  const subject = encodeURIComponent(`Project enquiry from ${name.value.trim() || 'your website'}`)
  const body = encodeURIComponent(`Hi ${brand},\n\n${message.value.trim()}\n\n— ${name.value.trim()} (${email.value.trim()})`)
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
  if (!validate()) {
    // Move focus to the first invalid field so keyboard/screen-reader
    // users land on the problem instead of hunting for it.
    const first = ['name', 'email', 'message'].find((f) => errors.value[f])
    if (first) document.getElementById(`contact-${first}`)?.focus()
    return
  }
  composed.value = true
  window.location.href = mailtoHref.value
}
function clearError(field: string) {
  if (errors.value[field]) {
    const next = { ...errors.value }
    delete next[field]
    errors.value = next
  }
}
</script>
<template>
  <div class="wrap pb-4 pt-14 sm:pt-20">
    <SectionHeading index="01" eyebrow="Contact" title="Let's build something people love"
      lead="Tell us about your product, timeline and goals. The form opens your email app with everything pre-filled — no account, no backend." />
    <div class="grid items-start gap-5 lg:grid-cols-[1fr_1.4fr]">
      <div class="space-y-5">
        <section class="card p-6 sm:p-7" aria-labelledby="direct-title">
          <h2 id="direct-title" class="text-xl font-semibold">Direct</h2>
          <dl class="mt-2">
            <div v-if="site.email" class="border-b py-4">
              <dt class="meta-label">Email</dt>
              <dd class="mt-1.5">
                <a :href="`mailto:${site.email}`" class="inline-flex items-center gap-2 break-all font-semibold no-underline hover:underline hover:underline-offset-4">
                  <AppIcon name="mail" :size="17" class="accent" />{{ site.email }}
                </a>
              </dd>
            </div>
            <div v-if="site.phone" class="border-b py-4">
              <dt class="meta-label">Phone</dt>
              <dd class="mt-1.5">
                <a :href="`tel:${site.phone.replace(/[^+\d]/g, '')}`" class="inline-flex items-center gap-2 font-semibold no-underline hover:underline hover:underline-offset-4">
                  <AppIcon name="phone" :size="17" class="accent" />{{ site.phone }}
                </a>
              </dd>
            </div>
            <div v-if="site.location" class="border-b py-4">
              <dt class="meta-label">Location</dt>
              <dd class="mt-1.5 inline-flex items-start gap-2">
                <AppIcon name="map-pin" :size="17" class="accent mt-1" />{{ site.location }}
              </dd>
            </div>
            <div v-if="site.availability" class="py-4">
              <dt class="meta-label">Availability</dt>
              <dd class="mt-1.5 flex items-center gap-2.5 font-medium">
                <span v-if="site.availabilityOpen" class="status-dot" aria-hidden="true" />{{ site.availability }}
              </dd>
            </div>
          </dl>
          <div v-if="hasSocials(site.socials)" class="border-t pt-5"><SocialLinks :socials="site.socials" /></div>
        </section>

        <section class="card p-6 sm:p-7" aria-labelledby="expect-title">
          <h2 id="expect-title" class="text-xl font-semibold">What happens next?</h2>
          <ol class="mt-5 space-y-4">
            <li class="flex gap-4">
              <span class="tabular accent font-display font-semibold" aria-hidden="true">01</span>
              <span class="muted">We reply with questions, honest scope and a rough timeline.</span>
            </li>
            <li class="flex gap-4">
              <span class="tabular accent font-display font-semibold" aria-hidden="true">02</span>
              <span class="muted">A short call to align on goals, budget and fit.</span>
            </li>
            <li class="flex gap-4">
              <span class="tabular accent font-display font-semibold" aria-hidden="true">03</span>
              <span class="muted">A written proposal — design, build, or both.</span>
            </li>
          </ol>
        </section>
      </div>

      <form v-if="site.email" class="card p-6 sm:p-8" novalidate @submit.prevent="submit" aria-labelledby="form-title">
        <h2 id="form-title" class="text-2xl font-semibold">Send a message</h2>
        <p class="muted mt-2 text-[0.9375rem]">A few lines about the product, timeline and budget range is plenty to start.</p>
        <div class="mt-7 space-y-5">
          <div>
            <label for="contact-name" class="field-label">Your name</label>
            <input id="contact-name" v-model="name" @input="clearError('name')" class="input" type="text" autocomplete="name" placeholder="Jane Smith"
              :aria-invalid="!!errors.name" :aria-describedby="errors.name ? 'err-name' : undefined" />
            <p v-if="errors.name" id="err-name" class="mt-1.5 text-sm font-medium text-red-600 dark:text-red-400" role="alert">{{ errors.name }}</p>
          </div>
          <div>
            <label for="contact-email" class="field-label">Email</label>
            <input id="contact-email" v-model="email" @input="clearError('email')" class="input" type="email" autocomplete="email" placeholder="jane@company.com"
              :aria-invalid="!!errors.email" :aria-describedby="errors.email ? 'err-email' : undefined" />
            <p v-if="errors.email" id="err-email" class="mt-1.5 text-sm font-medium text-red-600 dark:text-red-400" role="alert">{{ errors.email }}</p>
          </div>
          <div>
            <label for="contact-message" class="field-label">About your project</label>
            <textarea id="contact-message" v-model="message" @input="clearError('message')" class="input min-h-40 resize-y" placeholder="What are we designing or building? Timeline, goals, links — anything helps."
              :aria-invalid="!!errors.message" :aria-describedby="errors.message ? 'err-message' : undefined" />
            <p v-if="errors.message" id="err-message" class="mt-1.5 text-sm font-medium text-red-600 dark:text-red-400" role="alert">{{ errors.message }}</p>
          </div>
        </div>
        <button type="submit" class="btn-primary mt-7 w-full sm:w-auto">Compose email<AppIcon name="mail" :size="17" /></button>
        <p v-if="composed" class="mt-4 font-medium text-green-700 dark:text-green-400" role="status">
          Your email app should open with the message ready to send. If it didn't,
          <a :href="mailtoHref" class="underline underline-offset-4">tap here</a> or write to {{ site.email }}.
        </p>
        <p class="muted mt-4 border-t pt-4 text-sm">This opens your own email client addressed to {{ site.email }} — nothing is sent until you press send there.</p>
      </form>
    </div>
  </div>
</template>
