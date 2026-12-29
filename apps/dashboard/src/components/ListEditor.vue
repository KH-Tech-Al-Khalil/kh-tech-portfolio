<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ modelValue: string[]; label: string; placeholder?: string; hint?: string }>()
const emit = defineEmits<{ 'update:modelValue': [string[]] }>()
const draft = ref('')
function add() {
  const v = draft.value.trim()
  if (!v) return
  // Support comma-separated bulk add; skip duplicates (they render as
  // repeated chips and duplicate list keys on the site).
  const existing = new Set(props.modelValue)
  const items = v.split(',').map((s) => s.trim()).filter((s) => s && !existing.has(s))
  if (items.length) emit('update:modelValue', [...props.modelValue, ...items])
  draft.value = ''
}
function remove(i: number) { emit('update:modelValue', props.modelValue.filter((_, j) => j !== i)) }
function move(i: number, dir: -1 | 1) {
  const list = [...props.modelValue]
  const t = i + dir
  if (t < 0 || t >= list.length) return
  ;[list[i], list[t]] = [list[t], list[i]]
  emit('update:modelValue', list)
}
function edit(i: number, v: string) {
  const list = [...props.modelValue]
  list[i] = v
  emit('update:modelValue', list)
}
</script>
<template>
  <div>
    <span class="mb-1 block text-[13px] font-medium text-ink">{{ label }}</span>
    <div v-if="modelValue.length" class="mb-2 space-y-1.5">
      <div v-for="(item, i) in modelValue" :key="i" class="flex items-center gap-1.5">
        <input class="field !py-1.5" :value="item" :aria-label="`${label} item ${i + 1}`"
          @input="edit(i, ($event.target as HTMLInputElement).value)" />
        <button type="button" class="icon-btn" :disabled="i === 0" aria-label="Move up" @click="move(i, -1)"><AppIcon name="chevron-up" :size="16" /></button>
        <button type="button" class="icon-btn" :disabled="i === modelValue.length - 1" aria-label="Move down" @click="move(i, 1)"><AppIcon name="chevron-down" :size="16" /></button>
        <button type="button" class="icon-btn danger" aria-label="Remove" @click="remove(i)"><AppIcon name="x" :size="15" /></button>
      </div>
    </div>
    <p v-else class="mb-2 text-xs text-muted">None yet — add below.</p>
    <div class="flex gap-1.5">
      <input v-model="draft" class="field !py-1.5" :placeholder="placeholder ?? 'Add item… (comma-separated ok)'"
        :aria-label="`Add to ${label}`" @keydown.enter.prevent="add" />
      <button type="button" class="btn-accent min-h-11 flex-none rounded-[9px] px-4 text-sm font-medium" @click="add">Add</button>
    </div>
    <span v-if="hint" class="mt-1 block text-xs text-muted">{{ hint }}</span>
  </div>
</template>
