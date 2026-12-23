<script setup lang="ts">
defineProps<{ modelValue: string; label: string; options: { value: string; label: string }[]; hint?: string }>()
defineEmits<{ 'update:modelValue': [string] }>()
</script>
<template>
  <label class="block">
    <span class="mb-1 block text-[13px] font-medium opacity-80">{{ label }}</span>
    <select class="field" :value="modelValue" @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)">
      <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
    <span v-if="hint" class="mt-1 block text-xs opacity-55">{{ hint }}</span>
  </label>
</template>
