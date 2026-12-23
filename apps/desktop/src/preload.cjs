'use strict'

/*
 * Minimal preload: the dashboard UI needs no Node/Electron APIs (it talks
 * to api.github.com with fetch and persists to localStorage), so nothing
 * privileged is exposed. This read-only marker only lets the renderer —
 * or a future feature — detect that it is running in the desktop shell.
 * contextIsolation stays on and nodeIntegration stays off (see main.cjs).
 */

const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('khTechDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  versions: Object.freeze({
    electron: process.versions.electron || '',
    chrome: process.versions.chrome || '',
  }),
}))
