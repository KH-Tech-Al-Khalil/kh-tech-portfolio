#!/usr/bin/env node
/*
 * Generates abstract UI-mockup SVG artwork for every project in
 * src/data/content.json (cover + 3 gallery variants) plus the OG cover.
 * Run: npm run gen:artwork   (output: public/images/)
 * Deterministic: hue + motif derive from project order/variant.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const content = JSON.parse(readFileSync(join(root, 'src/data/content.json'), 'utf8'))
const outProjects = join(root, 'public/images/projects')
mkdirSync(outProjects, { recursive: true })

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const HUES = [258, 190, 158, 322, 24, 212, 280, 140]
const glass = 'fill="#ffffff" fill-opacity="0.14" stroke="#ffffff" stroke-opacity="0.45"'
const bar = (x, y, w, h, r = h / 2, o = 0.55) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#ffffff" fill-opacity="${o}"/>`

function shell({ w = 1200, h = 800, hue, title, subtitle, inner }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${hue},72%,26%)"/><stop offset="0.55" stop-color="hsl(${hue + 35},78%,38%)"/><stop offset="1" stop-color="hsl(${hue + 75},85%,48%)"/>
</linearGradient>
<linearGradient id="acc" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="hsl(${hue},92%,72%)"/><stop offset="1" stop-color="hsl(${hue + 70},92%,65%)"/>
</linearGradient>
<radialGradient id="glow" cx="0.82" cy="0.08" r="0.75">
<stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</radialGradient>
</defs>
<rect width="${w}" height="${h}" fill="url(#bg)"/><rect width="${w}" height="${h}" fill="url(#glow)"/>
<circle cx="${w * 0.9}" cy="${h * 0.88}" r="230" fill="hsl(${hue + 60},90%,65%)" fill-opacity="0.28"/>
<circle cx="${w * 0.06}" cy="${h * 0.16}" r="150" fill="hsl(${hue - 40},90%,65%)" fill-opacity="0.25"/>
${inner}
<text x="64" y="${h - 92}" font-family="Arial,Helvetica,sans-serif" font-size="44" font-weight="800" fill="#ffffff">${esc(title)}</text>
<text x="64" y="${h - 48}" font-family="Arial,Helvetica,sans-serif" font-size="25" fill="#ffffff" fill-opacity="0.85">${esc(subtitle)}</text>
</svg>
`
}

/* Motif: browser dashboard with sidebar, stat cards, bar chart */
function dashboard(hue) {
  const bars = [90, 140, 105, 175, 130, 205, 160].map((bh, i) =>
    `<rect x="${470 + i * 78}" y="${470 - bh}" width="46" height="${bh}" rx="10" fill="url(#acc)" fill-opacity="${0.55 + i * 0.06}"/>`).join('')
  const cards = [0, 1, 2].map((i) =>
    `<rect x="${430 + i * 215}" y="150" width="190" height="105" rx="20" ${glass}/>${bar(455 + i * 215, 180, 90, 14)}${bar(455 + i * 215, 210, 130, 26, 8, 0.9)}`).join('')
  const nav = [0, 1, 2, 3, 4].map((i) => bar(170, 205 + i * 58, i === 0 ? 150 : 110 + (i % 3) * 22, 16, 8, i === 0 ? 0.95 : 0.45)).join('')
  return `<rect x="120" y="90" width="960" height="470" rx="30" ${glass}/>
<rect x="120" y="90" width="960" height="56" rx="30" fill="#ffffff" fill-opacity="0.10"/>
<circle cx="165" cy="118" r="10" fill="#ff6b6b"/><circle cx="198" cy="118" r="10" fill="#ffd93d"/><circle cx="231" cy="118" r="10" fill="#6bcb77"/>
${bar(285, 106, 420, 24, 12, 0.3)}
<rect x="145" y="170" width="215" height="365" rx="22" fill="#ffffff" fill-opacity="0.10"/>
<circle cx="195" cy="215" r="20" fill="url(#acc)"/>${nav}
${cards}
<rect x="430" y="280" width="620" height="255" rx="22" ${glass}/>${bars}
<polyline points="480,430 560,385 640,405 720,340 800,360 880,300 960,320 1030,270" fill="none" stroke="#ffffff" stroke-opacity="0.9" stroke-width="5" stroke-linecap="round"/>`
}

/* Motif: three mobile phone screens */
function mobile(hue) {
  const phone = (x, y, variant) => {
    let body = ''
    if (variant === 0) {
      body = `${bar(x + 28, y + 78, 150, 22, 8, 0.95)}${bar(x + 28, y + 112, 205, 40, 20, 0.3)}
      ${[0, 1, 2, 3].map((i) => `<rect x="${x + 28 + (i % 2) * 112}" y="${y + 175 + Math.floor(i / 2) * 118}" width="98" height="102" rx="18" fill="hsl(${hue + i * 45},85%,62%)" fill-opacity="0.75"/>`).join('')}
      ${bar(x + 28, y + 430, 205, 46, 23, 0.95)}`
    } else if (variant === 1) {
      body = `<rect x="${x + 24}" y="${y + 70}" width="212" height="190" rx="22" fill="url(#acc)"/>
      ${bar(x + 28, y + 285, 170, 22, 8, 0.95)}${bar(x + 28, y + 322, 205, 14)}${bar(x + 28, y + 348, 150, 14)}
      ${bar(x + 28, y + 392, 95, 30, 15, 0.95)}${bar(x + 138, y + 392, 95, 30, 15, 0.4)}`
    } else {
      body = `${[0, 1, 2].map((i) => `<circle cx="${x + 52}" cy="${y + 105 + i * 105}" r="17" fill="${i < 2 ? 'url(#acc)' : '#ffffff'}" fill-opacity="${i < 2 ? 1 : 0.35}"/>${bar(x + 88, y + 88 + i * 105, 140, 18, 8, 0.9)}${bar(x + 88, y + 118 + i * 105, 105, 13)}`).join('')}
      <line x1="${x + 52}" y1="${y + 122}" x2="${x + 52}" y2="${y + 298}" stroke="#ffffff" stroke-opacity="0.5" stroke-width="4" stroke-dasharray="2 10" stroke-linecap="round"/>
      ${bar(x + 28, y + 430, 205, 46, 23, 0.95)}`
    }
    return `<g><rect x="${x}" y="${y}" width="260" height="520" rx="42" fill="#0b1020" fill-opacity="0.42" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>
    <rect x="${x + 88}" y="${y + 16}" width="84" height="20" rx="10" fill="#ffffff" fill-opacity="0.35"/>${body}</g>`
  }
  return `${phone(170, 55, 0)}${phone(470, 25, 1)}${phone(770, 55, 2)}`
}

/* Motif: landing page hero with glass feature cards */
function landing(hue) {
  const feats = [0, 1, 2].map((i) =>
    `<rect x="${180 + i * 300}" y="420" width="270" height="140" rx="24" ${glass}/>
     <circle cx="${228 + i * 300}" cy="468" r="22" fill="url(#acc)"/>
     ${bar(205 + i * 300, 505, 170, 16, 8, 0.9)}${bar(205 + i * 300, 532, 215, 12)}`).join('')
  return `<rect x="120" y="70" width="960" height="500" rx="30" ${glass}/>
${bar(165, 105, 120, 24, 12, 0.95)}${bar(700, 108, 80, 16)}${bar(805, 108, 80, 16)}${bar(910, 108, 110, 32, 16, 0.95)}
${bar(300, 185, 600, 52, 14, 0.95)}${bar(390, 252, 420, 52, 14, 0.65)}
${bar(415, 328, 370, 16)}${bar(465, 356, 270, 16)}
<rect x="430" y="392" width="160" height="0" rx="0" fill="none"/>
${feats}
<circle cx="985" cy="215" r="58" fill="hsl(${hue + 70},90%,65%)" fill-opacity="0.55"/>
<circle cx="215" cy="330" r="40" fill="hsl(${hue},90%,70%)" fill-opacity="0.5"/>`
}

/* Motif: list / cards feed with avatars and progress */
function list(hue) {
  const rows = [0, 1, 2, 3].map((i) => `
  <rect x="250" y="${130 + i * 112}" width="700" height="92" rx="22" ${glass}/>
  <circle cx="312" cy="${176 + i * 112}" r="30" fill="hsl(${hue + i * 50},85%,62%)"/>
  ${bar(368, 152 + i * 112, 240 - i * 25, 20, 8, 0.95)}${bar(368, 186 + i * 112, 330, 13)}
  <rect x="760" y="${160 + i * 112}" width="150" height="14" rx="7" fill="#ffffff" fill-opacity="0.25"/>
  <rect x="760" y="${160 + i * 112}" width="${55 + i * 30}" height="14" rx="7" fill="url(#acc)"/>`).join('')
  return `<rect x="200" y="85" width="800" height="495" rx="30" fill="#ffffff" fill-opacity="0.08" stroke="#ffffff" stroke-opacity="0.35"/>
${bar(250, 108, 0, 0)}${rows}`
}

const MOTIFS = { dashboard, mobile, landing, list }
const motifFor = (project, variant) => {
  const isMobile = ['react-native', 'flutter'].includes(project.platform)
    || ['mobile-app', 'uiux-mobile'].includes(project.category)
  const isDesignOnly = project.platform === 'figma' || project.category === 'uiux'
  const base = isMobile ? ['mobile', 'list', 'landing', 'dashboard']
    : isDesignOnly ? ['landing', 'mobile', 'list', 'dashboard']
    : ['dashboard', 'landing', 'list', 'mobile']
  return base[variant % base.length]
}
const shortTitle = (t) => t.replace(/\s*\(Sample\)\s*/i, '')

let count = 0
content.projects.forEach((project, pi) => {
  const hue = HUES[pi % HUES.length]
  const variants = [
    { suffix: 'cover', caption: project.summary },
    ...(project.gallery ?? []).slice(0, 3).map((g, i) => ({ suffix: String(i + 1), caption: g.caption || g.alt })),
  ]
  variants.forEach((v, vi) => {
    const motif = MOTIFS[motifFor(project, vi)](hue + vi * 14)
    const svg = shell({ hue: hue + vi * 14, title: shortTitle(project.title), subtitle: v.caption.slice(0, 72), inner: motif })
    writeFileSync(join(outProjects, `${project.slug}-${v.suffix}.svg`), svg)
    count++
  })
})

/* OG cover 1200×630 */
const og = shell({
  w: 1200, h: 630, hue: content.theme?.accentHue ?? 258,
  title: `${content.site.brandName}-${content.site.brandSuffix}`,
  subtitle: content.site.tagline,
  inner: `<rect x="64" y="70" width="150" height="150" rx="38" fill="url(#acc)"/>
<text x="139" y="168" font-family="Arial,Helvetica,sans-serif" font-size="64" font-weight="900" fill="#ffffff" text-anchor="middle">${esc(content.site.brandName)}</text>
${bar(64, 300, 640, 34, 12, 0.95)}${bar(64, 352, 470, 34, 12, 0.6)}
<rect x="760" y="90" width="360" height="300" rx="28" ${glass}/>
<circle cx="830" cy="160" r="34" fill="url(#acc)"/>${bar(885, 140, 180, 20, 8, 0.95)}${bar(885, 172, 130, 14)}
${bar(800, 230, 280, 16)}${bar(800, 262, 230, 16)}${bar(800, 310, 150, 42, 21, 0.95)}`,
})
writeFileSync(join(root, 'public/images/og-cover.svg'), og)
console.log(`Generated ${count} project SVGs + og-cover.svg`)
