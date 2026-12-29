<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'

/*
 * Single image component for the portfolio: reserves its box up front
 * (the caller sizes the wrapper via `class` — aspect-ratio or fixed
 * h/w — and passes matching width/height), shows a theme-aware shimmer
 * skeleton behind the image, and fades the image in once it has loaded.
 *
 * Loading policy: lazy + async decoding by default (below-the-fold
 * imagery). Above-the-fold images opt in with `loading="eager"`, and
 * the one likely-LCP image per route adds `priority` (fetchpriority
 * "high", forces eager). Broken images emit `error` so callers keep
 * their existing fallbacks (initials avatar, placeholder, brand mark);
 * the skeleton also stops shimmering if a caller has no fallback.
 */
const props = withDefaults(
  defineProps<{
    src: string
    alt: string
    width?: number
    height?: number
    loading?: 'lazy' | 'eager'
    priority?: boolean
    /** Classes for the <img> itself (object-fit overrides, hover zoom…). */
    imgClass?: string
  }>(),
  { loading: 'lazy', priority: false },
)
const emit = defineEmits<{ load: []; error: [] }>()

const loaded = ref(false)
const failed = ref(false)
const imgEl = ref<HTMLImageElement | null>(null)

function onLoad() {
  loaded.value = true
  emit('load')
}
function onError() {
  failed.value = true
  emit('error')
}

/*
 * A cached image can finish before Vue attaches the load listener, which
 * would leave the skeleton up forever; check `complete` after mount and
 * after every src change (lightbox prev/next reuses this component).
 */
function syncFromElement() {
  const img = imgEl.value
  if (!img || !img.complete || !img.currentSrc) return
  if (img.naturalWidth > 0) {
    if (!loaded.value) onLoad()
  } else if (!failed.value) {
    onError()
  }
}
onMounted(syncFromElement)
watch(
  () => props.src,
  async () => {
    loaded.value = false
    failed.value = false
    await nextTick()
    syncFromElement()
  },
)
</script>
<template>
  <span class="lazy-img" :data-loaded="loaded || undefined" :data-failed="failed || undefined">
    <img
      ref="imgEl"
      :src="src"
      :alt="alt"
      :width="width"
      :height="height"
      :loading="priority ? 'eager' : loading"
      :fetchpriority="priority ? 'high' : undefined"
      decoding="async"
      :class="imgClass"
      @load="onLoad"
      @error="onError"
    />
  </span>
</template>
