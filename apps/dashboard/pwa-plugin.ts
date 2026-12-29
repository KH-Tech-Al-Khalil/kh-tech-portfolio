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
 * The service worker itself: precaches only the app shell (index,
 * entry chunk + its static imports, CSS, latin font, logo — NOT the
 * lazy section chunks, the other font subsets, or the ~1.3 MB of
 * 1024px icons), cache-first for hashed assets/icons at runtime (so
 * a section chunk is cached after its first visit and then works
 * offline), stale-while-revalidate for other same-origin GETs,
 * network-first for navigations with an offline shell fallback, and
 * NEVER touches cross-origin requests (api.github.com publishing,
 * avatars and portfolio images must always hit the network / browser
 * HTTP cache — no opaque-response caching), /login, /auth/* or
 * /api/* (auth and license responses are never cached), or non-GET
 * requests.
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
// precache or at runtime. The content-type must also match the file
// extension: the SPA fallback answers unknown paths (e.g. a stale lazy
// chunk name after a deploy) with index.html + 200, and caching that
// HTML under a .js URL would poison the chunk until the next deploy.
const TYPE_BY_EXT = [
  [/\\.m?js$/, /javascript|ecmascript/],
  [/\\.css$/, /text\\/css/],
  [/\\.woff2$/, /font|woff/],
  [/\\.(png|jpe?g|webp|gif|avif|svg)$/, /^image\\//],
  [/\\.webmanifest$/, /json|manifest/],
  [/\\.html$/, /text\\/html/],
]
const cacheable = (response) => {
  if (!response.ok || response.redirected) return false
  const finalUrl = new URL(response.url)
  if (finalUrl.origin !== self.location.origin) return false
  if (finalUrl.pathname === '/login' ||
      finalUrl.pathname.startsWith('/auth/') ||
      finalUrl.pathname.startsWith('/api/')) return false
  const type = response.headers.get('content-type') || ''
  for (const [ext, expected] of TYPE_BY_EXT) {
    if (ext.test(finalUrl.pathname)) return expected.test(type)
  }
  return true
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
  // Same-origin only: api.github.com (load/publish/identity/allowlist),
  // GitHub avatars and portfolio-site images always go straight to the
  // network / browser HTTP cache. Cross-origin responses are never
  // stored here (opaque entries are unverifiable and quota-heavy).
  if (url.origin !== self.location.origin) return

  // Login gate + license API (Pages Functions): /login, /auth/* and
  // /api/* are network-only. Never intercept or cache them — auth,
  // allowlist-adjacent and license data must stay authoritative, and a
  // cached login page would poison the app shell.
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

  // Hashed build assets (entry, lazy section chunks, fonts, logo) and
  // icons are immutable per deploy and the cache is versioned per
  // deploy: cache-first, filling the cache on first use. This is what
  // makes a visited section available offline without precaching
  // every section (and every font subset / 1024px icon) up front.
  const immutable = url.pathname.includes('/assets/') ||
    url.pathname.includes('/icons/') ||
    /\\.(m?js|css|woff2|png|jpe?g|webp|gif|avif|svg)$/.test(url.pathname)
  if (immutable) {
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
    return
  }

  // Everything else same-origin (manifest, …): stale-while-revalidate
  // so repeat loads are instant but never stuck on a stale copy.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request).then((response) => {
        if (cacheable(response)) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
      return cached || network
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
      // Precache ONLY the offline shell: index + manifest, the entry
      // chunk and everything it statically imports, the CSS, the
      // latin font subset (English-only UI; other subsets runtime-
      // cache if ever used) and the logo. Lazy section chunks, the
      // remaining font subsets and the 1024px icons (~1.3 MB) are
      // runtime-cached on first use instead of taxing every install.
      const shellChunks = new Set<string>()
      const visit = (name: string) => {
        if (shellChunks.has(name)) return
        const item = bundle[name]
        if (!item || item.type !== 'chunk') return
        shellChunks.add(name)
        for (const dep of item.imports) visit(dep)
      }
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk' && item.isEntry) visit(name)
      }
      const shellAssets = Object.keys(bundle).filter((name) =>
        shellChunks.has(name) ||
        name.endsWith('.css') ||
        /inter-latin-wght-normal-[^/]+\.woff2$/.test(name) ||
        /(^|\/)logo-[^/]+\.png$/.test(name))
      const precache = [...new Set([
        './',
        './index.html',
        './manifest.webmanifest',
        ...shellAssets.sort().map((name) => `./${name}`),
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
