#!/usr/bin/env node
/*
 * NOTE (2026-12-24): icons in build/ are now generated from the official
 * KH-TECH logo emblem (see apps/dashboard/assets/icon.png) with an image
 * tool — do NOT re-run this script, it would overwrite them with the old
 * drawn "KH" mark below. Kept for reference only.
 *
 * Generate the KH-TECH Dashboard app icons (pure Node, no image deps):
 * a dark-navy rounded square with a violet→cyan glass panel and a bold
 * white "KH" mark, matching the dashboard's dark glass theme.
 *
 * Output:
 *   build/icon.png            512×512 (window icon / fallback)
 *   build/icons/<n>x<n>.png   16, 24, 32, 48, 64, 96, 128, 256, 512
 *                             (electron-builder linux icon set)
 *
 * Re-run with `npm run icons` after tweaking the drawing below. The PNGs
 * are committed so CI packaging needs no image tooling.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const buildDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'build')
const SIZES = [16, 24, 32, 48, 64, 96, 128, 256, 512]

/* ---------------- tiny PNG encoder (RGBA, filter-none) ---------------- */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  const raw = Buffer.alloc(size * (1 + size * 4))
  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0 // filter: none
    rgba.copy(raw, y * (1 + size * 4) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/* ---------------- drawing (signed-distance, anti-aliased) ---------------- */

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const lerp = (a, b, t) => a + (b - a) * t
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]
// Coverage from a signed distance (in output pixels): 1 inside, 0 outside.
const cover = (distPx) => clamp01(0.5 - distPx)

function roundedRectDist(x, y, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(x - cx) - (halfW - radius)
  const qy = Math.abs(y - cy) - (halfH - radius)
  const ax = Math.max(qx, 0)
  const ay = Math.max(qy, 0)
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - radius
}

function segmentDist(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const t = clamp01(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy))
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
}

// "KH" as bold round-capped strokes, in unit-square coordinates.
const STROKES = [
  [0.305, 0.345, 0.305, 0.655], // K stem
  [0.455, 0.345, 0.325, 0.495], // K upper diagonal
  [0.345, 0.515, 0.465, 0.655], // K lower diagonal
  [0.555, 0.345, 0.555, 0.655], // H left stem
  [0.705, 0.345, 0.705, 0.655], // H right stem
  [0.555, 0.5, 0.705, 0.5], //     H crossbar
]
const STROKE_RADIUS = 0.029

const NAVY_TOP = [16, 20, 48]
const NAVY_BOTTOM = [7, 8, 18]
const VIOLET = [124, 58, 237]
const CYAN = [6, 182, 212]
const WHITE = [248, 250, 252]

function render(size) {
  const rgba = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / size
      const y = (py + 0.5) / size

      // Outer dark-navy rounded square (transparent corners).
      const outer = cover(roundedRectDist(x, y, 0.5, 0.5, 0.49, 0.49, 0.21) * size)
      if (outer <= 0) continue
      let [r, g, b] = mix(NAVY_TOP, NAVY_BOTTOM, y)
      // Ambient glows, echoing the dashboard background.
      const glowViolet = Math.max(0, 1 - Math.hypot(x - 0.12, y - 0.02) / 0.75) ** 2
      const glowCyan = Math.max(0, 1 - Math.hypot(x - 0.92, y - 0.98) / 0.75) ** 2
      r += VIOLET[0] * glowViolet * 0.35 + CYAN[0] * glowCyan * 0.22
      g += VIOLET[1] * glowViolet * 0.35 + CYAN[1] * glowCyan * 0.22
      b += VIOLET[2] * glowViolet * 0.35 + CYAN[2] * glowCyan * 0.22

      // Inner violet→cyan glass panel.
      const panelDist = roundedRectDist(x, y, 0.5, 0.5, 0.405, 0.405, 0.155)
      const panel = cover(panelDist * size)
      if (panel > 0) {
        const t = clamp01((x * 0.65 + y * 0.55 - 0.12) / 0.95)
        const [pr, pg, pb] = mix(VIOLET, CYAN, t)
        // Glass sheen across the top, plus a soft inner shadow at the base.
        const sheen = clamp01(1 - (x * 0.4 + y) / 0.85) * 46
        const shade = clamp01((y - 0.72) / 0.28) * 26
        const a = panel * 0.94
        r = lerp(r, pr + sheen - shade, a)
        g = lerp(g, pg + sheen - shade, a)
        b = lerp(b, pb + sheen - shade, a)
        // Hairline light border on the panel edge.
        const border = cover(Math.abs(panelDist) * size - 0.75) * panel
        r = lerp(r, 255, border * 0.35)
        g = lerp(g, 255, border * 0.35)
        b = lerp(b, 255, border * 0.35)
      }

      // KH mark, with a subtle drop shadow for depth.
      let letterDist = Infinity
      for (const [x1, y1, x2, y2] of STROKES) {
        letterDist = Math.min(letterDist, segmentDist(x, y, x1, y1, x2, y2))
      }
      const shadow = cover((letterDist - STROKE_RADIUS) * size - size * 0.012) *
        clamp01(1 - Math.abs(y - 0.52) / 0.3)
      r = lerp(r, 10, shadow * 0.28)
      g = lerp(g, 8, shadow * 0.28)
      b = lerp(b, 40, shadow * 0.28)
      const letter = cover((letterDist - STROKE_RADIUS) * size)
      r = lerp(r, WHITE[0], letter)
      g = lerp(g, WHITE[1], letter)
      b = lerp(b, WHITE[2], letter)

      const i = (py * size + px) * 4
      rgba[i] = Math.round(clamp01(r / 255) * 255)
      rgba[i + 1] = Math.round(clamp01(g / 255) * 255)
      rgba[i + 2] = Math.round(clamp01(b / 255) * 255)
      rgba[i + 3] = Math.round(outer * 255)
    }
  }
  return encodePng(size, rgba)
}

fs.mkdirSync(path.join(buildDir, 'icons'), { recursive: true })
for (const size of SIZES) {
  const png = render(size)
  const file = path.join(buildDir, 'icons', `${size}x${size}.png`)
  fs.writeFileSync(file, png)
  console.log(`build/icons/${size}x${size}.png  (${png.length} bytes)`)
  if (size === 512) {
    fs.writeFileSync(path.join(buildDir, 'icon.png'), png)
    console.log(`build/icon.png  (${png.length} bytes)`)
  }
}
