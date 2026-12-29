import { ref } from 'vue'
import { content } from './content'

export type ResolvedTheme = 'dark' | 'light'
const KEY = 'kh-tech-theme'
/* Browser chrome colors, matching --bg in style.css. */
const THEME_COLOR: Record<ResolvedTheme, string> = { dark: '#070b14', light: '#f7f8fa' }

/** content.theme.accentHue, validated to a finite 0–360 angle. */
export function accentHue(): number {
  const hue = content.theme.accentHue
  return typeof hue === 'number' && Number.isFinite(hue)
    ? Math.min(360, Math.max(0, hue))
    : 258
}

function storedTheme(): ResolvedTheme | null {
  try {
    const stored = localStorage.getItem(KEY)
    return stored === 'dark' || stored === 'light' ? stored : null
  } catch {
    return null /* private mode */
  }
}

/**
 * The mode a visitor with no stored choice gets: the dashboard-managed
 * content.theme.defaultMode, with 'system' resolved against the OS.
 * Mirrors the inline pre-paint script in index.html exactly, so initTheme()
 * reconciles to the same value the script already applied (no flip).
 */
function defaultTheme(): ResolvedTheme {
  const mode = content.theme.defaultMode
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return mode === 'light' ? 'light' : 'dark'
}

export const theme = ref<ResolvedTheme>(
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    ? 'dark'
    : typeof window !== 'undefined'
      ? (storedTheme() ?? defaultTheme())
      : 'dark',
)

export function applyTheme(next: ResolvedTheme, persist = true) {
  theme.value = next
  document.documentElement.classList.toggle('dark', next === 'dark')
  document.documentElement.style.colorScheme = next
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLOR[next])
  if (persist) {
    try { localStorage.setItem(KEY, next) } catch { /* ignore */ }
  }
}

export function toggleTheme() {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark')
}

/** Sync DOM with stored/content default + set accent hue. Call once at boot. */
export function initTheme() {
  document.documentElement.style.setProperty('--accent-hue', String(accentHue()))
  // Inline script already set the class pre-paint from the same inputs;
  // re-applying the identical resolution keeps ref/meta in sync, no flip.
  applyTheme(storedTheme() ?? defaultTheme(), false)
  // Follow live OS changes while the visitor has made no choice of their
  // own and the site default is 'system'.
  if (content.theme.defaultMode === 'system') {
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', (e) => {
        if (!storedTheme()) applyTheme(e.matches ? 'dark' : 'light', false)
      })
  }
}
