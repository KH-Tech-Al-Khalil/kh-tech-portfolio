#!/usr/bin/env node
/*
 * Build the existing dashboard for the desktop shell and copy it into
 * apps/desktop/renderer/ (gitignored, regenerated on every build).
 *
 * The web build is untouched: this only sets VITE_BASE=./ for this one
 * invocation so asset URLs in dist/index.html are relative and resolve
 * under file:// in Electron. The dashboard has no router/history usage,
 * and image previews already resolve site-relative paths ("/images/…")
 * against the configured repo's live Pages URL (lib/helpers previewSrc),
 * so no other desktop-specific changes are needed in the UI.
 *
 * Used identically locally (`npm run build:dashboard` / `dev` / `dist`)
 * and in CI (.github/workflows/build-desktop.yml).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dashboardDir = path.resolve(desktopDir, '..', 'dashboard')
const dashboardDist = path.join(dashboardDir, 'dist')
const rendererDir = path.join(desktopDir, 'renderer')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function run(args, cwd, env = {}) {
  console.log(`\n$ ${npm} ${args.join(' ')}   (in ${path.relative(desktopDir, cwd) || '.'})`)
  const result = spawnSync(npm, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    console.error(`\n✗ ${npm} ${args.join(' ')} failed with exit code ${result.status}`)
    process.exit(result.status ?? 1)
  }
}

// Install dashboard deps on first run (CI installs them explicitly before
// calling this script, so this is a no-op there).
if (!fs.existsSync(path.join(dashboardDir, 'node_modules', '.bin', 'vite'))) {
  run(['ci'], dashboardDir)
}

run(['run', 'build'], dashboardDir, { VITE_BASE: './' })

const indexHtml = path.join(dashboardDist, 'index.html')
if (!fs.existsSync(indexHtml)) {
  console.error(`\n✗ Dashboard build produced no ${indexHtml}`)
  process.exit(1)
}
// Guard the whole point of the desktop build: no absolute asset refs,
// which would 404 under file://.
const html = fs.readFileSync(indexHtml, 'utf8')
const absoluteRefs = [...html.matchAll(/(?:src|href)="(\/[^"]*)"/g)].map((m) => m[1])
if (absoluteRefs.length) {
  console.error(`\n✗ dist/index.html still has absolute asset refs (breaks under file://): ${absoluteRefs.join(', ')}`)
  console.error('  Check that VITE_BASE=./ reached the Vite build.')
  process.exit(1)
}

fs.rmSync(rendererDir, { recursive: true, force: true })
fs.cpSync(dashboardDist, rendererDir, { recursive: true })

const files = []
;(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else files.push(path.relative(rendererDir, full))
  }
})(rendererDir)

console.log(`\n✓ Dashboard renderer ready in apps/desktop/renderer/ (${files.length} files, relative asset paths)`)
for (const file of files.sort()) console.log(`  renderer/${file}`)
