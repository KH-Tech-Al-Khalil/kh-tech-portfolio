<script setup lang="ts">
import { computed, useId } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: string; label: string; options: { value: string; label: string }[]
  hint?: string; error?: string; required?: boolean; disabled?: boolean; name?: string
  autocomplete?: string
}>(), { required: false, disabled: false })
defineEmits<{ 'update:modelValue': [string] }>()

const id = useId()
const hintId = `${id}-hint`
const errorId = `${id}-error`
const describedBy = computed(() => (props.error ? errorId : props.hint ? hintId : undefined))
</script>
<template>
  <label class="block" :for="id">
    <span class="mb-1 block text-[13px] font-medium opacity-80">{{ label }}</span>
    <select :id="id" :name="name" class="field" :value="modelValue"
      :required="required" :disabled="disabled" :autocomplete="autocomplete"
      :aria-invalid="error ? true : undefined" :aria-describedby="describedBy"
      :class="disabled ? 'cursor-not-allowed opacity-60' : ''"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)">
      <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
    <span v-if="error" :id="errorId" class="mt-1 block text-xs text-red-600 dark:text-red-400">{{ error }}</span>
    <span v-else-if="hint" :id="hintId" class="mt-1 block text-xs opacity-75">{{ hint }}</span>
  </label>
</template>
