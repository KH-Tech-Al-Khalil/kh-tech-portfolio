import { computed, ref, type Ref } from 'vue'
import { duplicateItem, moveItem, removeItem } from '../lib/helpers'
import { askConfirm, toast } from '../lib/store'

/**
 * Shared list behaviour for collection editors: search filtering (keeping
 * original indices), expand/collapse, add/duplicate/delete/reorder.
 */
export function useCollection<T extends { id: string; order: number }>(
  list: () => T[],
  opts: {
    searchText: (item: T) => string
    label: (item: T) => string
    idPrefix: string
    create: (order: number) => T
  },
) {
  const search = ref('')
  const openId = ref<string | null>(null)

  const filtered = computed(() => {
    const q = search.value.trim().toLowerCase()
    return list()
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !q || opts.searchText(item).toLowerCase().includes(q))
  })

  function add() {
    // Order after the current maximum, not the length: imported content
    // can have sparse orders where length would collide with an item.
    const nextOrder = list().reduce((max, item) => Math.max(max, item.order), -1) + 1
    const item = opts.create(nextOrder)
    list().push(item)
    openId.value = item.id
    search.value = ''
  }
  function duplicate(index: number) {
    const copy = duplicateItem(list(), index, opts.idPrefix)
    openId.value = copy.id
    toast('success', `Duplicated “${opts.label(copy) || 'item'}”.`)
  }
  async function remove(index: number) {
    const item = list()[index]
    if (!(await askConfirm({
      title: `Delete “${opts.label(item) || 'this item'}”?`,
      message: 'It will be removed from the editor. Nothing changes on the live site until you publish.',
      confirmLabel: 'Delete', danger: true,
    }))) return
    removeItem(list(), index)
    if (openId.value === item.id) openId.value = null
  }
  function move(index: number, dir: -1 | 1) {
    // While a search filter is active, swap with the next VISIBLE item.
    // Moving by raw index would swap with a hidden item and look like
    // the button did nothing (or made the item jump unpredictably).
    if (search.value.trim()) {
      const visible = filtered.value
      const pos = visible.findIndex((entry) => entry.index === index)
      const target = visible[pos + dir]
      if (pos === -1 || !target) return
      const items = list()
      const [item] = items.splice(index, 1)
      items.splice(target.index, 0, item)
      items.forEach((it, i) => { it.order = i })
      return
    }
    moveItem(list(), index, dir)
  }
  function toggle(id: string) { openId.value = openId.value === id ? null : id }

  return { search, openId, filtered, add, duplicate, remove, move, toggle }
}

export type Collection<T extends { id: string; order: number }> = ReturnType<typeof useCollection<T>>
export type { Ref }
