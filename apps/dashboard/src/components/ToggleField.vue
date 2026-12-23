<script setup lang="ts">
defineProps<{ modelValue: boolean; label: string; hint?: string }>()
defineEmits<{ 'update:modelValue': [boolean] }>()
</script>
<template>
  <div class="flex items-center justify-between gap-3 py-1">
    <span>
      <span class="block text-[13px] font-medium opacity-80">{{ label }}</span>
      <span v-if="hint" class="block text-xs opacity-55">{{ hint }}</span>
    </span>
    <button type="button" role="switch" :aria-checked="modelValue" :aria-label="label"
      class="relative h-7 w-12 flex-none rounded-full transition-colors"
      :class="modelValue ? 'btn-accent' : 'bg-slate-400/40'"
      @click="$emit('update:modelValue', !modelValue)">
      <span class="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all" :class="modelValue ? 'left-[22px]' : 'left-0.5'" />
    </button>
  </div>
</template>
