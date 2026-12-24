<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: string; label: string; placeholder?: string; type?: string
  hint?: string; error?: string; autocomplete?: string; readonly?: boolean
}>(), { type: 'text', readonly: false })
defineEmits<{ 'update:modelValue': [string] }>()
</script>
<template>
  <label class="block">
    <span class="mb-1 block text-[13px] font-medium opacity-80">{{ label }}</span>
    <input :type="type" class="field" :value="modelValue" :placeholder="placeholder" :autocomplete="autocomplete"
      :readonly="readonly" :aria-readonly="readonly || undefined"
      :class="readonly ? 'cursor-not-allowed opacity-60' : ''"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
    <span v-if="error" class="mt-1 block text-xs text-red-500">{{ error }}</span>
    <span v-else-if="hint" class="mt-1 block text-xs opacity-55">{{ hint }}</span>
  </label>
</template>
