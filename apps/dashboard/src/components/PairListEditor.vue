<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{ modelValue: { value: string; label: string }[]; label: string; valueLabel?: string; itemLabel?: string }>()
const emit = defineEmits<{ 'update:modelValue': [{ value: string; label: string }[]] }>()
// Mutates items in place (they live inside the reactive content tree) and
// emits a fresh array for add/remove/reorder so parents stay in sync.
function add(list: { value: string; label: string }[]) { emit('update:modelValue', [...list, { value: '', label: '' }]) }
function remove(list: { value: string; label: string }[], i: number) { emit('update:modelValue', list.filter((_, j) => j !== i)) }
function move(list: { value: string; label: string }[], i: number, dir: -1 | 1) {
  const next = [...list]; const t = i + dir
  if (t < 0 || t >= next.length) return
  ;[next[i], next[t]] = [next[t], next[i]]
  emit('update:modelValue', next)
}
</script>
<template>
  <div>
    <span class="mb-1 block text-[13px] font-medium opacity-80">{{ label }}</span>
    <div class="space-y-1.5">
      <div v-for="(item, i) in modelValue" :key="i" class="flex items-center gap-1.5">
        <input v-model="item.value" class="field !py-1.5 sm:max-w-36" :placeholder="valueLabel ?? 'Value'" :aria-label="`${label} value ${i + 1}`" />
        <input v-model="item.label" class="field !py-1.5" :placeholder="itemLabel ?? 'Label'" :aria-label="`${label} label ${i + 1}`" />
        <button type="button" class="icon-btn" :disabled="i === 0" aria-label="Move up" @click="move(modelValue, i, -1)"><AppIcon name="chevron-up" :size="16" /></button>
        <button type="button" class="icon-btn" :disabled="i === modelValue.length - 1" aria-label="Move down" @click="move(modelValue, i, 1)"><AppIcon name="chevron-down" :size="16" /></button>
        <button type="button" class="icon-btn danger" aria-label="Remove" @click="remove(modelValue, i)"><AppIcon name="x" :size="15" /></button>
      </div>
    </div>
    <button type="button" class="mt-2 rounded-xl border border-dashed border-current/30 px-3 py-1.5 text-sm opacity-80 hover:opacity-100" @click="add(modelValue)"><span class="inline-flex items-center gap-1.5"><AppIcon name="plus" :size="15" />Add {{ label.toLowerCase() }}</span></button>
  </div>
</template>
