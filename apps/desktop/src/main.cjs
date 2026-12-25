'use strict'

/*
 * KH-TECH Dashboard — Electron main process (Ubuntu desktop shell).
 *
 * This is a thin shell around the EXISTING dashboard UI: the Vue app in
 * ../dashboard is built with VITE_BASE=./ and copied to ./renderer by
 * scripts/build-dashboard.mjs, then loaded here via file://. No UI code
 * is forked. The dashboard has no router (section state only) and keeps
 * drafts/settings/token in localStorage, which Electron persists in the
 * per-user app data directory — so offline drafts, gallery, CRUD and the
 * GitHub Contents-API publish flow all work unchanged.
 *
 * Auto-update is intentionally not wired up (see electron-builder.yml /
 * README.md): releases are attached to the `desktop-v<version>` GitHub
 * release by CI and installed manually for now.
 */

const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, Menu, dialog, screen, session, shell } = require('electron')

const APP_TITLE = 'KH-TECH Dashboard'
// Dashboard dark-theme base colour (.dark .ambient in dashboard style.css)
// so there is no white flash before the renderer paints.
const BACKGROUND = '#070812'

const LINKS = {
  portfolio: 'https://khalilsarme.github.io/kh-tech-portfolio/',
  dashboardWeb: 'https://khalilsarme.github.io/kh-tech-portfolio/dashboard/',
  repo: 'https://github.com/KH-Tech-Al-Khalil/kh-tech-portfolio',
}

const RENDERER_INDEX = path.join(__dirname, '..', 'renderer', 'index.html')
const PRELOAD = path.join(__dirname, 'preload.cjs')
const ICON = path.join(__dirname, '..', 'build', 'icon.png')

// Dev convenience: point the shell at the dashboard Vite dev server, e.g.
//   (cd ../dashboard && npm run dev)
//   KH_TECH_DEV_URL=http://localhost:5173 npm start
// Only loopback URLs are honoured; anything else is ignored.
function devUrl() {
  const raw = process.env.KH_TECH_DEV_URL
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
      return url.toString()
    }
  } catch { /* fall through to the bundled renderer */ }
  return null
}

/* ---------------- window state (bounds/maximized, no extra dep) ---------------- */

const DEFAULT_STATE = { width: 1280, height: 860, x: undefined, y: undefined, isMaximized: false }
let mainWindow = null
let saveTimer = null

function stateFile() {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function loadWindowState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
    const state = { ...DEFAULT_STATE }
    for (const key of ['width', 'height', 'x', 'y']) {
      if (Number.isFinite(parsed[key])) state[key] = Math.round(parsed[key])
    }
    state.width = Math.max(880, state.width)
    state.height = Math.max(600, state.height)
    state.isMaximized = parsed.isMaximized === true
    // Drop a saved position that no longer intersects any display
    // (e.g. an external monitor was unplugged) so the window can't
    // reopen off-screen.
    if (state.x !== undefined && state.y !== undefined) {
      const visible = screen.getAllDisplays().some(({ workArea }) =>
        state.x < workArea.x + workArea.width &&
        state.x + state.width > workArea.x &&
        state.y < workArea.y + workArea.height &&
        state.y + state.height > workArea.y)
      if (!visible) { state.x = undefined; state.y = undefined }
    }
    return state
  } catch {
    return { ...DEFAULT_STATE }
  }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const bounds = mainWindow.getNormalBounds()
  const state = { ...bounds, isMaximized: mainWindow.isMaximized() }
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true })
    fs.writeFileSync(stateFile(), JSON.stringify(state, null, 2) + '\n')
  } catch { /* window state is a nicety; never block quit on it */ }
}

function scheduleSaveWindowState() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveWindowState, 400)
}

/* ---------------- external links / navigation guards ---------------- */

function isExternalUrl(url) {
  return url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')
}

function openExternal(url) {
  if (isExternalUrl(url)) void shell.openExternal(url)
}

function guardNavigation(contents, allowedOrigin) {
  // target=_blank / window.open (live-site, commit and help links in the
  // dashboard) go to the system browser, never a bare Electron window.
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://') || url === 'about:blank') return
    if (allowedOrigin && url.startsWith(allowedOrigin)) return
    event.preventDefault()
    openExternal(url)
  })
}

function registerDownloadHandler() {
  // The dashboard's "Export content.json" is a blob download; give it a
  // real save dialog instead of silently dropping it in ~/Downloads.
  // Registered once on the session (not per window) to avoid duplicates.
  session.defaultSession.on('will-download', (_event, item) => {
    item.pause()
    const fallback = path.join(app.getPath('downloads'), item.getFilename() || 'content.json')
    dialog.showSaveDialog(mainWindow, {
      title: 'Save export',
      defaultPath: fallback,
    }).then(({ canceled, filePath }) => {
      if (canceled || !filePath) { item.cancel(); return }
      item.setSavePath(filePath)
      item.resume()
    }).catch(() => item.cancel())
  })
}

/* ---------------- menu ---------------- */

async function showAbout() {
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: `About ${APP_TITLE}`,
    message: `${APP_TITLE} ${app.getVersion()}`,
    detail: [
      'Content manager for the KH-TECH portfolio: edit, keep offline',
      'drafts, upload images, and publish to GitHub (Pages redeploys).',
      '',
      `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}`,
      'Repository preset: KH-Tech-Al-Khalil/kh-tech-portfolio',
    ].join('\n'),
    buttons: ['OK', 'Open GitHub repo'],
    defaultId: 0,
    cancelId: 0,
  })
  if (response === 1) openExternal(LINKS.repo)
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => mainWindow?.webContents.reload() },
        { type: 'separator' },
        { role: 'quit', accelerator: 'CmdOrCtrl+Q' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'close' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Open live portfolio', click: () => openExternal(LINKS.portfolio) },
        { label: 'Open dashboard (web)', click: () => openExternal(LINKS.dashboardWeb) },
        { label: 'Open GitHub repo', click: () => openExternal(LINKS.repo) },
        { type: 'separator' },
        { label: `About ${APP_TITLE}`, click: () => void showAbout() },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/* ---------------- window ---------------- */

function missingRendererPage() {
  const html = `<!doctype html><meta charset="utf-8"><title>${APP_TITLE}</title>
<body style="font-family:system-ui,sans-serif;background:${BACKGROUND};color:#f1f5f9;padding:2.5rem;line-height:1.6">
<h1>${APP_TITLE}</h1>
<p>The dashboard renderer has not been built yet.</p>
<p>From <code>apps/desktop</code> run:</p>
<pre style="background:rgba(255,255,255,.08);padding:1rem;border-radius:.75rem">npm install
npm run dev</pre>
<p>That builds <code>../dashboard</code> into <code>renderer/</code> and launches the app.</p>
</body>`
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}

function createWindow() {
  const state = loadWindowState()
  const url = devUrl()

  mainWindow = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 880,
    minHeight: 600,
    title: APP_TITLE,
    backgroundColor: BACKGROUND,
    show: false,
    autoHideMenuBar: false,
    ...(fs.existsSync(ICON) ? { icon: ICON } : {}),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  guardNavigation(mainWindow.webContents, url ? new URL(url).origin : null)

  mainWindow.once('ready-to-show', () => {
    if (state.isMaximized) mainWindow.maximize()
    mainWindow.show()
  })
  mainWindow.on('resize', scheduleSaveWindowState)
  mainWindow.on('move', scheduleSaveWindowState)
  mainWindow.on('maximize', scheduleSaveWindowState)
  mainWindow.on('unmaximize', scheduleSaveWindowState)
  mainWindow.on('close', saveWindowState)
  mainWindow.on('closed', () => { mainWindow = null })

  if (url) {
    void mainWindow.loadURL(url)
  } else if (fs.existsSync(RENDERER_INDEX)) {
    void mainWindow.loadFile(RENDERER_INDEX)
  } else {
    void mainWindow.loadURL(missingRendererPage())
  }
}

/* ---------------- app lifecycle ---------------- */

// Single instance: a second launch focuses the existing window instead of
// opening a competing editor over the same localStorage draft.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    // Clipboard is the only web permission the dashboard needs
    // ("Copy JSON to clipboard"); deny everything else by default.
    const allowed = new Set(['clipboard-sanitized-write', 'clipboard-read'])
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(allowed.has(permission))
    })
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowed.has(permission))

    registerDownloadHandler()
    buildMenu()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
