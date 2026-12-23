<script setup lang="ts">
import { computed } from 'vue'
import SectionCard from '../components/SectionCard.vue'
import SelectField from '../components/SelectField.vue'
import { state } from '../lib/store'
const theme = state.content.theme
const gradient = computed(() => `linear-gradient(92deg, hsl(${theme.accentHue} 90% 60%), hsl(${(theme.accentHue + 70) % 360} 90% 58%))`)
</script>
<template>
  <SectionCard title="Site theme" subtitle="Defaults for first-time visitors of the portfolio (visitors can still toggle). This does not change the dashboard theme — use the top-bar toggle for that.">
    <div class="grid gap-5 sm:grid-cols-2">
      <SelectField v-model="theme.defaultMode" label="Default mode"
        :options="[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'Follow system' }]" />
      <div>
        <label class="mb-1 block text-[13px] font-medium opacity-80" for="accent-hue">Accent hue — {{ theme.accentHue }}°</label>
        <input id="accent-hue" v-model.number="theme.accentHue" type="range" min="0" max="360" step="1" class="w-full" />
        <div class="mt-1 flex justify-between text-[11px] opacity-50"><span>0° red</span><span>120° green</span><span>240° blue</span><span>360°</span></div>
      </div>
    </div>
    <div class="mt-6 grid gap-4 sm:grid-cols-2">
      <div class="rounded-3xl p-6 text-white" :style="{ background: gradient }">
        <p class="text-sm font-medium opacity-90">Accent gradient</p>
        <p class="mt-1 text-2xl font-bold">KH-TECH</p>
        <p class="text-sm opacity-90">hsl({{ theme.accentHue }} 90% 60%) → hsl({{ (theme.accentHue + 70) % 360 }} 90% 58%)</p>
      </div>
      <div class="glass-soft rounded-3xl p-6">
        <p class="text-sm opacity-60">Glass card preview</p>
        <p class="mt-1 text-xl font-bold">We design interfaces <span :style="{ background: gradient, '-webkit-background-clip': 'text', backgroundClip: 'text', color: 'transparent' }">people love</span></p>
        <button type="button" class="mt-3 rounded-xl px-4 py-2 text-sm font-medium text-white" :style="{ background: gradient }">Primary button</button>
      </div>
    </div>
    <div class="mt-4 flex flex-wrap gap-2">
      <button v-for="h in [258, 190, 160, 25, 340, 210]" :key="h" type="button"
        class="h-9 w-9 rounded-full border-2 transition hover:scale-110"
        :class="theme.accentHue === h ? 'border-current' : 'border-transparent'"
        :style="{ background: `hsl(${h} 90% 58%)` }" :aria-label="`Set accent hue ${h}`" :title="`${h}°`"
        @click="theme.accentHue = h" />
    </div>
  </SectionCard>
</template>
