<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import type { GalleryImage } from '@kh-tech/shared'
import { assetUrl } from '../lib/content'

const props = defineProps<{ images: GalleryImage[]; index: number }>()
const emit = defineEmits<{ close: []; 'update:index': [number] }>()
const closeBtn = ref<HTMLButtonElement | null>(null)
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
  document.addEventListener('keydown', onKey)
  document.body.style.overflow = 'hidden'
  await nextTick(); closeBtn.value?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  document.body.style.overflow = ''
})
watch(() => props.index, () => { /* keep focus in dialog */ })
</script>
<template>
  <div data-lightbox role="dialog" aria-modal="true" :aria-label="current?.caption || current?.alt || 'Image viewer'"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" style="background: rgb(5 8 20 / 0.82); backdrop-filter: blur(10px)"
    @click.self="emit('close')">
    <figure class="glass-card max-h-full w-full max-w-5xl overflow-hidden !rounded-3xl">
      <img v-if="current" :src="assetUrl(current.src)" :alt="current.alt" class="max-h-[72vh] w-full object-contain bg-black/20" />
      <figcaption class="flex flex-wrap items-center justify-between gap-3 p-5">
        <span class="font-semibold">{{ current?.caption || current?.alt }}</span>
        <span class="muted text-sm" aria-live="polite">{{ index + 1 }} / {{ images.length }}</span>
      </figcaption>
    </figure>
    <button ref="closeBtn" type="button" aria-label="Close image viewer" @click="emit('close')"
      class="chip chip-btn absolute right-4 top-4 !p-3"><AppIcon name="x" :size="20" /></button>
    <button v-if="images.length > 1" type="button" aria-label="Previous image" @click="prev"
      class="chip chip-btn absolute left-3 top-1/2 -translate-y-1/2 !p-3 sm:left-6"><AppIcon name="chevron-left" :size="22" /></button>
    <button v-if="images.length > 1" type="button" aria-label="Next image" @click="next"
      class="chip chip-btn absolute right-3 top-1/2 -translate-y-1/2 !p-3 sm:right-6"><AppIcon name="chevron-right" :size="22" /></button>
  </div>
</template>
