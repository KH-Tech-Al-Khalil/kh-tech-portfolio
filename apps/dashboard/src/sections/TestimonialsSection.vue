<script setup lang="ts">
import { emptyTestimonial } from '@kh-tech/shared'
import AppIcon from '../components/AppIcon.vue'
import CollectionShell from '../components/CollectionShell.vue'
import ItemCard from '../components/ItemCard.vue'
import TextField from '../components/TextField.vue'
import TextAreaField from '../components/TextAreaField.vue'
import ImageField from '../components/ImageField.vue'
import { useCollection } from '../composables/useCollection'
import { issueFor, state } from '../lib/store'

const c = useCollection(() => state.content.testimonials, {
  searchText: (t) => `${t.name} ${t.company} ${t.quote}`,
  label: (t) => t.name,
  idPrefix: 'quote',
  create: (order) => emptyTestimonial(order),
})
</script>
<template>
  <CollectionShell title="Testimonials" subtitle="Client quotes shown on the site."
    v-model:search="c.search.value" add-label="Add testimonial" empty-text="No testimonials match."
    :count="state.content.testimonials.length" :filtered-count="c.filtered.value.length" @add="c.add">
    <ItemCard v-for="({ item: t, index: i }, pos) in c.filtered.value" :key="t.id"
      :title="t.name" :subtitle="t.quote" :badge="t.rating ? `${t.rating}/5` : 'no rating'" :badge-icon="t.rating ? 'star' : undefined"
      :open="c.openId.value === t.id" :is-first="pos === 0" :is-last="pos === c.filtered.value.length - 1"
      @toggle="c.toggle(t.id)" @up="c.move(i, -1)" @down="c.move(i, 1)" @duplicate="c.duplicate(i)" @remove="c.remove(i)">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextAreaField v-model="t.quote" label="Quote" :rows="4" class="sm:col-span-2" :error="issueFor(`testimonials[${i}].quote`)" />
        <TextField v-model="t.name" label="Name" :error="issueFor(`testimonials[${i}].name`)" />
        <TextField v-model="t.role" label="Role" placeholder="Product Manager" />
        <TextField v-model="t.company" label="Company" />
        <div>
          <span class="mb-1 block text-[13px] font-medium text-ink">Rating</span>
          <div class="flex items-center gap-1" role="radiogroup" aria-label="Rating">
            <button v-for="n in 5" :key="n" type="button" role="radio" :aria-checked="t.rating === n"
              class="flex h-11 w-11 items-center justify-center rounded-[9px] leading-none transition-colors hover:bg-surface-2"
              :class="n <= t.rating ? 'text-amber-400' : 'text-muted'" :aria-label="`${n} star${n > 1 ? 's' : ''}`"
              @click="t.rating = t.rating === n ? 0 : n"><AppIcon name="star" :size="22" :filled="n <= t.rating" /></button>
            <span class="ml-2 text-xs text-muted">{{ t.rating ? `${t.rating}/5 — tap the same star again to clear` : 'No rating shown' }}</span>
          </div>
        </div>
        <ImageField v-model="t.avatar" label="Avatar" subdir="testimonials" class="sm:col-span-2" :error="issueFor(`testimonials[${i}].avatar`)" hint="Optional. Leave empty to show no avatar (initials are not shown for testimonials)." />
      </div>
    </ItemCard>
  </CollectionShell>
</template>
