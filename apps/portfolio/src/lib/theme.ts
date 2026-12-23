import { ref } from 'vue'
import { content } from './content'

export type ResolvedTheme = 'dark' | 'light'
const KEY = 'kh-tech-theme'

function initial(): ResolvedTheme {
  try {
    const stored = localStorage.getItem(KEY)
    if (stored === 'dark' || stored === 'light') return stored
  } catch { /* private mode */ }
  const mode = content.theme.defaultMode
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return mode
}

export const theme = ref<ResolvedTheme>(
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    ? 'dark'
    : typeof window !== 'undefined' ? initial() : 'dark',
)

export function applyTheme(next: ResolvedTheme, persist = true) {
  theme.value = next
  document.documentElement.classList.toggle('dark', next === 'dark')
  document.documentElement.style.colorScheme = next
  if (persist) {
    try { localStorage.setItem(KEY, next) } catch { /* ignore */ }
  }
}

export function toggleTheme() {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark')
}

/** Sync DOM with stored/content default + set accent hue. Call once at boot. */
export function initTheme() {
  document.documentElement.style.setProperty('--accent-hue', String(content.theme.accentHue ?? 258))
  // Inline script already set the class pre-paint; reconcile with content default.
  let stored: string | null = null
  try { stored = localStorage.getItem(KEY) } catch { /* ignore */ }
  if (stored !== 'dark' && stored !== 'light') applyTheme(initial(), false)
  else applyTheme(stored, false)
}
