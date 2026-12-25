import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import type { Plugin } from 'vite'

/*
 * Minimal hand-rolled PWA support for the dashboard (no dependency):
 *
 *  - Copies the dashboard's own icons (apps/dashboard/assets/*.png,
 *    1024×1024 — relocated there when the Expo mobile app was archived
 *    to the archive/mobile-app branch) into dist/icons/ at build time.
 *    A 1024px icon covers
 *    Chrome's installability thresholds (≥144px required, 512px
 *    recommended) and is downscaled by the browser as needed.
 *  - Generates dist/sw.js with a precache list built from the actual
 *    emitted (hashed) assets and a cache version derived from them, so
 *    every deploy is a new service-worker version and stale shells are
 *    cleaned up on activate.
 *
 * The service worker itself: precaches the app shell, cache-first for
 * hashed assets, network-first for navigations with an offline shell
 * fallback, and NEVER touches cross-origin requests (api.github.com
 * publishing must always hit the network) or non-GET requests.
 */

const ICON_SOURCES: Record<string, string> = {
  'icons/icon-1024.png': './assets/icon.png',
  'icons/maskable-1024.png': './assets/adaptive-icon.png',
  'icons/apple-touch-icon.png': './assets/icon.png',
}

function iconPath(rel: string): string {
  return fileURLToPath(new URL(rel, import.meta.url))
}

function serviceWorkerSource(version: string, precache: string[]): string {
  return `/* KH-TECH Dashboard service worker — generated at build time. */
const VERSION = ${JSON.stringify(version)}
const CACHE = 'kh-tech-dashboard-' + VERSION
const PRECACHE = ${JSON.stringify(precache, null, 2)}

// Only same-origin, non-redirected, successful responses are cacheable,
// so the login page (gate redirect) can never enter the cache — during
// precache or at runtime.
const cacheable = (response) => {
  if (!response.ok || response.redirected) return false
  const finalUrl = new URL(response.url)
  return finalUrl.origin === self.location.origin &&
    finalUrl.pathname !== '/login' &&
    !finalUrl.pathname.startsWith('/auth/') &&
    !finalUrl.pathname.startsWith('/api/')
}

self.addEventListener('install', (event) => {
  // Fetch + verify each precache entry individually instead of the
  // atomic cache.addAll: one redirected/failed entry (e.g. './'
  // bouncing to /login on an expired gate session) must neither
  // poison the cache with the login page nor fail the whole install.
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.allSettled(
      PRECACHE.map(async (url) => {
        const response = await fetch(url, { cache: 'reload', credentials: 'same-origin' })
        if (cacheable(response)) await cache.put(url, response)
      }),
    )),
  )
  // No skipWaiting here: updates wait until the user accepts the
  // in-app "update available" prompt (message below), so the UI never
  // swaps silently mid-edit. First install activates immediately.
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Same-origin only: api.github.com (load/publish) and any other
  // cross-origin request always go straight to the network.
  if (url.origin !== self.location.origin) return

  // Login gate (Pages Functions): /login and /auth/* are network-only.
  // Never intercept or cache them — a cached login page would poison the
  // app shell and break the installed PWA.
  if (url.pathname === '/login' || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/api/')) return

  // When the gate session has expired, navigations redirect to /login.
  // The cacheable() check above keeps the login page from overwriting
  // the cached app shell. Offline, the cached shell still opens
  // (device-local drafts keep working); the gate is re-checked on the
  // next online navigation.

  if (request.mode === 'navigate') {
    // Network-first so a fresh deploy is picked up immediately when
    // online; offline, serve the cached app shell.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (cacheable(response)) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy))
          }
          return response
        })
        .catch(async () => {
          const cache = await caches.open(CACHE)
          return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error()
        }),
    )
    return
  }

  // Hashed build assets and icons are immutable per deploy: cache-first.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (cacheable(response)) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
    }),
  )
})
`
}

export function pwaPlugin(): Plugin {
  return {
    name: 'kh-tech-dashboard-pwa',
    // Serve the icons in dev too, so the manifest resolves locally.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/\/(icons\/(?:icon-1024|maskable-1024|apple-touch-icon)\.png)(?:\?.*)?$/)
        if (!match) return next()
        try {
          const body = readFileSync(iconPath(ICON_SOURCES[match[1]]))
          res.setHeader('Content-Type', 'image/png')
          res.end(body)
        } catch {
          next()
        }
      })
    },
    generateBundle(_options, bundle) {
      for (const [fileName, rel] of Object.entries(ICON_SOURCES)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(iconPath(rel)) })
      }
      const assets = Object.keys(bundle)
        .filter((name) => !name.endsWith('.map'))
        .map((name) => `./${name}`)
        .sort()
      const precache = [...new Set([
        './',
        './index.html',
        './manifest.webmanifest',
        ...Object.keys(ICON_SOURCES).map((name) => `./${name}`),
        ...assets,
      ])]
      // Version hashes file CONTENTS, not just names: the manifest
      // (public/, copied verbatim) and the icons keep fixed file
      // names, so a name-only hash would miss icon/manifest changes
      // and the old service worker would keep serving them.
      const hash = createHash('sha256').update(precache.join('\n'))
      for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        hash.update(name)
        hash.update(item.type === 'chunk' ? item.code : item.source)
      }
      for (const rel of new Set(Object.values(ICON_SOURCES))) {
        hash.update(readFileSync(iconPath(rel)))
      }
      try {
        hash.update(readFileSync(iconPath('./public/manifest.webmanifest')))
      } catch { /* no manifest in this build — precache list still hashed */ }
      const version = hash.digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: serviceWorkerSource(version, precache),
      })
    },
  }
}
