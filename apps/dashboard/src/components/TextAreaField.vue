<script setup lang="ts">
import { computed, useId } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: string; label: string; placeholder?: string; rows?: number
  hint?: string; error?: string; counter?: boolean
  autocomplete?: string; autocapitalize?: string; spellcheck?: boolean; inputmode?: 'search' | 'text' | 'none' | 'email' | 'tel' | 'url' | 'numeric' | 'decimal'
  required?: boolean; disabled?: boolean; readonly?: boolean; name?: string
  minlength?: string | number; maxlength?: string | number
}>(), { rows: 3, required: false, disabled: false, readonly: false })
defineEmits<{ 'update:modelValue': [string] }>()

const id = useId()
const hintId = `${id}-hint`
const errorId = `${id}-error`
const describedBy = computed(() => (props.error ? errorId : props.hint ? hintId : undefined))
</script>
<template>
  <label class="block" :for="id">
    <span class="mb-1 flex items-baseline justify-between">
      <span class="text-[13px] font-medium opacity-80">{{ label }}</span>
      <span v-if="counter" class="text-xs opacity-70">{{ modelValue.length }} chars</span>
    </span>
    <textarea :id="id" :name="name" class="field resize-y" :rows="rows" :value="modelValue" :placeholder="placeholder"
      :autocomplete="autocomplete" :autocapitalize="autocapitalize" :spellcheck="spellcheck"
      :inputmode="inputmode" :required="required" :disabled="disabled" :readonly="readonly"
      :minlength="minlength" :maxlength="maxlength"
      :aria-readonly="readonly || undefined"
      :aria-invalid="error ? true : undefined" :aria-describedby="describedBy"
      :class="readonly || disabled ? 'cursor-not-allowed opacity-60' : ''"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)" />
    <span v-if="error" :id="errorId" class="mt-1 block text-xs text-red-600 dark:text-red-400">{{ error }}</span>
    <span v-else-if="hint" :id="hintId" class="mt-1 block text-xs opacity-75">{{ hint }}</span>
  </label>
</template>
