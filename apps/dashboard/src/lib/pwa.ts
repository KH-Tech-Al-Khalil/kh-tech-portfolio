import { ref } from 'vue'

/*
 * PWA glue for the dashboard: service-worker registration + update
 * prompt, install prompt capture, standalone/iOS detection, and an
 * online/offline indicator. Everything is a no-op where unsupported
 * (Electron file://, dev server, older browsers).
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'kh-tech-dashboard-install-dismissed-at'
const DISMISS_DAYS = 14

export const isOnline = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
export const canInstall = ref(false)
export const updateAvailable = ref(false)

export const isStandalone =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari home-screen apps
    (navigator as Navigator & { standalone?: boolean }).standalone === true)

const isIos =
  typeof navigator !== 'undefined' &&
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !/crios|fxios/i.test(navigator.userAgent)

/** iOS Safari has no install prompt; show Share → Add to Home Screen help. */
export const showIosInstallHelp = ref(false)

let deferredPrompt: BeforeInstallPromptEvent | null = null
let waitingWorker: ServiceWorker | null = null
let reloading = false

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0)
    return at > 0 && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

export function dismissInstall(): void {
  canInstall.value = false
  showIosInstallHelp.value = false
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* ignore */ }
}

export async function promptInstall(): Promise<void> {
  if (!deferredPrompt) return
  // Clear the deferred prompt before awaiting: it can only be used
  // once, and a second tap must not prompt again.
  const prompt = deferredPrompt
  deferredPrompt = null
  canInstall.value = false
  try {
    await prompt.prompt()
    const choice = await prompt.userChoice
    if (choice.outcome === 'dismissed') dismissInstall()
  } catch { /* prompt unavailable / already used — install stays optional */ }
}

/** Accept the waiting service worker and reload into the new version. */
export function applyUpdate(): void {
  if (!waitingWorker) { window.location.reload(); return }
  waitingWorker.postMessage({ type: 'SKIP_WAITING' })
}

function registerServiceWorker(): void {
  // Production http(s) only: never in dev, never under Electron file://.
  if (!import.meta.env.PROD) return
  if (!/^https?:$/.test(window.location.protocol)) return
  if (!('serviceWorker' in navigator)) return

  const base = import.meta.env.BASE_URL // e.g. /kh-tech-portfolio/dashboard/ or ./
  navigator.serviceWorker
    .register(`${base}sw.js`, { scope: base })
    .then((registration) => {
      const track = (worker: ServiceWorker | null) => {
        if (!worker) return
        worker.addEventListener('statechange', () => {
          // Installed while an old worker controls the page = update ready.
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = worker
            updateAvailable.value = true
          }
        })
      }
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingWorker = registration.waiting
        updateAvailable.value = true
      }
      registration.addEventListener('updatefound', () => track(registration.installing))
      // Check for a new deploy when the app regains focus.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update().catch(() => { /* offline / no update */ })
      })
    })
    .catch(() => { /* offline support is progressive enhancement */ })

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  })
}

let initialised = false
export function initPwa(): void {
  if (initialised || typeof window === 'undefined') return
  initialised = true

  window.addEventListener('online', () => { isOnline.value = true })
  window.addEventListener('offline', () => { isOnline.value = false })

  if (!isStandalone && !recentlyDismissed()) {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault()
      deferredPrompt = event as BeforeInstallPromptEvent
      canInstall.value = true
    })
    if (isIos) showIosInstallHelp.value = true
  }
  window.addEventListener('appinstalled', () => {
    canInstall.value = false
    showIosInstallHelp.value = false
    deferredPrompt = null
  })

  registerServiceWorker()
}
