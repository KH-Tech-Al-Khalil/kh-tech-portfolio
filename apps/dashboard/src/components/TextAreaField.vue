<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: string; label: string; placeholder?: string; rows?: number
  hint?: string; error?: string; counter?: boolean
}>(), { rows: 3 })
defineEmits<{ 'update:modelValue': [string] }>()
</script>
<template>
  <label class="block">
    <span class="mb-1 flex items-baseline justify-between">
      <span class="text-[13px] font-medium opacity-80">{{ label }}</span>
      <span v-if="counter" class="text-xs opacity-50">{{ modelValue.length }} chars</span>
    </span>
    <textarea class="field resize-y" :rows="rows" :value="modelValue" :placeholder="placeholder"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)" />
    <span v-if="error" class="mt-1 block text-xs text-red-500">{{ error }}</span>
    <span v-else-if="hint" class="mt-1 block text-xs opacity-55">{{ hint }}</span>
  </label>
</template>
