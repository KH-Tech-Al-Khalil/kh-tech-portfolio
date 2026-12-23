#!/usr/bin/env node
/**
 * Generate the KH-TECH Dashboard icon / adaptive-icon / splash / favicon
 * PNGs in ../assets. Pure Node, no dependencies: the artwork is rendered
 * analytically (signed-distance shapes, so edges anti-alias cleanly at any
 * size) and encoded as PNG by hand (zlib deflate + CRC32).
 *
 * Design: dark-navy background with violet/cyan glows, a glass
 * rounded-square tile with a violet -> cyan gradient rim, and a bold
 * geometric "KH" mark in the same gradient.
 *
 * Run: node scripts/gen-icons.mjs   (or: npm run gen-icons)
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const assetsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets')

// ---------------------------------------------------------------- palette
const NAVY_TOP = [11, 16, 38] // #0b1026
const NAVY_BOTTOM = [5, 8, 20] // #050814
const VIOLET = [139, 92, 246] // #8b5cf6
const CYAN = [34, 211, 238] // #22d3ee
const WHITE = [255, 255, 255]

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const mix = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
/** Composite fg (rgb) at alpha over bg (rgb), in place on a copy. */
const over = (bg, fg, alpha) => mix(bg, fg, clamp01(alpha))

// ------------------------------------------------------- signed distances
/** Distance to a rounded box centred at origin, half-extents (hx, hy). */
function sdRoundBox(x, y, hx, hy, r) {
  const qx = Math.abs(x) - (hx - r)
  const qy = Math.abs(y) - (hy - r)
  const ax = Math.max(qx, 0)
  const ay = Math.max(qy, 0)
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r
}

/** Distance to segment a->b (capsule when combined with a stroke radius). */
function sdSegment(x, y, ax, ay, bx, by) {
  const pax = x - ax
  const pay = y - ay
  const bax = bx - ax
  const bay = by - ay
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay))
  return Math.hypot(pax - bax * h, pay - bay * h)
}

/**
 * "KH" mark as stroked segments, in tile-local units where the tile spans
 * roughly [-1, 1]. Returns the distance to the nearest stroke centreline.
 * K: stem + two diagonals. H: two stems + crossbar.
 */
const KH_SEGMENTS = [
  // K
  [-0.48, -0.34, -0.48, 0.34],
  [-0.44, -0.02, -0.14, -0.34],
  [-0.40, 0.04, -0.10, 0.34],
  // H
  [0.12, -0.34, 0.12, 0.34],
  [0.46, -0.34, 0.46, 0.34],
  [0.12, 0, 0.46, 0],
]
function sdKH(x, y) {
  let d = Infinity
  for (const [ax, ay, bx, by] of KH_SEGMENTS) {
    d = Math.min(d, sdSegment(x, y, ax, ay, bx, by))
  }
  return d
}

// ---------------------------------------------------------------- drawing
/**
 * Render one image.
 *
 * opts:
 *  - background: 'navy' (full-bleed dark bg + glows) or 'transparent'
 *    (adaptive-icon foreground: only the tile + mark, alpha elsewhere)
 *  - tileHalf: tile half-extent as a fraction of min(width, height) / 2,
 *    i.e. 1 = tile touches the short edges. The adaptive icon keeps the
 *    tile inside Android's central safe zone (~66% of the canvas).
 *  - bar: draw the small gradient underline below the mark (splash only)
 */
function render(width, height, { background, tileHalf, bar = false }) {
  const rgba = Buffer.alloc(width * height * 4)
  const short = Math.min(width, height)
  const cx = width / 2
  const cy = height / 2
  const tile = (short / 2) * tileHalf // tile half-extent, px
  const radius = tile * 0.46
  const stroke = tile * 0.105 // KH stroke radius, px (bold)
  const rim = Math.max(2, tile * 0.022) // gradient rim thickness, px

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const x = px + 0.5 - cx
      const y = py + 0.5 - cy
      const u = px / width
      const v = py / height
      // Diagonal violet -> cyan parameter, shared by rim / mark / bar.
      const grad = clamp01((x / tile) * 0.5 + 0.5)
      const gradColor = mix(VIOLET, CYAN, grad)

      let rgb
      let alpha
      if (background === 'navy') {
        rgb = mix(NAVY_TOP, NAVY_BOTTOM, v)
        // Soft glows: violet top-left, cyan bottom-right.
        const glowV = Math.exp(
          -(((u - 0.08) ** 2 + (v - 0.05) ** 2) / 0.16),
        )
        const glowC = Math.exp(
          -(((u - 0.95) ** 2 + (v - 0.98) ** 2) / 0.16),
        )
        rgb = over(rgb, VIOLET, glowV * 0.34)
        rgb = over(rgb, CYAN, glowC * 0.26)
        alpha = 1
      } else {
        rgb = [0, 0, 0]
        alpha = 0
      }

      // Glass tile: translucent gradient fill + top sheen + gradient rim.
      const dTile = sdRoundBox(x, y, tile, tile, radius)
      const tileCover = clamp01(0.5 - dTile)
      if (tileCover > 0) {
        let glass = mix([16, 20, 44], gradColor, 0.18)
        // Sheen: brighter toward the top edge, fading by mid-tile.
        const sheen = clamp01(0.5 - y / (tile * 1.6)) * 0.1
        glass = over(glass, WHITE, sheen)
        if (background === 'navy') {
          rgb = over(rgb, glass, tileCover * 0.92)
        } else {
          // Foreground layer: keep the tile mostly opaque so it reads on
          // any launcher background colour.
          rgb = over(rgb, mix(glass, [10, 13, 32], 0.35), tileCover)
          alpha = Math.max(alpha, tileCover)
        }
        // Rim: band just inside the tile edge.
        const rimCover =
          clamp01(0.5 - dTile) * clamp01(0.5 + dTile + rim)
        if (rimCover > 0) {
          rgb = over(rgb, gradColor, rimCover * 0.95)
          if (background !== 'navy') alpha = Math.max(alpha, rimCover)
        }
      }

      // KH mark (tile-local coords), gradient with a white-hot core.
      const dMark = sdKH(x / tile, y / tile) * tile - stroke
      const markCover = clamp01(0.5 - dMark)
      if (markCover > 0) {
        const core = clamp01(0.5 - (dMark + stroke * 0.55))
        const markColor = over(gradColor, WHITE, core * 0.45)
        rgb = over(rgb, markColor, markCover)
        if (background !== 'navy') alpha = Math.max(alpha, markCover)
      }

      // Splash underline bar.
      if (bar) {
        const dBar = sdRoundBox(
          x,
          y - tile * 1.28,
          tile * 0.42,
          tile * 0.045,
          tile * 0.045,
        )
        const barCover = clamp01(0.5 - dBar)
        if (barCover > 0) rgb = over(rgb, gradColor, barCover)
      }

      const i = (py * width + px) * 4
      rgba[i] = Math.round(clamp01(rgb[0] / 255) * 255)
      rgba[i + 1] = Math.round(clamp01(rgb[1] / 255) * 255)
      rgba[i + 2] = Math.round(clamp01(rgb[2] / 255) * 255)
      rgba[i + 3] = Math.round(clamp01(alpha) * 255)
    }
  }
  return rgba
}

// -------------------------------------------------------------- PNG codec
const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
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

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  // 10..12: compression / filter / interlace = 0
  const raw = Buffer.alloc(height * (1 + width * 4))
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0 // filter: none
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ------------------------------------------------------------------- main
const IMAGES = [
  // Full-bleed app icon (iOS / general). Tile inset so the navy + glows
  // frame it; OS masks round the corners.
  ['icon.png', 1024, 1024, { background: 'navy', tileHalf: 0.8 }],
  // Android adaptive-icon foreground: transparent, tile + mark kept
  // inside the central safe zone (tile spans 62% of the canvas).
  ['adaptive-icon.png', 1024, 1024, { background: 'transparent', tileHalf: 0.62 }],
  // Splash: centred mark on dark navy (app.json splash.backgroundColor
  // matches, resizeMode "contain").
  ['splash.png', 1242, 2436, { background: 'navy', tileHalf: 0.62, bar: true }],
  // Web favicon.
  ['favicon.png', 48, 48, { background: 'navy', tileHalf: 0.88 }],
]

mkdirSync(assetsDir, { recursive: true })
for (const [name, width, height, opts] of IMAGES) {
  const png = encodePng(width, height, render(width, height, opts))
  writeFileSync(join(assetsDir, name), png)
  console.log(`${name}: ${width}x${height}, ${png.length} bytes`)
}
