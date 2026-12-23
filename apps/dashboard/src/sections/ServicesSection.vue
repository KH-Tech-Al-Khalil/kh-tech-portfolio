<script setup lang="ts">
import { emptyService } from '@kh-tech/shared'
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
    v-model:search="c.search.value" add-label="+ Add service" empty-text="No services match. Add one to get started."
    :count="state.content.services.length" :filtered-count="c.filtered.value.length" @add="c.add">
    <ItemCard v-for="{ item: s, index: i } in c.filtered.value" :key="s.id"
      :title="s.title" :subtitle="s.description" :badge="s.track"
      :open="c.openId.value === s.id" :is-first="i === 0" :is-last="i === state.content.services.length - 1"
      @toggle="c.toggle(s.id)" @up="c.move(i, -1)" @down="c.move(i, 1)" @duplicate="c.duplicate(i)" @remove="c.remove(i)">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="s.title" label="Title" :error="issueFor(`services[${i}].title`)" />
        <SelectField v-model="s.track" label="Track" :options="[
          { value: 'design', label: 'Design' }, { value: 'frontend', label: 'Front-end' }, { value: 'both', label: 'Both' }]" />
        <SelectField v-model="s.icon" label="Icon" :options="SERVICE_ICONS.map((v) => ({ value: v, label: v }))" />
        <TextField v-model="s.icon" label="Icon key (custom)" hint="Overrides the picker if you type a key the portfolio supports." />
        <TextAreaField v-model="s.description" label="Description" :rows="3" class="sm:col-span-2" :error="issueFor(`services[${i}].description`)" />
        <ListEditor v-model="s.points" label="Bullet points" class="sm:col-span-2" placeholder="Add a point…" />
      </div>
    </ItemCard>
  </CollectionShell>
</template>
