<script setup lang="ts">
import SectionCard from '../components/SectionCard.vue'
import TextField from '../components/TextField.vue'
import ImageField from '../components/ImageField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import ToggleField from '../components/ToggleField.vue'
import ListEditor from '../components/ListEditor.vue'
import PairListEditor from '../components/PairListEditor.vue'
import SocialsEditor from '../components/SocialsEditor.vue'
import { computed } from 'vue'
import { issueFor, state } from '../lib/store'
// Computed: Load/import/reset replaces state.content wholesale.
const site = computed(() => state.content.site)
</script>
<template>
  <div class="space-y-4">
    <SectionCard title="Brand & hero" subtitle="The first thing visitors see.">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="site.brandName" label="Brand name" placeholder="KH" :error="issueFor('site.brandName')" />
        <TextField v-model="site.brandSuffix" label="Brand suffix" placeholder="TECH" />
        <ImageField v-model="site.logo" label="Logo" :error="issueFor('site.logo')" hint="Shown in the portfolio header, footer and hero. Clear it to fall back to the solid initial mark." class="sm:col-span-2" />
        <TextField v-model="site.tagline" label="Tagline" hint="Shown in the footer and the hero side panel." class="sm:col-span-2" />
        <TextField v-model="site.heroEyebrow" label="Hero eyebrow (small line above headline)" class="sm:col-span-2" />
        <TextField v-model="site.heroTitleTop" label="Hero headline — top line" :error="issueFor('site.heroTitleTop')" />
        <TextField v-model="site.heroTitleAccent" label="Hero headline — accent-colored words" />
        <TextField v-model="site.heroTitleBottom" label="Hero headline — bottom line" class="sm:col-span-2" />
        <TextAreaField v-model="site.heroLead" label="Hero lead paragraph" :rows="4" class="sm:col-span-2" />
      </div>
      <div class="glass mt-5 rounded-[12px] p-5 text-center">
        <p class="mb-3 text-left text-xs font-semibold uppercase tracking-wide text-muted">Hero preview</p>
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-muted">{{ site.heroEyebrow || 'Eyebrow' }}</p>
        <p class="mt-2 text-2xl font-semibold leading-tight tracking-[-0.01em] sm:text-3xl">
          {{ site.heroTitleTop }} <span class="gradient-text">{{ site.heroTitleAccent }}</span><br />{{ site.heroTitleBottom }}
        </p>
        <p class="mx-auto mt-2 max-w-xl text-sm text-muted">{{ site.heroLead }}</p>
      </div>
    </SectionCard>

    <SectionCard title="Contact & availability">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="site.email" label="Email" type="email" placeholder="hello@…" :error="issueFor('site.email')" />
        <TextField v-model="site.phone" label="Phone" type="tel" placeholder="+963 …" />
        <TextField v-model="site.location" label="Location" class="sm:col-span-2" />
        <TextField v-model="site.availability" label="Availability text" placeholder="Available for new projects — Q1 2027" />
        <ToggleField v-model="site.availabilityOpen" label="Open for work" hint="Shows the green dot next to the availability text. The text itself is shown either way." />
        <TextField v-model="site.footerNote" label="Footer note" class="sm:col-span-2" />
      </div>
    </SectionCard>

    <SectionCard title="Stats, clients & marquee">
      <div class="space-y-5">
        <PairListEditor v-model="site.stats" label="Stats" value-label="e.g. 100%" item-label="e.g. Responsive builds" />
        <ListEditor v-model="site.clients" label="Clients" placeholder="Add a client name…" hint="Shown as a client strip on the portfolio home page. Leave empty to hide the client list." />
        <ListEditor v-model="site.marquee" label="Marquee items" placeholder="Add a skill/tool…" hint="Scrolling strip under the hero." />
      </div>
    </SectionCard>

    <SectionCard title="Social links" subtitle="Full https:// URLs only. Leave blank to hide a network.">
      <SocialsEditor :model-value="site.socials" base-path="site" />
    </SectionCard>
  </div>
</template>
