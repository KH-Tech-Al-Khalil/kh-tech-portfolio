<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'
import LazyImage from './LazyImage.vue'
import { emptyGalleryImage, type GalleryImage } from '@kh-tech/shared'
import { previewSrc } from '../lib/helpers'
import { formatBytes, uploadImage } from '../lib/github'
import { askConfirm, githubConfigured, goSection, isOwner, siteUrl, state, toast } from '../lib/store'

const props = defineProps<{ modelValue: GalleryImage[]; subdir: string }>()
const emit = defineEmits<{ 'update:modelValue': [GalleryImage[]]; 'set-cover': [GalleryImage] }>()
const newUrl = ref('')
const uploading = ref(false)
const pendingInfo = ref('')

function addByUrl() {
  const v = newUrl.value.trim()
  if (!v) return
  if (!v.startsWith('https://') && !v.startsWith('http://') && !(v.startsWith('/') && !v.startsWith('//'))) {
    toast('error', 'Gallery images must be a /images/… path or a full https:// URL.')
    return
  }
  emit('update:modelValue', [...props.modelValue, { ...emptyGalleryImage(v), alt: '' }])
  newUrl.value = ''
}
async function remove(i: number) {
  if (!(await askConfirm({ title: 'Remove gallery image?', message: 'The image is removed from the gallery (the file stays in the repo).', confirmLabel: 'Remove', danger: true }))) return
  emit('update:modelValue', props.modelValue.filter((_, j) => j !== i))
}
function move(i: number, dir: -1 | 1) {
  const list = [...props.modelValue]
  const t = i + dir
  if (t < 0 || t >= list.length) return
  ;[list[i], list[t]] = [list[t], list[i]]
  emit('update:modelValue', list)
}
async function onFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  if (!githubConfigured.value) {
    toast('error', 'GitHub is not configured yet — add your token in Publish / GitHub to upload. Adding by URL/path still works.')
    goSection('publish')
    return
  }
  uploading.value = true
  const added: GalleryImage[] = []
  try {
    for (const [idx, file] of files.entries()) {
      pendingInfo.value = `Uploading ${idx + 1}/${files.length}: ${file.name} (${formatBytes(file.size)})…`
      const path = await uploadImage(state.github, file, props.subdir, (existing) =>
        askConfirm({
          title: 'Replace existing image?',
          message: `${existing} already exists in the repo. Replacing it changes that image everywhere it is referenced.`,
          confirmLabel: 'Replace image', danger: true,
        }))
      added.push({ ...emptyGalleryImage(path), alt: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') })
    }
    emit('update:modelValue', [...props.modelValue, ...added])
    toast('success', isOwner.value && state.github.publishMode === 'pull-request'
      ? `${added.length} image(s) uploaded to your pull-request branch. Submit and merge that PR before direct-publishing content that references them.`
      : `${added.length} image(s) uploaded and added to the gallery. Publish/submit the content for them to appear live.`)
  } catch (err) {
    if (added.length) emit('update:modelValue', [...props.modelValue, ...added])
    toast('error', err instanceof Error ? err.message : 'Upload failed.')
  } finally { uploading.value = false; pendingInfo.value = '' }
}
</script>
<template>
  <div>
    <span class="mb-1 block text-[13px] font-medium text-ink">Gallery ({{ modelValue.length }} image{{ modelValue.length === 1 ? '' : 's' }})</span>
    <div v-if="modelValue.length" class="grid gap-3 sm:grid-cols-2">
      <div v-for="(img, i) in modelValue" :key="img.id" class="glass-soft rounded-[10px] p-3">
        <!-- Fixed-height placeholder reserves the box; LazyImage only
             fetches the (full-size) file once the thumb nears the
             viewport, so opening a project never downloads its whole
             gallery up front. The full image opens on demand. -->
        <div class="relative mb-2 aspect-[16/10] max-h-36 overflow-hidden rounded-[9px] border border-line bg-surface">
          <LazyImage :src="previewSrc(img.src, siteUrl)" :alt="img.alt || 'Gallery image'">
            <template #fallback>
              <span class="px-3 text-center text-xs text-muted">Preview unavailable — image may not be published yet</span>
            </template>
          </LazyImage>
          <a v-if="previewSrc(img.src, siteUrl)" :href="previewSrc(img.src, siteUrl)" target="_blank" rel="noopener"
            class="icon-btn absolute right-2 top-2 !h-9 !min-h-9 !w-9 !min-w-9 shadow-sm"
            :aria-label="`Open full gallery image ${i + 1} in a new tab`" title="Open full image">
            <AppIcon name="external-link" :size="15" />
          </a>
        </div>
        <div class="space-y-1.5">
          <input v-model="img.src" class="field !py-1.5" placeholder="/images/… or https://…" :aria-label="`Gallery image ${i + 1} source`" />
          <input v-model="img.alt" class="field !py-1.5" placeholder="Alt text (accessibility)" :aria-label="`Gallery image ${i + 1} alt text`" />
          <input v-model="img.caption" class="field !py-1.5" placeholder="Caption (optional)" :aria-label="`Gallery image ${i + 1} caption`" />
        </div>
        <div class="mt-2 flex items-center gap-1.5">
          <button type="button" class="icon-btn" :disabled="i === 0" aria-label="Move earlier" @click="move(i, -1)"><AppIcon name="chevron-left" :size="16" /></button>
          <button type="button" class="icon-btn" :disabled="i === modelValue.length - 1" aria-label="Move later" @click="move(i, 1)"><AppIcon name="chevron-right" :size="16" /></button>
          <button type="button" class="btn-secondary flex-1 px-2 py-1.5 text-xs" @click="emit('set-cover', img)"><span class="inline-flex items-center gap-1"><AppIcon name="image" :size="13" />Set as cover</span></button>
          <button type="button" class="icon-btn danger" aria-label="Remove image" @click="remove(i)"><AppIcon name="x" :size="15" /></button>
        </div>
      </div>
    </div>
    <p v-else class="text-sm text-muted">No gallery images yet. Add screenshots below — they power the project gallery and lightbox.</p>

    <div class="mt-3 flex flex-wrap gap-2">
      <input v-model="newUrl" class="field min-w-52 flex-1" placeholder="Add by path or URL: /images/projects/… or https://…"
        aria-label="New gallery image path or URL" @keydown.enter.prevent="addByUrl" />
      <button type="button" class="btn-secondary px-4 py-2" @click="addByUrl"><span class="inline-flex items-center gap-1.5"><AppIcon name="plus" :size="15" />Add image</span></button>
      <label class="btn-accent inline-flex min-h-11 cursor-pointer items-center rounded-[9px] px-4 py-2 text-sm font-medium" :class="uploading ? 'pointer-events-none opacity-60' : ''">
        <span class="inline-flex items-center gap-1.5"><AppIcon name="upload" :size="16" />{{ uploading ? 'Uploading…' : 'Upload image file(s)' }}</span>
        <input type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.avif,image/png,image/jpeg,image/webp,image/gif,image/avif" multiple class="sr-only" @change="onFiles" />
      </label>
    </div>
    <p v-if="pendingInfo" class="mt-2 text-xs text-muted">{{ pendingInfo }}</p>
    <p v-else-if="!githubConfigured" class="mt-2 text-xs text-muted">File uploads commit to GitHub and need setup in Publish / GitHub. Adding by path/URL works now.</p>
  </div>
</template>
