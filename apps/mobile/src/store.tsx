/**
 * App store: content state, offline draft autosave, appearance preference,
 * GitHub settings (AsyncStorage) and the PAT (expo-secure-store ONLY —
 * never AsyncStorage, never logged).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useColorScheme } from 'react-native'
import {
  cloneContent,
  normalizeContent,
  seedContent,
  type PortfolioContent,
  type ThemeMode,
} from '@kh-tech/shared'
import {
  defaultGitHubSettings,
  type GitHubSettings,
} from './lib/github'
import { makePalette, type Palette } from './theme'

const DRAFT_KEY = 'kh-tech-draft'
const THEME_KEY = 'kh-tech-theme-mode'
const SETTINGS_KEY = 'kh-tech-github-settings'
const TOKEN_KEY = 'kh-tech-github-pat'

interface DraftRecord {
  content: PortfolioContent
  /** JSON of the last loaded/published content, for the dirty indicator. */
  baseline: string
  savedAt: number
  /** Blob sha of content.json as last loaded/published, if known. */
  sha: string | null
}

export interface Store {
  ready: boolean
  content: PortfolioContent
  /** Apply an immutable update to the content. */
  update: (fn: (draft: PortfolioContent) => PortfolioContent) => void
  /** Replace content wholesale; `clean` marks it as the new baseline. */
  replace: (
    next: PortfolioContent,
    options?: { clean?: boolean; sha?: string | null },
  ) => void
  dirty: boolean
  draftSavedAt: number | null
  /** Blob sha from the last GitHub load/publish, if any. */
  knownSha: string | null
  markPublished: (sha: string) => void
  /** Revert to the last loaded/published baseline. */
  discardChanges: () => void
  /** Reset everything to the bundled seed content. */
  resetToSeed: () => void

  themeMode: ThemeMode
  setThemeMode: (mode: ThemeMode) => void
  palette: Palette

  settings: GitHubSettings
  updateSettings: (patch: Partial<GitHubSettings>) => void
  /** PAT kept in memory + secure store; empty string = not set. */
  token: string
  saveToken: (token: string) => Promise<void>
  clearToken: () => Promise<void>
}

const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside <StoreProvider>')
  return store
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme()
  const [ready, setReady] = useState(false)
  const [content, setContent] = useState<PortfolioContent>(() =>
    cloneContent(seedContent),
  )
  const [baseline, setBaseline] = useState<string>(() =>
    JSON.stringify(seedContent),
  )
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const [knownSha, setKnownSha] = useState<string | null>(null)
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system')
  const [settings, setSettings] =
    useState<GitHubSettings>(defaultGitHubSettings)
  const [token, setToken] = useState('')

  // ---- Initial load: draft > seed, plus prefs/settings/token. ----
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [draftRaw, themeRaw, settingsRaw, storedToken] =
          await Promise.all([
            AsyncStorage.getItem(DRAFT_KEY),
            AsyncStorage.getItem(THEME_KEY),
            AsyncStorage.getItem(SETTINGS_KEY),
            SecureStore.getItemAsync(TOKEN_KEY),
          ])
        if (cancelled) return
        if (draftRaw) {
          try {
            const draft = JSON.parse(draftRaw) as Partial<DraftRecord>
            if (draft.content) {
              const restored = normalizeContent(draft.content)
              setContent(restored)
              setBaseline(
                typeof draft.baseline === 'string'
                  ? draft.baseline
                  : JSON.stringify(restored),
              )
              setDraftSavedAt(
                typeof draft.savedAt === 'number' ? draft.savedAt : null,
              )
              setKnownSha(typeof draft.sha === 'string' ? draft.sha : null)
            }
          } catch {
            // Corrupt draft — fall through to the seed content.
          }
        }
        if (themeRaw === 'dark' || themeRaw === 'light' || themeRaw === 'system') {
          setThemeModeState(themeRaw)
        }
        if (settingsRaw) {
          try {
            const parsed = JSON.parse(settingsRaw) as Partial<GitHubSettings>
            setSettings({ ...defaultGitHubSettings, ...parsed })
          } catch {
            // Keep defaults.
          }
        }
        if (storedToken) setToken(storedToken)
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // ---- Debounced draft autosave. ----
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!ready) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const savedAt = Date.now()
      const record: DraftRecord = {
        content,
        baseline,
        savedAt,
        sha: knownSha,
      }
      AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(record))
        .then(() => setDraftSavedAt(savedAt))
        .catch(() => {
          // Autosave is best-effort; editing continues regardless.
        })
    }, 600)
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [content, baseline, knownSha, ready])

  const update = useCallback(
    (fn: (draft: PortfolioContent) => PortfolioContent) => {
      setContent((prev) => fn(cloneContent(prev)))
    },
    [],
  )

  const replace = useCallback(
    (
      next: PortfolioContent,
      options?: { clean?: boolean; sha?: string | null },
    ) => {
      const normalized = normalizeContent(next)
      setContent(normalized)
      if (options?.clean) setBaseline(JSON.stringify(normalized))
      if (options && 'sha' in options) setKnownSha(options.sha ?? null)
    },
    [],
  )

  const markPublished = useCallback(
    (sha: string) => {
      setBaseline(JSON.stringify(content))
      if (sha) setKnownSha(sha)
    },
    [content],
  )

  const discardChanges = useCallback(() => {
    try {
      setContent(normalizeContent(JSON.parse(baseline) as unknown))
    } catch {
      setContent(cloneContent(seedContent))
    }
  }, [baseline])

  const resetToSeed = useCallback(() => {
    const seed = cloneContent(seedContent)
    setContent(seed)
    setBaseline(JSON.stringify(seed))
    setKnownSha(null)
  }, [])

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode)
    AsyncStorage.setItem(THEME_KEY, mode).catch(() => undefined)
  }, [])

  const updateSettings = useCallback((patch: Partial<GitHubSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(
        () => undefined,
      )
      return next
    })
  }, [])

  const saveToken = useCallback(async (next: string) => {
    const trimmed = next.trim()
    await SecureStore.setItemAsync(TOKEN_KEY, trimmed)
    setToken(trimmed)
  }, [])

  const clearToken = useCallback(async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY)
    setToken('')
  }, [])

  const dark =
    themeMode === 'dark' ||
    (themeMode === 'system' && systemScheme !== 'light')
  const palette = useMemo(
    () => makePalette(dark, content.theme.accentHue),
    [dark, content.theme.accentHue],
  )

  const dirty = useMemo(
    () => JSON.stringify(content) !== baseline,
    [content, baseline],
  )

  const store = useMemo<Store>(
    () => ({
      ready,
      content,
      update,
      replace,
      dirty,
      draftSavedAt,
      knownSha,
      markPublished,
      discardChanges,
      resetToSeed,
      themeMode,
      setThemeMode,
      palette,
      settings,
      updateSettings,
      token,
      saveToken,
      clearToken,
    }),
    [
      ready,
      content,
      update,
      replace,
      dirty,
      draftSavedAt,
      knownSha,
      markPublished,
      discardChanges,
      resetToSeed,
      themeMode,
      setThemeMode,
      palette,
      settings,
      updateSettings,
      token,
      saveToken,
      clearToken,
    ],
  )

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}
