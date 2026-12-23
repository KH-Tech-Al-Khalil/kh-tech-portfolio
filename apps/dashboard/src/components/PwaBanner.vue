<script setup lang="ts">
import {
  applyUpdate, canInstall, dismissInstall, isOnline, promptInstall,
  showIosInstallHelp, updateAvailable,
} from '../lib/pwa'
</script>

<template>
  <!-- Offline notice: drafts keep working, publishing needs a connection. -->
  <div v-if="!isOnline" class="glass-soft mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm" role="status">
    <span aria-hidden="true">📴</span>
    <p class="flex-1">
      You're offline. Editing and drafts work as usual — publishing to GitHub needs a connection.
    </p>
  </div>

  <!-- Install prompt (Android/Chrome captures beforeinstallprompt). -->
  <div v-if="canInstall" class="glass mb-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm">
    <span class="text-lg" aria-hidden="true">📱</span>
    <p class="min-w-48 flex-1">
      <strong>Install KH-TECH Dashboard</strong> on this device for full-screen,
      offline-ready portfolio management.
    </p>
    <button type="button" class="btn-accent rounded-xl px-4 py-2 font-medium" @click="promptInstall">
      Install app
    </button>
    <button type="button" class="icon-btn" aria-label="Dismiss install prompt" @click="dismissInstall">✕</button>
  </div>

  <!-- iOS Safari has no install prompt: explain the manual route. -->
  <div v-else-if="showIosInstallHelp" class="glass mb-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm">
    <span class="text-lg" aria-hidden="true">📱</span>
    <p class="min-w-48 flex-1">
      <strong>Install KH-TECH Dashboard:</strong> tap Safari's Share button,
      then <strong>Add to Home Screen</strong>.
    </p>
    <button type="button" class="icon-btn" aria-label="Dismiss install help" @click="dismissInstall">✕</button>
  </div>

  <!-- New deploy waiting: let the user choose when to reload. -->
  <div v-if="updateAvailable"
    class="glass fixed bottom-4 left-4 z-50 flex w-[min(92vw,380px)] items-center gap-3 rounded-2xl p-3.5 text-sm shadow-lg"
    role="status">
    <span aria-hidden="true">✨</span>
    <p class="flex-1">A new dashboard version is ready. Your draft is saved locally.</p>
    <button type="button" class="btn-accent shrink-0 rounded-xl px-3.5 py-2 font-medium" @click="applyUpdate">
      Reload
    </button>
  </div>
</template>
