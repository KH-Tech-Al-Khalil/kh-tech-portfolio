import { initialsOf, slugify, uid } from './factories'
import {
  CONTENT_VERSION,
  KNOWN_SERVICE_ICONS,
  PROJECT_CATEGORIES,
  PROJECT_PLATFORMS,
  normalizeProjectCategory,
  normalizeProjectPlatform,
  type GalleryImage,
  type PortfolioContent,
  type ProcessStep,
  type Project,
  type Service,
  type SocialLinks,
  type TeamMember,
  type Testimonial,
} from './types'

export interface ValidationIssue {
  /** Dotted path into the content, e.g. "projects[2].gallery[0].alt". */
  path: string
  message: string
  severity: 'error' | 'warning'
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : fallback
const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const bool = (v: unknown, fallback = false): boolean =>
  typeof v === 'boolean' ? v : fallback
const strList = (v: unknown): string[] => {
  if (!Array.isArray(v)) return []
  // Trim, drop empties and exact duplicates: blank/duplicate entries
  // render as empty or repeated chips (and duplicate list keys) on site.
  const seen = new Set<string>()
  const out: string[] = []
  for (const x of v) {
    if (typeof x !== 'string') continue
    const item = x.trim()
    if (!item || seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out
}
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v))

function socials(v: unknown): SocialLinks {
  if (!isRecord(v)) return {}
  const out: SocialLinks = {}
  for (const key of [
    'linkedin',
    'github',
    'dribbble',
    'behance',
    'website',
    'x',
    'instagram',
  ] as const) {
    const value = str(v[key]).trim()
    if (value) out[key] = value
  }
  return out
}

function galleryImage(v: unknown): GalleryImage {
  const r = isRecord(v) ? v : {}
  return {
    id: str(r.id) || uid('img'),
    src: str(r.src),
    alt: str(r.alt),
    caption: str(r.caption),
  }
}

function project(v: unknown, index: number): Project {
  const r = isRecord(v) ? v : {}
  const title = str(r.title)
  // Legacy values migrate here: category `frontend` -> `web-frontend`,
  // platform `uiux` -> `figma`. Unknown values get safe defaults.
  const category = normalizeProjectCategory(r.category)
  const platform = normalizeProjectPlatform(r.platform)
  return {
    id: str(r.id) || uid('proj'),
    slug: slugify(str(r.slug) || title),
    title,
    client: str(r.client),
    year: str(r.year),
    category,
    platform,
    summary: str(r.summary),
    cover: str(r.cover),
    coverAlt: str(r.coverAlt),
    gallery: (() => {
      if (!Array.isArray(r.gallery)) return []
      const seen = new Set<string>()
      return r.gallery.map(galleryImage).map((img) => {
        if (seen.has(img.id)) img.id = uid('img')
        seen.add(img.id)
        return img
      })
    })(),
    liveUrl: str(r.liveUrl),
    repoUrl: str(r.repoUrl),
    tags: strList(r.tags),
    services: strList(r.services),
    stack: strList(r.stack),
    deliverables: strList(r.deliverables),
    challenge: str(r.challenge),
    approach: str(r.approach),
    outcome: str(r.outcome),
    metrics: Array.isArray(r.metrics)
      ? r.metrics
          .filter(isRecord)
          .map((m) => ({ value: str(m.value), label: str(m.label) }))
      : [],
    featured: bool(r.featured),
    order: num(r.order, index),
  }
}

function teamMember(v: unknown, index: number): TeamMember {
  const r = isRecord(v) ? v : {}
  const name = str(r.name)
  return {
    id: str(r.id) || uid('member'),
    name,
    role: str(r.role),
    track: str(r.track) === 'design' ? 'design' : 'frontend',
    bio: str(r.bio),
    location: str(r.location),
    initials: str(r.initials) || initialsOf(name),
    photo: str(r.photo),
    skills: strList(r.skills),
    hue: clamp(num(r.hue, 210), 0, 360),
    socials: socials(r.socials),
    order: num(r.order, index),
  }
}

function service(v: unknown, index: number): Service {
  const r = isRecord(v) ? v : {}
  const track = ['design', 'frontend', 'both'].includes(str(r.track))
    ? (str(r.track) as Service['track'])
    : 'both'
  return {
    id: str(r.id) || uid('svc'),
    icon: str(r.icon, 'sparkles') || 'sparkles',
    track,
    title: str(r.title),
    description: str(r.description),
    points: strList(r.points),
    order: num(r.order, index),
  }
}

function processStep(v: unknown, index: number): ProcessStep {
  const r = isRecord(v) ? v : {}
  return {
    id: str(r.id) || uid('step'),
    number: str(r.number) || String(index + 1).padStart(2, '0'),
    title: str(r.title),
    description: str(r.description),
    duration: str(r.duration),
    order: num(r.order, index),
  }
}

function testimonial(v: unknown, index: number): Testimonial {
  const r = isRecord(v) ? v : {}
  return {
    id: str(r.id) || uid('quote'),
    quote: str(r.quote),
    name: str(r.name),
    role: str(r.role),
    company: str(r.company),
    avatar: str(r.avatar),
    rating: clamp(Math.round(num(r.rating, 5)), 0, 5),
    order: num(r.order, index),
  }
}

/**
 * Coerce arbitrary parsed JSON into a complete, well-typed PortfolioContent.
 * Never throws: missing/legacy fields get safe defaults, ids and slugs are
 * filled in, numbers are clamped. Used on import, on GitHub load, and when
 * restoring offline drafts.
 */
export function normalizeContent(input: unknown): PortfolioContent {
  const root = isRecord(input) ? input : {}
  const site = isRecord(root.site) ? root.site : {}
  const seo = isRecord(root.seo) ? root.seo : {}
  const theme = isRecord(root.theme) ? root.theme : {}
  const list = <T>(v: unknown, map: (item: unknown, i: number) => T): T[] =>
    Array.isArray(v) ? v.map(map) : []
  // Editor order must equal site order: the portfolio sorts by `order`,
  // the dashboard lists array order. Sort by `order` (stable) and
  // reindex so the two can never disagree, and regenerate duplicate
  // ids (duplicate ids break list keys, diffing and open/close state).
  const ordered = <T extends { id: string; order: number }>(
    items: T[], idPrefix: string,
  ): T[] => {
    const seen = new Set<string>()
    const sorted = items
      .map((item, i) => ({ item, i }))
      .sort((a, b) => (a.item.order - b.item.order) || (a.i - b.i))
      .map(({ item }) => item)
    sorted.forEach((item, i) => {
      if (!item.id || seen.has(item.id)) item.id = uid(idPrefix)
      seen.add(item.id)
      item.order = i
    })
    return sorted
  }

  return {
    version: CONTENT_VERSION,
    site: {
      brandName: str(site.brandName, 'KH'),
      brandSuffix: str(site.brandSuffix, 'TECH'),
      logo: str(site.logo, '/images/logo.png'),
      tagline: str(site.tagline),
      heroEyebrow: str(site.heroEyebrow),
      heroTitleTop: str(site.heroTitleTop),
      heroTitleAccent: str(site.heroTitleAccent),
      heroTitleBottom: str(site.heroTitleBottom),
      heroLead: str(site.heroLead),
      email: str(site.email),
      phone: str(site.phone),
      location: str(site.location),
      availability: str(site.availability),
      availabilityOpen: bool(site.availabilityOpen, true),
      stats: Array.isArray(site.stats)
        ? site.stats
            .filter(isRecord)
            .map((s) => ({ value: str(s.value), label: str(s.label) }))
        : [],
      clients: strList(site.clients),
      marquee: strList(site.marquee),
      socials: socials(site.socials),
      footerNote: str(site.footerNote),
    },
    seo: {
      title: str(seo.title),
      description: str(seo.description),
      ogImage: str(seo.ogImage),
      keywords: strList(seo.keywords),
    },
    theme: {
      defaultMode: ['dark', 'light', 'system'].includes(str(theme.defaultMode))
        ? (str(theme.defaultMode) as PortfolioContent['theme']['defaultMode'])
        : 'dark',
      accentHue: Math.round(clamp(num(theme.accentHue, 258), 0, 360)),
    },
    services: ordered(list(root.services, service), 'svc'),
    process: ordered(list(root.process, processStep), 'step'),
    team: ordered(list(root.team, teamMember), 'member'),
    projects: ordered(list(root.projects, project), 'proj'),
    testimonials: ordered(list(root.testimonials, testimonial), 'quote'),
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
/**
 * Image/asset reference: a site path ("/images/...") or an http(s) URL.
 * Protocol-relative ("//host/..."), backslash, whitespace/control and
 * scheme tricks ("javascript:...") are rejected — the portfolio treats
 * "//..." as an external URL, so it must never pass as a local path.
 */
const isUrlOrPath = (v: string) => {
  const t = v.trim()
  if (!t || /[\s\\\u0000-\u001f]/.test(t)) return false
  if (t.startsWith('//')) return false
  return t.startsWith('/') || t.startsWith('https://') || t.startsWith('http://')
}
const isHttpUrl = (v: string) => {
  const t = v.trim()
  if (!t || /[\s\\\u0000-\u001f]/.test(t)) return false
  try {
    const url = new URL(t)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Validate content for publishing. Errors block publish in the managers;
 * warnings are shown in the content-health report but do not block.
 */
export function validateContent(content: PortfolioContent): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (path: string, message: string) =>
    issues.push({ path, message, severity: 'error' })
  const warn = (path: string, message: string) =>
    issues.push({ path, message, severity: 'warning' })

  const { site, seo } = content
  const checkSocials = (socials: SocialLinks, at: string, label: string) => {
    for (const [key, value] of Object.entries(socials)) {
      if (value && !isHttpUrl(value)) {
        err(`${at}.socials.${key}`, `${label}: ${key} link must be a full https:// URL.`)
      }
    }
  }
  const checkList = (items: string[], at: string, label: string) => {
    const seen = new Set<string>()
    for (const item of items) {
      if (!item.trim()) warn(at, `${label}: contains an empty entry.`)
      else if (seen.has(item)) warn(at, `${label}: "${item}" is listed more than once.`)
      seen.add(item)
    }
  }
  const checkPairs = (
    pairs: { value: string; label: string }[], at: string, label: string,
  ) => {
    const seen = new Set<string>()
    pairs.forEach((pair, i) => {
      if (!pair.value.trim() || !pair.label.trim()) {
        warn(`${at}[${i}]`, `${label} ${i + 1} is incomplete (value and label are both shown).`)
      }
      if (pair.label && seen.has(pair.label)) {
        warn(`${at}[${i}]`, `${label}: label "${pair.label}" is used more than once.`)
      }
      seen.add(pair.label)
    })
  }
  const checkIds = (items: { id: string }[], at: string, label: string) => {
    const seen = new Set<string>()
    items.forEach((item, i) => {
      if (!item.id.trim()) err(`${at}[${i}].id`, `${label} ${i + 1}: id is missing.`)
      else if (seen.has(item.id)) {
        err(`${at}[${i}].id`, `${label} ${i + 1}: duplicate id "${item.id}" — ids must be unique.`)
      }
      seen.add(item.id)
    })
  }
  checkIds(content.services, 'services', 'Service')
  checkIds(content.process, 'process', 'Process step')
  checkIds(content.team, 'team', 'Team member')
  checkIds(content.projects, 'projects', 'Project')
  checkIds(content.testimonials, 'testimonials', 'Testimonial')

  if (!site.brandName.trim()) err('site.brandName', 'Brand name is required.')
  if (!site.brandSuffix.trim()) warn('site.brandSuffix', 'Brand suffix is empty (the header shows "brand-").')
  if (site.logo.trim() && !isUrlOrPath(site.logo)) {
    err('site.logo', 'Logo must be a /path or https:// URL.')
  }
  checkSocials(site.socials, 'site', 'Site')
  checkPairs(site.stats, 'site.stats', 'Stat')
  checkList(site.clients, 'site.clients', 'Clients')
  checkList(site.marquee, 'site.marquee', 'Marquee')
  if (!['dark', 'light', 'system'].includes(content.theme.defaultMode)) {
    err('theme.defaultMode', 'Default mode must be dark, light or system.')
  }
  if (!Number.isFinite(content.theme.accentHue)
    || content.theme.accentHue < 0 || content.theme.accentHue > 360) {
    err('theme.accentHue', 'Accent hue must be between 0 and 360.')
  }
  if (!site.heroTitleTop.trim() && !site.heroTitleAccent.trim())
    err('site.heroTitleTop', 'Hero headline is empty.')
  if (!site.email.trim()) warn('site.email', 'Contact email is empty.')
  else if (!EMAIL_RE.test(site.email.trim()))
    err('site.email', `"${site.email}" is not a valid email address.`)
  if (site.email.includes('example.com'))
    warn('site.email', 'Email is still the placeholder — replace it before launch.')
  if (!site.phone.trim()) warn('site.phone', 'Phone number is empty.')
  if (!site.availability.trim())
    warn('site.availability', 'Availability text is empty.')
  if (!seo.title.trim()) warn('seo.title', 'SEO title is empty.')
  else if (seo.title.length > 60)
    warn('seo.title', 'SEO title is longer than 60 characters and may be truncated in search results.')
  if (!seo.description.trim()) warn('seo.description', 'SEO description is empty.')
  else if (seo.description.length > 160)
    warn('seo.description', 'SEO description is longer than 160 characters.')
  // A relative /path is fine: the portfolio build absolutizes og:image
  // against the site origin (VITE_SITE_URL) in the static HTML, and the
  // runtime meta update does the same. Only genuinely broken values warn.
  if (!seo.ogImage.trim()) {
    warn('seo.ogImage', 'Open Graph image is empty — shared links will have no preview image.')
  } else if (!isUrlOrPath(seo.ogImage)) {
    err('seo.ogImage', 'Open Graph image must be a /path or https:// URL.')
  } else if (seo.ogImage.trim().startsWith('http://')) {
    warn('seo.ogImage', 'Open Graph image uses http:// — some social scrapers require https://.')
  }
  checkList(seo.keywords, 'seo.keywords', 'Keywords')

  const slugs = new Map<string, number>()
  content.projects.forEach((p, i) => {
    const at = `projects[${i}]`
    const label = p.title.trim() || `Project ${i + 1}`
    if (!p.title.trim()) err(`${at}.title`, `${label}: title is required.`)
    if (!p.slug.trim()) err(`${at}.slug`, `${label}: slug is required (use lowercase letters, numbers and hyphens).`)
    else if (!SLUG_RE.test(p.slug.trim())) {
      err(`${at}.slug`, `${label}: slug "${p.slug}" must use only lowercase letters, numbers and single hyphens.`)
    } else if (slugs.has(p.slug))
      err(`${at}.slug`, `${label}: slug "${p.slug}" is already used by another project.`)
    else slugs.set(p.slug, i)
    if (!PROJECT_CATEGORIES.some((option) => option.value === p.category))
      err(`${at}.category`, `${label}: choose a valid project type (what KH-TECH did).`)
    if (!PROJECT_PLATFORMS.some((option) => option.value === p.platform))
      err(`${at}.platform`, `${label}: choose a valid platform / technology.`)
    if (!p.summary.trim()) warn(`${at}.summary`, `${label}: summary is empty.`)
    if (!p.client.trim()) warn(`${at}.client`, `${label}: client is empty (shown blank on the project page).`)
    if (p.year.trim() && !/^\d{4}$/.test(p.year.trim())) {
      warn(`${at}.year`, `${label}: year "${p.year}" is not a 4-digit year.`)
    }
    checkList(p.tags, `${at}.tags`, `${label} tags`)
    checkList(p.services, `${at}.services`, `${label} services`)
    checkList(p.stack, `${at}.stack`, `${label} stack`)
    checkList(p.deliverables, `${at}.deliverables`, `${label} deliverables`)
    checkPairs(p.metrics, `${at}.metrics`, `${label} metric`)
    checkIds(p.gallery, `${at}.gallery`, `${label} gallery image`)
    if (!p.cover.trim()) err(`${at}.cover`, `${label}: cover image is required.`)
    else if (!isUrlOrPath(p.cover.trim()))
      err(`${at}.cover`, `${label}: cover must be a /path or https:// URL.`)
    if (p.cover.trim() && !p.coverAlt.trim())
      warn(`${at}.coverAlt`, `${label}: cover image has no alt text.`)
    if (p.gallery.length === 0)
      warn(`${at}.gallery`, `${label}: gallery is empty — add screenshots.`)
    p.gallery.forEach((img, j) => {
      if (!img.src.trim())
        err(`${at}.gallery[${j}].src`, `${label}: gallery image ${j + 1} has no source.`)
      else if (!isUrlOrPath(img.src.trim()))
        err(
          `${at}.gallery[${j}].src`,
          `${label}: gallery image ${j + 1} must be a /path or https:// URL.`,
        )
      if (!img.alt.trim())
        warn(`${at}.gallery[${j}].alt`, `${label}: gallery image ${j + 1} has no alt text.`)
    })
    for (const key of ['liveUrl', 'repoUrl'] as const) {
      const v = p[key]?.trim()
      if (v && !isHttpUrl(v))
        err(`${at}.${key}`, `${label}: ${key} must be a full https:// URL.`)
    }
    if (!p.challenge.trim() || !p.approach.trim() || !p.outcome.trim())
      warn(`${at}.challenge`, `${label}: case-study story is incomplete.`)
  })

  content.team.forEach((m, i) => {
    const at = `team[${i}]`
    const label = m.name.trim() || `Team member ${i + 1}`
    if (!m.name.trim()) err(`${at}.name`, `${label}: name is required.`)
    if (!m.role.trim()) warn(`${at}.role`, `${label}: role is empty.`)
    if (!m.bio.trim()) warn(`${at}.bio`, `${label}: bio is empty.`)
    if (m.skills.length === 0) warn(`${at}.skills`, `${label}: no skills listed.`)
    checkList(m.skills, `${at}.skills`, `${label} skills`)
    if (!['design', 'frontend'].includes(m.track)) {
      err(`${at}.track`, `${label}: track must be design or frontend.`)
    }
    if (!Number.isFinite(m.hue) || m.hue < 0 || m.hue > 360) {
      err(`${at}.hue`, `${label}: avatar hue must be between 0 and 360.`)
    }
    if (m.photo.trim() && !isUrlOrPath(m.photo)) {
      err(`${at}.photo`, `${label}: photo must be a /path or https:// URL.`)
    }
    checkSocials(m.socials, at, label)
  })

  content.services.forEach((s, i) => {
    if (!s.title.trim()) err(`services[${i}].title`, `Service ${i + 1}: title is required.`)
    if (!s.description.trim())
      warn(`services[${i}].description`, `Service ${i + 1}: description is empty.`)
    if (!(KNOWN_SERVICE_ICONS as readonly string[]).includes(s.icon)) {
      warn(`services[${i}].icon`, `Service ${i + 1}: icon "${s.icon}" is not in the icon set and will fall back to a generic icon.`)
    }
    if (!['design', 'frontend', 'both'].includes(s.track)) {
      err(`services[${i}].track`, `Service ${i + 1}: track must be design, frontend or both.`)
    }
    checkList(s.points, `services[${i}].points`, `Service ${i + 1} points`)
  })

  const stepNumbers = new Set<string>()
  content.process.forEach((s, i) => {
    if (!s.title.trim())
      err(`process[${i}].title`, `Process step ${i + 1}: title is required.`)
    if (!s.description.trim())
      warn(`process[${i}].description`, `Process step ${i + 1}: description is empty.`)
    if (!s.duration.trim())
      warn(`process[${i}].duration`, `Process step ${i + 1}: duration is empty.`)
    if (s.number.trim() && stepNumbers.has(s.number.trim())) {
      warn(`process[${i}].number`, `Process step ${i + 1}: number "${s.number}" is used by another step.`)
    }
    stepNumbers.add(s.number.trim())
  })

  content.testimonials.forEach((t, i) => {
    const label = t.name.trim() || `Testimonial ${i + 1}`
    if (!t.quote.trim()) err(`testimonials[${i}].quote`, `${label}: quote is required.`)
    if (!t.name.trim()) err(`testimonials[${i}].name`, `${label}: name is required.`)
    if (!Number.isInteger(t.rating) || t.rating < 0 || t.rating > 5) {
      err(`testimonials[${i}].rating`, `${label}: rating must be a whole number from 0 (no rating) to 5.`)
    }
    if (t.avatar.trim() && !isUrlOrPath(t.avatar)) {
      err(`testimonials[${i}].avatar`, `${label}: avatar must be a /path or https:// URL.`)
    }
  })

  if (content.projects.length === 0) warn('projects', 'No projects yet.')
  else if (!content.projects.some((p) => p.featured))
    warn('projects', 'No featured projects — the home page will show the first ones.')
  if (content.team.length === 0) warn('team', 'No team members yet.')

  return issues
}

export function contentHealth(content: PortfolioContent): {
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  score: number
} {
  const issues = validateContent(content)
  const errors = issues.filter((i) => i.severity === 'error')
  const warnings = issues.filter((i) => i.severity === 'warning')
  const score = Math.max(0, 100 - errors.length * 15 - warnings.length * 3)
  return { errors, warnings, score }
}
