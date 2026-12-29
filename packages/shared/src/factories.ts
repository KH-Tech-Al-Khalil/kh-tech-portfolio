import type {
  GalleryImage,
  ProcessStep,
  Project,
  Service,
  TeamMember,
  Testimonial,
} from './types'

/** Small unique id, e.g. "p_lx3k9a2f". Safe in JSON, URLs and list keys. */
export function uid(prefix = 'id'): string {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `${prefix}_${cryptoObj.randomUUID().replace(/-/g, '').slice(0, 16)}`
  }
  const rand = Math.random().toString(36).slice(2, 9)
  const time = Date.now().toString(36).slice(-4)
  return `${prefix}_${time}${rand}`
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function emptyGalleryImage(src = ''): GalleryImage {
  return { id: uid('img'), src, alt: '', caption: '' }
}

export function emptyProject(order = 0): Project {
  return {
    id: uid('proj'),
    slug: '',
    title: '',
    client: '',
    year: String(new Date().getFullYear()),
    // Starting point only — the dashboard asks the editor to confirm what
    // the team actually did (design only / web / mobile / combined / full
    // product) and which technology was used before publishing.
    category: 'product',
    platform: 'vue',
    summary: '',
    cover: '',
    coverAlt: '',
    gallery: [],
    liveUrl: '',
    repoUrl: '',
    tags: [],
    services: [],
    stack: [],
    deliverables: [],
    challenge: '',
    approach: '',
    outcome: '',
    metrics: [],
    featured: false,
    order,
  }
}

export function emptyTeamMember(order = 0): TeamMember {
  return {
    id: uid('member'),
    name: '',
    role: '',
    track: 'frontend',
    bio: '',
    location: '',
    initials: '',
    photo: '',
    skills: [],
    hue: 210,
    socials: {},
    order,
  }
}

export function emptyService(order = 0): Service {
  return {
    id: uid('svc'),
    icon: 'sparkles',
    track: 'both',
    title: '',
    description: '',
    points: [],
    order,
  }
}

export function emptyProcessStep(order = 0): ProcessStep {
  return {
    id: uid('step'),
    number: String(order + 1).padStart(2, '0'),
    title: '',
    description: '',
    duration: '',
    order,
  }
}

export function emptyTestimonial(order = 0): Testimonial {
  return {
    id: uid('quote'),
    quote: '',
    name: '',
    role: '',
    company: '',
    avatar: '',
    // 0 = no rating shown. Never invent a 5-star review by default;
    // the editor sets a rating explicitly.
    rating: 0,
    order,
  }
}

/** Deep clone via JSON — content is always plain JSON data. */
export function cloneContent<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Sort a copy of a list by its `order` field (stable). */
export function byOrder<T extends { order: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => a.order - b.order)
}

/** Reassign order = index after a reorder, returning a new array. */
export function reindex<T extends { order: number }>(list: T[]): T[] {
  return list.map((item, i) => ({ ...item, order: i }))
}
