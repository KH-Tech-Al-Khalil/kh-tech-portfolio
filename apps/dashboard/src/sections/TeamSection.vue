<script setup lang="ts">
import { emptyTeamMember, initialsOf } from '@kh-tech/shared'
import CollectionShell from '../components/CollectionShell.vue'
import ItemCard from '../components/ItemCard.vue'
import TextField from '../components/TextField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import SelectField from '../components/SelectField.vue'
import ListEditor from '../components/ListEditor.vue'
import ImageField from '../components/ImageField.vue'
import SocialsEditor from '../components/SocialsEditor.vue'
import { useCollection } from '../composables/useCollection'
import { issueFor, state } from '../lib/store'

const c = useCollection(() => state.content.team, {
  searchText: (m) => `${m.name} ${m.role} ${m.location} ${m.skills.join(' ')}`,
  label: (m) => m.name,
  idPrefix: 'member',
  create: (order) => emptyTeamMember(order),
})
</script>
<template>
  <CollectionShell title="Team" subtitle="The people behind KH-TECH."
    v-model:search="c.search.value" add-label="+ Add member" empty-text="No team members match."
    :count="state.content.team.length" :filtered-count="c.filtered.value.length" @add="c.add">
    <ItemCard v-for="{ item: m, index: i } in c.filtered.value" :key="m.id"
      :title="m.name" :subtitle="`${m.role}${m.location ? ' · ' + m.location : ''}`" :badge="m.track"
      :open="c.openId.value === m.id" :is-first="i === 0" :is-last="i === state.content.team.length - 1"
      @toggle="c.toggle(m.id)" @up="c.move(i, -1)" @down="c.move(i, 1)" @duplicate="c.duplicate(i)" @remove="c.remove(i)">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="m.name" label="Name" :error="issueFor(`team[${i}].name`)" />
        <TextField v-model="m.role" label="Role" placeholder="UI/UX Designer" :error="issueFor(`team[${i}].role`)" />
        <SelectField v-model="m.track" label="Track" :options="[{ value: 'design', label: 'Design' }, { value: 'frontend', label: 'Front-end' }]" />
        <TextField v-model="m.location" label="Location" placeholder="Hama, Syria" />
        <TextAreaField v-model="m.bio" label="Bio" :rows="4" class="sm:col-span-2" :error="issueFor(`team[${i}].bio`)" />
        <div class="flex items-end gap-3">
          <div class="flex h-16 w-16 flex-none items-center justify-center rounded-full text-xl font-bold text-white"
            :style="{ background: `linear-gradient(135deg, hsl(${m.hue} 85% 55%), hsl(${(m.hue + 60) % 360} 85% 50%))` }">
            {{ m.initials || initialsOf(m.name) || '?' }}
          </div>
          <div class="flex-1">
            <TextField v-model="m.initials" label="Initials" :placeholder="initialsOf(m.name) || 'KS'" hint="Shown when no photo. Blank = auto from name." />
          </div>
        </div>
        <div>
          <label class="mb-1 block text-[13px] font-medium opacity-80" :for="`hue-${m.id}`">Avatar hue — {{ m.hue }}°</label>
          <input :id="`hue-${m.id}`" v-model.number="m.hue" type="range" min="0" max="360" step="1" class="w-full" />
        </div>
        <ImageField v-model="m.photo" label="Photo" subdir="team" class="sm:col-span-2" hint="Leave empty to use the initials avatar." />
        <ListEditor v-model="m.skills" label="Skills" class="sm:col-span-2" placeholder="Add a skill…" />
        <div class="sm:col-span-2">
          <span class="mb-2 block text-[13px] font-medium opacity-80">Social links</span>
          <SocialsEditor :model-value="m.socials" />
        </div>
      </div>
    </ItemCard>
  </CollectionShell>
</template>
