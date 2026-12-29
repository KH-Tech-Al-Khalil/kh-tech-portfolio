<script setup lang="ts">
import { emptyService } from '@kh-tech/shared'
import AppIcon from '../components/AppIcon.vue'
import CollectionShell from '../components/CollectionShell.vue'
import ItemCard from '../components/ItemCard.vue'
import TextField from '../components/TextField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import SelectField from '../components/SelectField.vue'
import ListEditor from '../components/ListEditor.vue'
import { useCollection } from '../composables/useCollection'
import { SERVICE_ICONS } from '../lib/helpers'
import { issueFor, state } from '../lib/store'

const c = useCollection(() => state.content.services, {
  searchText: (s) => `${s.title} ${s.description} ${s.track}`,
  label: (s) => s.title,
  idPrefix: 'svc',
  create: (order) => emptyService(order),
})
</script>
<template>
  <CollectionShell title="Services" subtitle="What KH-TECH offers. Order here is the order on the site."
    v-model:search="c.search.value" add-label="Add service" empty-text="No services match. Add one to get started."
    :count="state.content.services.length" :filtered-count="c.filtered.value.length" @add="c.add">
    <ItemCard v-for="({ item: s, index: i }, pos) in c.filtered.value" :key="s.id"
      :title="s.title" :subtitle="s.description" :badge="s.track"
      :open="c.openId.value === s.id" :is-first="pos === 0" :is-last="pos === c.filtered.value.length - 1"
      @toggle="c.toggle(s.id)" @up="c.move(i, -1)" @down="c.move(i, 1)" @duplicate="c.duplicate(i)" @remove="c.remove(i)">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="s.title" label="Title" :error="issueFor(`services[${i}].title`)" />
        <SelectField v-model="s.track" label="Track" hint="Shown as the service category label on the home page." :options="[
          { value: 'design', label: 'Design' }, { value: 'frontend', label: 'Front-end' }, { value: 'both', label: 'Both' }]" />
        <div class="sm:col-span-2">
          <span class="mb-1.5 block text-[13px] font-medium text-ink">Icon</span>
          <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Service icon">
            <button v-for="v in SERVICE_ICONS" :key="v" type="button" role="radio" :aria-checked="s.icon === v"
              class="flex h-11 w-11 items-center justify-center rounded-[9px] border transition-colors hover:bg-surface-2"
              :class="s.icon === v ? 'btn-accent border-transparent' : 'border-line bg-surface text-muted hover:text-ink'"
              :title="v" :aria-label="`Icon ${v}`" @click="s.icon = v">
              <AppIcon :name="v" :size="20" />
            </button>
          </div>
          <p v-if="SERVICE_ICONS.includes(s.icon as never)" class="mt-1.5 text-xs text-muted">Selected: <span class="font-mono">{{ s.icon }}</span> — rendered on the site exactly as shown.</p>
          <p v-else class="mt-1.5 text-xs text-amber-600 dark:text-amber-400">Stored icon <span class="font-mono">{{ s.icon }}</span> is not in the icon set — the site falls back to a generic icon. Pick one above to fix it.</p>
        </div>
        <TextAreaField v-model="s.description" label="Description" :rows="3" class="sm:col-span-2" :error="issueFor(`services[${i}].description`)" />
        <ListEditor v-model="s.points" label="Bullet points" class="sm:col-span-2" placeholder="Add a point…" />
      </div>
    </ItemCard>
  </CollectionShell>
</template>
