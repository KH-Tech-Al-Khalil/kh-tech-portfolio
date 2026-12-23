<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { previewSrc } from '../lib/helpers'
import { formatBytes, uploadImage } from '../lib/github'
import { githubConfigured, goSection, siteUrl, state, toast } from '../lib/store'

const props = withDefaults(defineProps<{
  modelValue: string; label: string; subdir?: string; hint?: string; error?: string
}>(), { subdir: 'misc' })
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const broken = ref(false)
const pending = ref<File | null>(null)
const pendingUrl = ref('')
const uploading = ref(false)
const src = computed(() => pendingUrl.value || previewSrc(props.modelValue, siteUrl.value))

function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (pendingUrl.value) URL.revokeObjectURL(pendingUrl.value)
  pending.value = file
  pendingUrl.value = URL.createObjectURL(file)
  broken.value = false
}
function clearPending() {
  if (pendingUrl.value) URL.revokeObjectURL(pendingUrl.value)
  pending.value = null
  pendingUrl.value = ''
}
async function doUpload() {
  if (!pending.value) return
  if (!githubConfigured.value) {
    toast('error', 'GitHub is not configured yet — add your token in Publish / GitHub first. URL/path entry still works.')
    goSection('publish')
    return
  }
  uploading.value = true
  try {
    const path = await uploadImage(state.github, pending.value, props.subdir)
    emit('update:modelValue', path)
    toast('success', `Image uploaded to ${path} (committed to GitHub). Publish content to reference it live.`)
    clearPending()
  } catch (err) {
    toast('error', err instanceof Error ? err.message : 'Upload failed.')
  } finally { uploading.value = false }
}
</script>
<template>
  <div>
    <span class="mb-1 block text-[13px] font-medium opacity-80">{{ label }}</span>
    <div class="flex gap-3">
      <div class="glass-soft flex h-20 w-28 flex-none items-center justify-center overflow-hidden rounded-2xl">
        <img v-if="src && !broken" :src="src" :alt="`${label} preview`" class="h-full w-full object-cover" @error="broken = true" @load="broken = false" />
        <span v-else class="px-2 text-center text-[11px] opacity-50">{{ modelValue ? 'Preview unavailable (not published yet?)' : 'No image' }}</span>
      </div>
      <div class="min-w-0 flex-1 space-y-2">
        <input class="field" :value="modelValue" placeholder="/images/… or https://…" :aria-label="`${label} path or URL`"
          @input="broken = false; emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <label class="cursor-pointer rounded-xl border border-current/20 px-3 py-1.5 font-medium hover:bg-white/20">
            <span class="inline-flex items-center gap-1.5"><AppIcon name="image" :size="15" />Choose file…</span>
            <input type="file" accept="image/*" class="sr-only" @change="onFile" />
          </label>
          <template v-if="pending">
            <span class="text-xs opacity-70">{{ pending.name }} · {{ formatBytes(pending.size) }}</span>
            <button type="button" class="btn-accent rounded-xl px-3 py-1.5 font-medium" :disabled="uploading" @click="doUpload">
              <span class="inline-flex items-center gap-1.5"><AppIcon name="upload" :size="15" />{{ uploading ? 'Uploading…' : 'Upload to GitHub' }}</span>
            </button>
            <button type="button" class="rounded-xl border border-current/20 px-3 py-1.5" @click="clearPending">Cancel</button>
          </template>
        </div>
        <p v-if="!githubConfigured" class="text-xs opacity-55">Uploads need GitHub setup (Publish / GitHub). Pasting a path or URL works without it.</p>
      </div>
    </div>
    <span v-if="error" class="mt-1 block text-xs text-red-500">{{ error }}</span>
    <span v-else-if="hint" class="mt-1 block text-xs opacity-55">{{ hint }}</span>
  </div>
</template>
