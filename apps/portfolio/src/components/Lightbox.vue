<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import type { GalleryImage } from '@kh-tech/shared'
import { assetUrl } from '../lib/content'
import LazyImage from './LazyImage.vue'

const props = defineProps<{ images: GalleryImage[]; index: number }>()
const emit = defineEmits<{ close: []; 'update:index': [number] }>()
const closeBtn = ref<HTMLButtonElement | null>(null)
const imgFailed = ref(false)
let previouslyFocused: HTMLElement | null = null
const current = computed(() => props.images[props.index])

function prev() { emit('update:index', (props.index - 1 + props.images.length) % props.images.length) }
function next() { emit('update:index', (props.index + 1) % props.images.length) }
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
  else if (e.key === 'ArrowLeft') prev()
  else if (e.key === 'ArrowRight') next()
  else if (e.key === 'Tab') { // simple focus trap within dialog buttons
    const btns = Array.from(document.querySelectorAll<HTMLElement>('[data-lightbox] button'))
    if (!btns.length) return
    const first = btns[0]!, last = btns[btns.length - 1]!
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
}
onMounted(async () => {
  previouslyFocused = document.activeElement as HTMLElement | null
  document.addEventListener('keydown', onKey)
  document.body.style.overflow = 'hidden'
  await nextTick(); closeBtn.value?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  document.body.style.overflow = ''
  previouslyFocused?.focus()
})
watch(() => props.index, () => { imgFailed.value = false })
</script>
<template>
  <div data-lightbox role="dialog" aria-modal="true" :aria-label="current?.caption || current?.alt || 'Image viewer'"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" style="background: rgb(4 7 14 / 0.94)"
    @click.self="emit('close')">
    <figure class="max-h-full w-full max-w-5xl overflow-hidden rounded-[14px] border"
      style="background: #0c1322; border-color: rgb(255 255 255 / 0.12); color: #edf2fb">
      <!-- Reserved 16/10 box (capped at 72vh) so the caption never jumps
           while the full-size image loads; skeleton shows on the black. -->
      <LazyImage v-if="current && !imgFailed" :src="assetUrl(current.src)" :alt="current.alt"
        :width="1600" :height="1000" priority
        class="aspect-[16/10] max-h-[72vh] w-full bg-black" img-class="object-contain"
        @error="imgFailed = true" />
      <div v-else class="flex h-[40vh] w-full flex-col items-center justify-center gap-3 bg-black" style="color: #9aa8c2">
        <AppIcon name="image" :size="36" :stroke-width="1.5" />
        <p class="text-sm font-medium">This image could not be loaded.</p>
      </div>
      <figcaption class="flex flex-wrap items-center justify-between gap-3 px-5 py-4" style="border-top: 1px solid rgb(255 255 255 / 0.12)">
        <span class="font-medium">{{ current?.caption || current?.alt }}</span>
        <span class="tabular text-sm" style="color: #9aa8c2" aria-live="polite">{{ index + 1 }} / {{ images.length }}</span>
      </figcaption>
    </figure>
    <button ref="closeBtn" type="button" aria-label="Close image viewer" @click="emit('close')"
      class="absolute right-4 top-4 flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border transition-colors duration-200 hover:border-[var(--accent-on-dark)]"
      style="background: #0c1322; border-color: rgb(255 255 255 / 0.2); color: #edf2fb"><AppIcon name="x" :size="20" /></button>
    <button v-if="images.length > 1" type="button" aria-label="Previous image" @click="prev"
      class="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] border transition-colors duration-200 hover:border-[var(--accent-on-dark)] sm:left-6"
      style="background: #0c1322; border-color: rgb(255 255 255 / 0.2); color: #edf2fb"><AppIcon name="chevron-left" :size="22" /></button>
    <button v-if="images.length > 1" type="button" aria-label="Next image" @click="next"
      class="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] border transition-colors duration-200 hover:border-[var(--accent-on-dark)] sm:right-6"
      style="background: #0c1322; border-color: rgb(255 255 255 / 0.2); color: #edf2fb"><AppIcon name="chevron-right" :size="22" /></button>
  </div>
</template>
