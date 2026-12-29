<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import SectionCard from '../components/SectionCard.vue'
import SelectField from '../components/SelectField.vue'
import { state } from '../lib/store'

// Computed (not a captured object): Load/import/reset replaces
// state.content wholesale, and the editor must follow the new object.
const theme = computed(() => state.content.theme)

/*
 * Truthful preview: the portfolio derives its accent palette from
 * accentHue with these exact OKLCH formulas, and the mock cards below
 * use the same formulas:
 *   Light: accent oklch(0.46 0.15 H), accent-2 oklch(0.55 0.13 H+40),
 *          solid oklch(0.47 0.15 H), solid-hover oklch(0.41 0.15 H),
 *          soft oklch(0.46 0.15 H / 0.09)
 *   Dark:  accent oklch(0.75 0.12 H), accent-2 oklch(0.78 0.11 H+40),
 *          solid oklch(0.50 0.15 H), solid-hover oklch(0.44 0.15 H),
 *          soft oklch(0.75 0.12 H / 0.12)
 */
const hue = computed(() => {
  const h = Number(theme.value.accentHue)
  return Number.isFinite(h) ? Math.min(360, Math.max(0, Math.round(h))) : 258
})
function setHue(value: number) {
  if (!Number.isFinite(value)) return
  theme.value.accentHue = Math.min(360, Math.max(0, Math.round(value)))
}

interface Palette { accent: string; accent2: string; solid: string; solidHover: string; soft: string }
const lightPalette = computed<Palette>(() => ({
  accent: `oklch(0.46 0.15 ${hue.value})`,
  accent2: `oklch(0.55 0.13 ${(hue.value + 40) % 360})`,
  solid: `oklch(0.47 0.15 ${hue.value})`,
  solidHover: `oklch(0.41 0.15 ${hue.value})`,
  soft: `oklch(0.46 0.15 ${hue.value} / 0.09)`,
}))
const darkPalette = computed<Palette>(() => ({
  accent: `oklch(0.75 0.12 ${hue.value})`,
  accent2: `oklch(0.78 0.11 ${(hue.value + 40) % 360})`,
  solid: `oklch(0.5 0.15 ${hue.value})`,
  solidHover: `oklch(0.44 0.15 ${hue.value})`,
  soft: `oklch(0.75 0.12 ${hue.value} / 0.12)`,
}))

/* OKLCH hue perception (NOT the HSL wheel): red ~29°, yellow ~90-100°,
 * green ~145°, cyan ~210°, blue ~258°. */
const hueName = computed(() => {
  const h = hue.value % 360
  if (h < 15 || h >= 345) return 'red-pink'
  if (h < 45) return 'red-orange'
  if (h < 75) return 'orange-yellow'
  if (h < 115) return 'yellow'
  if (h < 135) return 'yellow-green'
  if (h < 165) return 'green'
  if (h < 195) return 'teal-green'
  if (h < 225) return 'cyan'
  if (h < 245) return 'azure'
  if (h < 285) return 'blue'
  if (h < 315) return 'violet'
  return 'magenta-pink'
})

/* Presets render with the derived solid color oklch(0.47 0.15 H) — the
 * primary-button fill — so each swatch is the color actually used. */
const presets = [
  { hue: 258, name: 'Blue (brand)' },
  { hue: 210, name: 'Cyan' },
  { hue: 175, name: 'Teal' },
  { hue: 145, name: 'Green' },
  { hue: 90, name: 'Yellow' },
  { hue: 55, name: 'Orange' },
  { hue: 29, name: 'Red' },
  { hue: 330, name: 'Pink' },
  { hue: 295, name: 'Violet' },
]

const modeHint = computed(() => {
  switch (theme.value.defaultMode) {
    case 'light': return 'First-time visitors start in light mode.'
    case 'system': return 'First-time visitors follow their device light/dark setting.'
    default: return 'First-time visitors start in dark mode.'
  }
})
</script>
<template>
  <SectionCard
    title="Portfolio theme"
    subtitle="Accent color and starting mode for the public portfolio. Changes apply to the live site when you publish — this editor does not change the dashboard's own appearance (use the sun/moon toggle in the top bar for that)."
  >
    <div class="grid gap-5 sm:grid-cols-2">
      <SelectField
        v-model="theme.defaultMode"
        label="Default mode (first-time visitors)"
        :options="[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
          { value: 'system', label: 'Follow system' },
        ]"
        :hint="`${modeHint} Visitors can switch with the portfolio's own toggle, and their choice is remembered in their browser — it then overrides this default.`"
      />
      <div>
        <label class="mb-1 block text-[13px] font-medium text-ink" for="accent-hue">
          Accent hue — {{ hue }}° ({{ hueName }})
        </label>
        <div class="flex items-center gap-3">
          <input id="accent-hue" :value="hue" type="range" min="0" max="360" step="1"
            class="min-w-0 flex-1"
            @input="setHue(Number(($event.target as HTMLInputElement).value))" />
          <input :value="hue" type="number" min="0" max="360" step="1"
            class="field w-20 flex-none" aria-label="Accent hue in degrees"
            @change="setHue(Number(($event.target as HTMLInputElement).value))" />
        </div>
        <div class="mt-1 flex justify-between text-[11px] text-muted">
          <span>0° red-pink</span><span>90° yellow</span><span>180° teal</span>
          <span>270° blue-violet</span><span>360°</span>
        </div>
        <p class="mt-1.5 text-xs text-muted">
          OKLCH hue, not the HSL wheel: red is near 29°, green near 145°, blue near 258°.
        </p>
      </div>
    </div>

    <div class="mt-5">
      <p class="mb-2 text-[13px] font-medium text-ink">Preset accents</p>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Preset accent hues">
        <button v-for="preset in presets" :key="preset.hue" type="button" role="radio"
          :aria-checked="hue === preset.hue"
          class="flex h-11 w-11 items-center justify-center rounded-full text-white transition-transform hover:scale-105"
          :style="{
            background: `oklch(0.47 0.15 ${preset.hue})`,
            boxShadow: hue === preset.hue
              ? '0 0 0 2px var(--surface), 0 0 0 4px var(--text)'
              : 'inset 0 0 0 1px rgb(0 0 0 / 0.12)',
          }"
          :aria-label="`Set accent to ${preset.name}, hue ${preset.hue} degrees`"
          :title="`${preset.name} — ${preset.hue}°`"
          @click="setHue(preset.hue)">
          <AppIcon v-if="hue === preset.hue" name="check" :size="18" />
        </button>
      </div>
      <p class="mt-1.5 text-xs text-muted">Swatches show the derived primary-button color for each hue.</p>
    </div>

    <p class="mt-6 text-[13px] font-medium text-ink">
      Portfolio preview — both modes, exactly as derived from {{ hue }}°
    </p>
    <div class="mt-2 grid gap-4 sm:grid-cols-2">
      <div class="overflow-hidden rounded-[14px] border" style="background: #f7f9fc; border-color: #dfe5ee; color: #0b1220">
        <div class="flex items-center justify-between border-b px-5 py-3" style="border-color: #dfe5ee; background: #ffffff">
          <span class="text-sm font-semibold">KH-<span :style="{ color: lightPalette.accent }">TECH</span></span>
          <span class="text-[11px] font-semibold uppercase tracking-wide" style="color: #5a6579">Light mode</span>
        </div>
        <div class="p-5">
          <p class="text-[11px] font-semibold uppercase tracking-[0.14em]" :style="{ color: lightPalette.accent }">UI/UX × Web &amp; Mobile</p>
          <p class="mt-1.5 text-xl font-semibold leading-snug tracking-[-0.01em]">
            We design interfaces <span :style="{ color: lightPalette.accent }">people love</span>
          </p>
          <span class="mt-2 block h-[3px] w-10" :style="{ background: lightPalette.accent2 }" aria-hidden="true" />
          <p class="mt-2.5 text-sm" style="color: #5a6579">Accent text, underline and chips follow the hue.</p>
          <div class="mt-3.5 flex flex-wrap items-center gap-2">
            <span class="inline-flex min-h-10 items-center rounded-[9px] px-4 py-2 text-sm font-medium text-white" :style="{ background: lightPalette.solid }">Primary button</span>
            <span class="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold"
              :style="{ background: lightPalette.soft, color: lightPalette.accent }">Featured chip</span>
          </div>
          <p class="mt-3 text-[11px] tabular-nums" style="color: #5a6579">
            accent {{ lightPalette.accent }} · button {{ lightPalette.solid }} · hover {{ lightPalette.solidHover }}
          </p>
        </div>
      </div>

      <div class="overflow-hidden rounded-[14px] border" style="background: #070b14; border-color: rgb(255 255 255 / 0.12); color: #edf2fb">
        <div class="flex items-center justify-between border-b px-5 py-3" style="border-color: rgb(255 255 255 / 0.1); background: #0c1322">
          <span class="text-sm font-semibold">KH-<span :style="{ color: darkPalette.accent }">TECH</span></span>
          <span class="text-[11px] font-semibold uppercase tracking-wide" style="color: #98a6bf">Dark mode</span>
        </div>
        <div class="p-5">
          <p class="text-[11px] font-semibold uppercase tracking-[0.14em]" :style="{ color: darkPalette.accent }">UI/UX × Web &amp; Mobile</p>
          <p class="mt-1.5 text-xl font-semibold leading-snug tracking-[-0.01em]">
            We design interfaces <span :style="{ color: darkPalette.accent }">people love</span>
          </p>
          <span class="mt-2 block h-[3px] w-10" :style="{ background: darkPalette.accent2 }" aria-hidden="true" />
          <p class="mt-2.5 text-sm" style="color: #98a6bf">Accent text, underline and chips follow the hue.</p>
          <div class="mt-3.5 flex flex-wrap items-center gap-2">
            <span class="inline-flex min-h-10 items-center rounded-[9px] px-4 py-2 text-sm font-medium text-white" :style="{ background: darkPalette.solid }">Primary button</span>
            <span class="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold"
              :style="{ background: darkPalette.soft, color: darkPalette.accent }">Featured chip</span>
          </div>
          <p class="mt-3 text-[11px] tabular-nums" style="color: #98a6bf">
            accent {{ darkPalette.accent }} · button {{ darkPalette.solid }} · hover {{ darkPalette.solidHover }}
          </p>
        </div>
      </div>
    </div>
    <p class="mt-3 text-xs leading-relaxed text-muted">
      The secondary accent (underline) is derived 40° around the wheel from your hue.
      Returning visitors keep the mode they chose with the portfolio toggle; the default
      mode above only decides where a first-time visitor starts. The dashboard itself
      keeps its fixed brand blue — its light/dark toggle is the sun/moon button in the top bar.
    </p>
  </SectionCard>
</template>
