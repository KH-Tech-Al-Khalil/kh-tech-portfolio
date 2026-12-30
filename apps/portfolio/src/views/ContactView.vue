<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import { brand, content, hasSocials } from '../lib/content'
import { theme } from '../lib/theme'
import SectionHeading from '../components/SectionHeading.vue'
import SocialLinks from '../components/SocialLinks.vue'

const site = content.site
const name = ref(''); const email = ref(''); const message = ref('')
const errors = ref<Record<string, string>>({})
/** Honeypot: humans never see or fill this; bots that do get a fake success. */
const website = ref('')
/** Form render time, sent so the server can spot impossibly fast bots. */
const startedAt = Date.now()
type SendState = 'idle' | 'sending' | 'sent' | 'failed'
const sendState = ref<SendState>('idle')
const sendError = ref('')

/**
 * Direct-send endpoint: a Cloudflare Pages Function on the dashboard
 * project that relays through Resend (see docs/contact-form.md in the
 * repo). Overridable at build time; mailto stays as the fallback link.
 */
const CONTACT_ENDPOINT =
  import.meta.env.VITE_CONTACT_ENDPOINT || 'https://kh-tech-dashboard.pages.dev/api/contact'

/**
 * Cloudflare Turnstile (Managed widget for this hostname). The site
 * key is public by design; the matching secret lives only in the
 * dashboard Pages env, where the Function verifies every token
 * before relaying. Script loads lazily when this view mounts so
 * other pages never pay for it.
 */
const TURNSTILE_SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY || '0x4AAAAAAHJ_OWkhrRhWZBsp'
const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (widgetId?: string) => void
  remove: (widgetId: string) => void
}
declare global {
  interface Window { turnstile?: TurnstileApi }
}

type TurnstileState = 'loading' | 'ready' | 'error'
const turnstileState = ref<TurnstileState>('loading')
const turnstileToken = ref('')
const turnstileEl = ref<HTMLElement | null>(null)
let widgetId: string | null = null
let scriptPromise: Promise<void> | null = null

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT
    script.async = true
    script.defer = true
    script.onload = () => (window.turnstile ? resolve() : reject(new Error('turnstile-missing')))
    script.onerror = () => reject(new Error('turnstile-blocked'))
    document.head.appendChild(script)
  }).catch((err) => {
    scriptPromise = null // allow a manual retry after a blocked load
    throw err
  })
  return scriptPromise
}

async function renderTurnstile() {
  turnstileState.value = 'loading'
  turnstileToken.value = ''
  try {
    await loadTurnstileScript()
  } catch {
    // Blocked by an ad-blocker / privacy extension / network filter:
    // be honest, keep the mailto fallback visible, never send bare.
    turnstileState.value = 'error'
    return
  }
  if (!turnstileEl.value || !window.turnstile) return
  if (widgetId) window.turnstile.remove(widgetId)
  widgetId = window.turnstile.render(turnstileEl.value, {
    sitekey: TURNSTILE_SITE_KEY,
    theme: theme.value,
    callback: (token: string) => {
      turnstileToken.value = token
      turnstileState.value = 'ready'
    },
    'expired-callback': () => { turnstileToken.value = '' },
    'error-callback': () => {
      turnstileToken.value = ''
      turnstileState.value = 'error'
    },
  })
}

/** Tokens are single-use: after any submit attempt, get a fresh one. */
function resetTurnstile() {
  turnstileToken.value = ''
  if (widgetId && window.turnstile) window.turnstile.reset(widgetId)
}

onMounted(renderTurnstile)
// Widget theme is fixed at render time; re-render on site theme flip.
watch(theme, () => { if (widgetId) void renderTurnstile() })
onBeforeUnmount(() => {
  if (widgetId && window.turnstile) window.turnstile.remove(widgetId)
  widgetId = null
})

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
async function submit() {
  if (sendState.value === 'sending' || !turnstileToken.value) return
  if (!validate()) {
    // Move focus to the first invalid field so keyboard/screen-reader
    // users land on the problem instead of hunting for it.
    const first = ['name', 'email', 'message'].find((f) => errors.value[f])
    if (first) document.getElementById(`contact-${first}`)?.focus()
    return
  }
  sendState.value = 'sending'
  sendError.value = ''
  try {
    const res = await fetch(CONTACT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.value.trim(),
        email: email.value.trim(),
        message: message.value.trim(),
        website: website.value,
        startedAt,
        turnstileToken: turnstileToken.value,
      }),
      signal: AbortSignal.timeout(20_000),
    })
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    if (!res.ok || !data?.ok) {
      throw new Error(
        res.status === 429
          ? 'Too many messages just now — please wait a little and try again.'
          : data?.error === 'verification-failed'
            ? 'Verification did not pass — please complete the check again and resend.'
            : 'Your message could not be sent just now.',
      )
    }
    sendState.value = 'sent'
    name.value = ''; email.value = ''; message.value = ''
  } catch (err) {
    // Keep everything typed; the fallback below offers the mailto link.
    sendState.value = 'failed'
    sendError.value = err instanceof Error &&
      (err.message.startsWith('Too many') || err.message.startsWith('Verification'))
      ? err.message
      : 'Your message could not be sent just now.'
  } finally {
    resetTurnstile()
  }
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
      lead="Tell us about your product, timeline and goals. Send it straight from here — it lands in our inbox, and we reply to your email." />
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

      <form v-if="site.email" class="card relative p-6 sm:p-8" novalidate @submit.prevent="submit" aria-labelledby="form-title">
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
        <!-- Honeypot: off-screen, never labelled for humans, skipped by tab. -->
        <div class="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
          <label>Website<input v-model="website" type="text" tabindex="-1" autocomplete="off" /></label>
        </div>
        <!-- Turnstile: fixed-height slot so the widget never shifts layout. -->
        <div class="mt-7 min-h-[65px]" aria-live="polite">
          <div v-show="turnstileState !== 'error'" ref="turnstileEl"
            :class="turnstileState === 'loading' ? 'lazy-img h-[65px] max-w-[300px] rounded-lg' : ''" />
          <div v-if="turnstileState === 'error'" class="flex min-h-[65px] flex-wrap items-center gap-x-3 gap-y-2">
            <p class="flex items-start gap-2 text-sm font-medium text-red-600 dark:text-red-400" role="alert">
              <AppIcon name="triangle-alert" :size="17" class="mt-0.5 shrink-0" />
              <span>Verification could not load (it may be blocked by your browser or an extension).
                You can retry, or <a :href="mailtoHref" class="underline underline-offset-4">send from your email app</a> instead.</span>
            </p>
            <button type="button" class="btn-ghost btn-sm" @click="renderTurnstile">Retry verification</button>
          </div>
        </div>
        <button type="submit" class="btn-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          :disabled="sendState === 'sending' || !turnstileToken" :aria-busy="sendState === 'sending'">
          <template v-if="sendState === 'sending'">
            Sending…<AppIcon name="loader-circle" :size="17" class="motion-safe:animate-spin" />
          </template>
          <template v-else>Send message<AppIcon name="send" :size="17" /></template>
        </button>
        <p v-if="sendState === 'sent'" class="mt-4 flex items-start gap-2 font-medium text-green-700 dark:text-green-400" role="status">
          <AppIcon name="check" :size="18" class="mt-0.5" />
          Message sent — thank you. We will reply to your email as soon as we can.
        </p>
        <p v-else-if="sendState === 'failed'" class="mt-4 flex items-start gap-2 font-medium text-red-600 dark:text-red-400" role="alert">
          <AppIcon name="triangle-alert" :size="18" class="mt-0.5" />
          <span>{{ sendError }} Your text is still here — try again, or
            <a :href="mailtoHref" class="underline underline-offset-4">send it from your email app</a>
            to {{ site.email }}.</span>
        </p>
        <p class="muted mt-4 border-t pt-4 text-sm">Prefer your own email client? Write to
          <a :href="`mailto:${site.email}`" class="underline underline-offset-4">{{ site.email }}</a>.</p>
      </form>
    </div>
  </div>
</template>
