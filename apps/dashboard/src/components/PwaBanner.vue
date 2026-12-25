<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import {
  applyUpdate, canInstall, dismissInstall, isOnline, promptInstall,
  showIosInstallHelp, updateAvailable,
} from '../lib/pwa'
</script>

<template>
  <!-- Offline notice: drafts keep working, publishing needs a connection. -->
  <div v-if="!isOnline" class="glass-soft mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm" role="status">
    <AppIcon name="wifi-off" :size="20" class="text-amber-500" />
    <p class="flex-1">
      You're offline. Editing and drafts work as usual — publishing to GitHub needs a connection.
    </p>
  </div>

  <!-- Install prompt (Android/Chrome captures beforeinstallprompt). -->
  <div v-if="canInstall" class="glass mb-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm">
    <AppIcon name="smartphone" :size="22" />
    <p class="min-w-48 flex-1">
      <strong>Install KH-TECH Dashboard</strong> on this device for full-screen,
      offline-ready portfolio management.
    </p>
    <button type="button" class="btn-accent min-h-11 rounded-xl px-4 py-2 font-medium" @click="promptInstall"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Install app</span></button>
    <button type="button" class="icon-btn" aria-label="Dismiss install prompt" @click="dismissInstall"><AppIcon name="x" :size="16" /></button>
  </div>

  <!-- iOS Safari has no install prompt: explain the manual route. -->
  <div v-else-if="showIosInstallHelp" class="glass mb-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm">
    <AppIcon name="smartphone" :size="22" />
    <p class="min-w-48 flex-1">
      <strong>Install KH-TECH Dashboard:</strong> tap Safari's Share button,
      then <strong>Add to Home Screen</strong>.
    </p>
    <button type="button" class="icon-btn" aria-label="Dismiss install help" @click="dismissInstall"><AppIcon name="x" :size="16" /></button>
  </div>

  <!-- New deploy waiting: let the user choose when to reload. -->
  <div v-if="updateAvailable"
    class="pwa-update-banner glass fixed z-40 flex w-[min(92vw,380px)] items-center gap-3 rounded-2xl p-3.5 text-sm shadow-lg"
    role="status">
    <AppIcon name="sparkles" :size="20" class="shrink-0" />
    <p class="min-w-0 flex-1">A new dashboard version is ready. Your draft is saved locally.</p>
    <button type="button" class="btn-accent min-h-11 shrink-0 rounded-xl px-3.5 py-2 font-medium" @click="applyUpdate">
      Reload
    </button>
  </div>
</template>
