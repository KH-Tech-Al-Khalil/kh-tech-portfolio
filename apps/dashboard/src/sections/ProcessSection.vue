<script setup lang="ts">
import { emptyProcessStep } from '@kh-tech/shared'
import CollectionShell from '../components/CollectionShell.vue'
import ItemCard from '../components/ItemCard.vue'
import TextField from '../components/TextField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import { useCollection } from '../composables/useCollection'
import { issueFor, state } from '../lib/store'

const c = useCollection(() => state.content.process, {
  searchText: (s) => `${s.number} ${s.title} ${s.description}`,
  label: (s) => s.title,
  idPrefix: 'step',
  create: (order) => emptyProcessStep(order),
})
function renumber() {
  state.content.process.forEach((s, i) => { s.number = String(i + 1).padStart(2, '0') })
}
</script>
<template>
  <CollectionShell title="Process" subtitle="How a project runs, step by step."
    v-model:search="c.search.value" add-label="+ Add step" empty-text="No process steps match."
    :count="state.content.process.length" :filtered-count="c.filtered.value.length" @add="c.add">
    <template #filters>
      <button type="button" class="rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20" @click="renumber">Renumber 01, 02, 03…</button>
    </template>
    <ItemCard v-for="{ item: s, index: i } in c.filtered.value" :key="s.id"
      :title="`${s.number} — ${s.title}`" :subtitle="s.description" :badge="s.duration || undefined"
      :open="c.openId.value === s.id" :is-first="i === 0" :is-last="i === state.content.process.length - 1"
      @toggle="c.toggle(s.id)" @up="c.move(i, -1)" @down="c.move(i, 1)" @duplicate="c.duplicate(i)" @remove="c.remove(i)">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="s.number" label="Number" placeholder="01" />
        <TextField v-model="s.duration" label="Duration" placeholder="1–3 weeks" />
        <TextField v-model="s.title" label="Title" class="sm:col-span-2" :error="issueFor(`process[${i}].title`)" />
        <TextAreaField v-model="s.description" label="Description" :rows="3" class="sm:col-span-2" />
      </div>
    </ItemCard>
  </CollectionShell>
</template>
