<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * Image preview that never fetches up front:
 *
 *  - The <img> src is only assigned once the placeholder is near the
 *    viewport (IntersectionObserver, 240px margin), on top of the
 *    native loading="lazy" + decoding="async". A gallery of many
 *    full-size originals therefore costs nothing until scrolled to —
 *    there is no resized-thumbnail endpoint for portfolio images, so
 *    deferring the fetch is what keeps the section light.
 *  - The wrapper fills its (fixed-height / aspect-ratio) parent and
 *    shows a theme-aware skeleton shimmer until the image loads, so
 *    layout never shifts and there is no blank flash.
 *  - On error (or empty src) the fallback slot renders instead.
 *
 * Cross-origin previews (portfolio site, GitHub avatars) are fetched
 * by the browser only; the service worker never caches them.
 */
const props = withDefaults(defineProps<{
  src: string
  alt: string
  /** Above-the-fold images only: fetch immediately, high priority. */
  eager?: boolean
  imgClass?: string
}>(), { eager: false, imgClass: 'object-cover' })

const emit = defineEmits<{ load: []; error: [] }>()

const root = ref<HTMLElement | null>(null)
const nearViewport = ref(props.eager)
const loaded = ref(false)
const broken = ref(false)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (nearViewport.value) return
  if (!('IntersectionObserver' in window) || !root.value) {
    nearViewport.value = true
    return
  }
  observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      nearViewport.value = true
      observer?.disconnect()
      observer = null
    }
  }, { rootMargin: '240px' })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

// A new src (edited path, cover swapped) restarts the placeholder;
// visibility is kept — the element is already on screen.
watch(() => props.src, () => { loaded.value = false; broken.value = false })

function onLoad() { loaded.value = true; emit('load') }
function onError() { broken.value = true; emit('error') }
</script>
<template>
  <div ref="root" class="relative h-full w-full overflow-hidden bg-surface-2">
    <div v-if="src && !loaded && !broken" aria-hidden="true" class="skeleton absolute inset-0" />
    <img v-if="src && nearViewport && !broken" :src="src" :alt="alt"
      :loading="eager ? 'eager' : 'lazy'" decoding="async"
      :fetchpriority="eager ? 'high' : 'low'"
      class="absolute inset-0 h-full w-full transition-opacity duration-300"
      :class="[imgClass, loaded ? 'opacity-100' : 'opacity-0']"
      @load="onLoad" @error="onError" />
    <div v-if="!src || broken" class="absolute inset-0 flex items-center justify-center">
      <slot name="fallback" />
    </div>
  </div>
</template>
