<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue'
import { confirmState, settleConfirm } from '../lib/store'

const dialogRef = ref<HTMLElement | null>(null)
const cancelRef = ref<HTMLButtonElement | null>(null)
const confirmRef = ref<HTMLButtonElement | null>(null)
const titleId = useId()
const messageId = useId()
let opener: HTMLElement | null = null

watch(() => confirmState.open, async (open) => {
  if (open) {
    // Remember who opened the dialog so focus returns there on close.
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    // Safe default: destructive actions start focus on Cancel.
    ;(confirmState.danger ? cancelRef.value : confirmRef.value)?.focus()
  } else if (opener) {
    const target = opener
    opener = null
    // The opener may have been removed by the confirmed action.
    if (target.isConnected) target.focus()
  }
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    settleConfirm(false)
    return
  }
  if (event.key !== 'Tab' || !dialogRef.value) return
  // Focus trap: keep Tab / Shift+Tab cycling inside the dialog.
  const focusable = [...dialogRef.value.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((el) => el.getClientRects().length > 0)
  if (!focusable.length) { event.preventDefault(); return }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>
<template>
  <Teleport to="body">
    <div v-if="confirmState.open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="settleConfirm(false)" @keydown="onKeydown">
      <div ref="dialogRef" role="dialog" aria-modal="true"
        :aria-labelledby="titleId" :aria-describedby="messageId"
        class="glass w-full max-w-md rounded-2xl p-6 text-ink shadow-[var(--shadow-pop)]">
        <h2 :id="titleId" class="text-base font-semibold tracking-[-0.01em]">{{ confirmState.title }}</h2>
        <p :id="messageId" class="mt-2 text-sm leading-relaxed text-muted">{{ confirmState.message }}</p>
        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button ref="cancelRef" type="button"
            class="btn-secondary px-4 py-2"
            @click="settleConfirm(false)">Cancel</button>
          <button ref="confirmRef" type="button"
            class="min-h-11 rounded-[9px] px-4 py-2 text-sm font-medium text-white"
            :class="confirmState.danger ? 'bg-red-600 hover:bg-red-700' : 'btn-accent'"
            @click="settleConfirm(true)">{{ confirmState.confirmLabel }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
