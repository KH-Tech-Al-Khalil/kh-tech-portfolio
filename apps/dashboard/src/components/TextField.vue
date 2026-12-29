<script setup lang="ts">
import { computed, useId } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: string; label: string; placeholder?: string; type?: string
  hint?: string; error?: string; autocomplete?: string; readonly?: boolean
  autocapitalize?: string; spellcheck?: boolean; inputmode?: 'search' | 'text' | 'none' | 'email' | 'tel' | 'url' | 'numeric' | 'decimal'
  min?: string | number; max?: string | number; step?: string | number
  minlength?: string | number; maxlength?: string | number
  required?: boolean; disabled?: boolean; name?: string
}>(), { type: 'text', readonly: false, required: false, disabled: false })
defineEmits<{ 'update:modelValue': [string] }>()

const id = useId()
const hintId = `${id}-hint`
const errorId = `${id}-error`
const describedBy = computed(() => (props.error ? errorId : props.hint ? hintId : undefined))
</script>
<template>
  <label class="block" :for="id">
    <span class="mb-1 block text-[13px] font-medium text-ink">{{ label }}</span>
    <input :id="id" :name="name" :type="type" class="field" :value="modelValue" :placeholder="placeholder"
      :autocomplete="autocomplete" :autocapitalize="autocapitalize" :spellcheck="spellcheck"
      :inputmode="inputmode" :min="min" :max="max" :step="step"
      :minlength="minlength" :maxlength="maxlength"
      :required="required" :disabled="disabled"
      :readonly="readonly" :aria-readonly="readonly || undefined"
      :aria-invalid="error ? true : undefined" :aria-describedby="describedBy"
      :class="readonly || disabled ? 'cursor-not-allowed opacity-60' : ''"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
    <span v-if="error" :id="errorId" class="mt-1 block text-xs text-red-600 dark:text-red-400">{{ error }}</span>
    <span v-else-if="hint" :id="hintId" class="mt-1 block text-xs text-muted">{{ hint }}</span>
  </label>
</template>
