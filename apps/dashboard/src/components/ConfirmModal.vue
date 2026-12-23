<script setup lang="ts">
import { confirmState, settleConfirm } from '../lib/store'
</script>
<template>
  <Teleport to="body">
    <div v-if="confirmState.open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog" aria-modal="true" :aria-label="confirmState.title" @click.self="settleConfirm(false)">
      <div class="glass w-full max-w-md rounded-3xl p-6 text-slate-900 dark:text-slate-100">
        <h3 class="text-lg font-semibold">{{ confirmState.title }}</h3>
        <p class="mt-2 text-sm opacity-75">{{ confirmState.message }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium" @click="settleConfirm(false)">Cancel</button>
          <button type="button" class="rounded-xl px-4 py-2 text-sm font-medium text-white"
            :class="confirmState.danger ? 'bg-red-500 hover:bg-red-600' : 'btn-accent'"
            @click="settleConfirm(true)">{{ confirmState.confirmLabel }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
