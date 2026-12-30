/*
 * KH-TECH shared content model — single source of truth for:
 *   • apps/portfolio  (public site)
 *   • apps/dashboard  (login-gated web content manager + installable PWA)
 *   • apps/desktop    (Electron shell wrapping the dashboard)
 *
 * The data itself lives in apps/portfolio/src/data/content.json and is
 * edited through the dashboard, which commits it back
 * to GitHub (triggering the GitHub Pages deploy).
 */

export type TeamTrack = 'design' | 'frontend'
export type ServiceTrack = 'design' | 'frontend' | 'both'
export type ThemeMode = 'dark' | 'light' | 'system'

/**
 * Project taxonomy — the single source of truth for every app.
 *
 * `category` answers "what did KH-TECH do on this project?" while
 * `platform` answers "which technology / tool was it built or designed
 * with?". Keeping the two separate lets the team describe, for example,
 * a design-only mobile concept (uiux + figma), a Flutter build they did
 * not design (mobile-app + flutter), or a full design-and-build product
 * (product + react) without ambiguity.
 */
export interface ProjectTaxonomyOption<T extends string = string> {
  value: T
  label: string
  description: string
}

export const PROJECT_CATEGORIES = [
  {
    value: 'uiux',
    label: 'UI/UX Design only',
    description: 'Design work only — research, UX flows, UI screens or a design system; no production code by KH-TECH.',
  },
  {
    value: 'web-frontend',
    label: 'Web Front-End',
    description: 'Web front-end development only — the design came from the client or another designer.',
  },
  {
    value: 'mobile-app',
    label: 'Mobile App',
    description: 'Mobile app development only — the design came from the client or another designer.',
  },
  {
    value: 'uiux-web',
    label: 'UI/UX + Web Front-End',
    description: 'KH-TECH designed the experience and built the web front-end.',
  },
  {
    value: 'uiux-mobile',
    label: 'UI/UX + Mobile App',
    description: 'KH-TECH designed the experience and built the mobile app.',
  },
  {
    value: 'uiux-mobile-web',
    label: 'UI/UX + Mobile-First Web App',
    description: 'KH-TECH designed the experience and built a mobile-first web app — a phone-shaped interface that runs in the browser (Vue/React), not a native store app.',
  },
  {
    value: 'product',
    label: 'Full Product',
    description: 'End-to-end product work — design plus build across the product, not just one surface.',
  },
] as const satisfies readonly ProjectTaxonomyOption[]

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number]['value']

export const PROJECT_PLATFORMS = [
  {
    value: 'vue',
    label: 'Vue',
    description: 'Built with Vue (web front-end, including mobile-first web apps).',
  },
  {
    value: 'react',
    label: 'React',
    description: 'Built with React (web front-end, including mobile-first web apps).',
  },
  {
    value: 'react-native',
    label: 'React Native',
    description: 'Built with React Native (mobile app).',
  },
  {
    value: 'flutter',
    label: 'Flutter',
    description: 'Built with Flutter (mobile app).',
  },
  {
    value: 'figma',
    label: 'Figma / UI design',
    description: 'Designed in Figma or delivered as UI design files; no production build.',
  },
  {
    value: 'other',
    label: 'Other',
    description: 'Another technology or tool — name it in the tech stack list.',
  },
] as const satisfies readonly ProjectTaxonomyOption[]

export type ProjectPlatform = (typeof PROJECT_PLATFORMS)[number]['value']

export const PROJECT_CATEGORY_LABELS: Record<ProjectCategory, string> =
  Object.fromEntries(
    PROJECT_CATEGORIES.map((option) => [option.value, option.label]),
  ) as Record<ProjectCategory, string>

export const PROJECT_PLATFORM_LABELS: Record<ProjectPlatform, string> =
  Object.fromEntries(
    PROJECT_PLATFORMS.map((option) => [option.value, option.label]),
  ) as Record<ProjectPlatform, string>

export const PROJECT_CATEGORY_DESCRIPTIONS: Record<ProjectCategory, string> =
  Object.fromEntries(
    PROJECT_CATEGORIES.map((option) => [option.value, option.description]),
  ) as Record<ProjectCategory, string>

export const PROJECT_PLATFORM_DESCRIPTIONS: Record<ProjectPlatform, string> =
  Object.fromEntries(
    PROJECT_PLATFORMS.map((option) => [option.value, option.description]),
  ) as Record<ProjectPlatform, string>

/** Category values used before the taxonomy split, mapped to current ones. */
export const LEGACY_PROJECT_CATEGORIES: Record<string, ProjectCategory> = {
  frontend: 'web-frontend',
}

/** Platform values used before the taxonomy split, mapped to current ones. */
export const LEGACY_PROJECT_PLATFORMS: Record<string, ProjectPlatform> = {
  uiux: 'figma',
}

/**
 * Coerce any stored/imported category into the current taxonomy.
 * Legacy `frontend` becomes `web-frontend`; unknown values fall back to
 * `product` (the previous normalization default).
 */
export function normalizeProjectCategory(value: unknown): ProjectCategory {
  if (typeof value !== 'string') return 'product'
  const migrated = LEGACY_PROJECT_CATEGORIES[value] ?? value
  return PROJECT_CATEGORIES.some((option) => option.value === migrated)
    ? (migrated as ProjectCategory)
    : 'product'
}

/**
 * Coerce any stored/imported platform into the current taxonomy.
 * Legacy `uiux` becomes `figma`; unknown values fall back to `other`.
 */
export function normalizeProjectPlatform(value: unknown): ProjectPlatform {
  if (typeof value !== 'string') return 'other'
  const migrated = LEGACY_PROJECT_PLATFORMS[value] ?? value
  return PROJECT_PLATFORMS.some((option) => option.value === migrated)
    ? (migrated as ProjectPlatform)
    : 'other'
}

/** A taxonomy combination note: a real contradiction, or a gentle hint. */
export interface ProjectTaxonomyNote {
  level: 'warn' | 'info'
  message: string
}

/**
 * Sanity-check a project type + platform combination.
 *
 * Returns a warning for genuinely contradictory combinations (design-only
 * with a build platform, a built type with Figma, web type with a native
 * platform, mobile-first web type with a native platform). A mobile-app
 * type on a web platform (Vue/React) is NOT a contradiction: it is how
 * mobile-first web apps were classified before `uiux-mobile-web` existed,
 * so it only earns an informational hint pointing at the clearer type.
 */
export function projectTaxonomyNote(
  category: ProjectCategory,
  platform: ProjectPlatform,
): ProjectTaxonomyNote | null {
  const designOnly = category === 'uiux'
  const nativeMobile = category === 'mobile-app' || category === 'uiux-mobile'
  const mobileWeb = category === 'uiux-mobile-web'
  const web = category === 'web-frontend' || category === 'uiux-web'
  const webPlatform = platform === 'vue' || platform === 'react'
  const nativePlatform = platform === 'react-native' || platform === 'flutter'
  if (designOnly && platform !== 'figma' && platform !== 'other') {
    return {
      level: 'warn',
      message: 'Check this combination: design-only work is usually Figma / UI design — a build platform suggests KH-TECH also built it.',
    }
  }
  if (!designOnly && platform === 'figma') {
    return {
      level: 'warn',
      message: 'Check this combination: Figma / UI design means no production build, but the project type says KH-TECH built it.',
    }
  }
  if (web && nativePlatform) {
    return {
      level: 'warn',
      message: 'Check this combination: React Native/Flutter are mobile platforms, but the project type is web front-end.',
    }
  }
  if (mobileWeb && nativePlatform) {
    return {
      level: 'warn',
      message: 'Check this combination: React Native/Flutter build native apps, but the project type is a mobile-first web app (Vue/React in the browser). For a native build use UI/UX + Mobile App.',
    }
  }
  if (nativeMobile && webPlatform) {
    return {
      level: 'info',
      message: 'Mobile-first web app? This combination is fine — for a phone-shaped interface built with Vue/React, the UI/UX + Mobile-First Web App type describes it more precisely.',
    }
  }
  return null
}

export const CONTENT_VERSION = 2

/**
 * Where the managers read/write content on GitHub.
 *
 * The defaults below point at the live KH-TECH repository so the
 * dashboard and desktop managers work out of the box (the user
 * only adds a fine-grained PAT). Every value stays editable in each
 * app's settings (persisted locally: browser / desktop localStorage)
 * for forks or renames.
 */
export interface GitHubRepoSettings {
  /** GitHub username / organisation that owns the repository. */
  owner: string
  /** Repository name, e.g. "kh-tech-portfolio". */
  repo: string
  branch: string
  /** Path of the content file inside the repo. */
  contentPath: string
  /** Directory uploaded images are committed to (served as /images/...). */
  imagesDir: string
}

export const DEFAULT_GITHUB_SETTINGS: GitHubRepoSettings = {
  owner: 'KH-Tech-Al-Khalil',
  repo: 'kh-tech-portfolio',
  branch: 'main',
  contentPath: 'apps/portfolio/src/data/content.json',
  imagesDir: 'apps/portfolio/public/images',
}

/** True when owner/repo are set (and not the old placeholder owner). */
export function isGitHubRepoConfigured(
  s: Pick<GitHubRepoSettings, 'owner' | 'repo'>,
): boolean {
  return (
    s.owner.trim().length > 0 &&
    s.repo.trim().length > 0 &&
    s.owner.trim() !== 'your-github-username'
  )
}

/**
 * Public site URL for the configured owner/repo. KH-TECH's portfolio
 * is served by Cloudflare Pages (GitHub Pages mirror disabled); other
 * repos fall back to their GitHub Pages URL. Returns '' until configured.
 */
export function pagesSiteUrl(
  s: Pick<GitHubRepoSettings, 'owner' | 'repo'>,
): string {
  if (!isGitHubRepoConfigured(s)) return ''
  const owner = s.owner.trim()
  const repo = s.repo.trim()
  if (owner.toLowerCase() === 'kh-tech-al-khalil' && repo.toLowerCase() === 'kh-tech-portfolio') {
    return 'https://kh-tech-portfolio.pages.dev/'
  }
  const host = `https://${owner.toLowerCase()}.github.io`
  return repo.toLowerCase() === `${owner.toLowerCase()}.github.io`
    ? `${host}/`
    : `${host}/${repo}/`
}

export interface SocialLinks {
  linkedin?: string
  github?: string
  dribbble?: string
  behance?: string
  website?: string
  x?: string
  instagram?: string
}

export interface GalleryImage {
  id: string
  /** Public path (e.g. "/images/projects/foo-1.svg") or absolute URL. */
  src: string
  alt: string
  caption?: string
}

export interface ProjectMetric {
  value: string
  label: string
}

export interface Project {
  id: string
  slug: string
  title: string
  client: string
  year: string
  /** What KH-TECH did: design only, web, mobile, combined, or full product. */
  category: ProjectCategory
  /** Technology/tool used: Vue, React, React Native, Flutter, Figma, other. */
  platform: ProjectPlatform
  /** Short one-liner shown on cards. */
  summary: string
  /** Cover image: public path ("/images/...") or absolute URL. */
  cover: string
  coverAlt: string
  /** Extra screenshots/mockups shown in the project gallery + lightbox. */
  gallery: GalleryImage[]
  liveUrl?: string
  repoUrl?: string
  tags: string[]
  services: string[]
  stack: string[]
  deliverables: string[]
  /** Case-study story shown on the project page. */
  challenge: string
  approach: string
  outcome: string
  metrics: ProjectMetric[]
  featured: boolean
  /** Sort position (ascending) within the work grid. */
  order: number
}

export interface TeamMember {
  id: string
  name: string
  role: string
  track: TeamTrack
  bio: string
  location: string
  /** Shown when no photo is provided, e.g. "KS". Auto-computed if empty. */
  initials: string
  /** Optional photo: public path or absolute URL. Empty = initials avatar. */
  photo: string
  skills: string[]
  /** Accent hue (0–360, OKLCH) tinting the initials avatar. */
  hue: number
  socials: SocialLinks
  order: number
}

export interface Service {
  id: string
  /** Icon key understood by the portfolio (see apps/portfolio icon set). */
  icon: string
  track: ServiceTrack
  title: string
  description: string
  points: string[]
  order: number
}

export interface ProcessStep {
  id: string
  number: string
  title: string
  description: string
  duration: string
  order: number
}

export interface Testimonial {
  id: string
  quote: string
  name: string
  role: string
  company: string
  /** Optional avatar: public path or absolute URL. */
  avatar: string
  /** 1–5, or 0 for "no rating shown". */
  rating: number
  order: number
}

export interface SiteStat {
  value: string
  label: string
}

export interface SiteSettings {
  brandName: string
  brandSuffix: string
  /** Logo image path (public path or URL); empty = solid initial mark. */
  logo: string
  tagline: string
  heroEyebrow: string
  heroTitleTop: string
  heroTitleAccent: string
  heroTitleBottom: string
  heroLead: string
  email: string
  phone: string
  location: string
  availability: string
  availabilityOpen: boolean
  stats: SiteStat[]
  clients: string[]
  marquee: string[]
  socials: SocialLinks
  footerNote: string
}

export interface SeoSettings {
  title: string
  description: string
  /** Public path or absolute URL used for og:image / twitter:image. */
  ogImage: string
  keywords: string[]
}

export interface ThemeSettings {
  /**
   * Default theme for first-time visitors only. A visitor's own toggle
   * choice is stored in their browser and wins over this default.
   */
  defaultMode: ThemeMode
  /**
   * Accent hue (0–360, OKLCH hue) from which the portfolio derives its
   * accent palette. OKLCH hues differ from HSL: ~29 red, ~90 yellow,
   * ~145 green, ~210 cyan, ~258 blue, ~330 pink.
   */
  accentHue: number
}

/**
 * Service icon keys the portfolio/dashboard icon sets understand
 * (including the refresh/message aliases). Anything else falls back to
 * a generic sparkles icon when rendered.
 */
export const KNOWN_SERVICE_ICONS = [
  'pen-tool', 'layers', 'code', 'smartphone', 'rocket', 'refresh',
  'refresh-cw', 'sparkles', 'palette', 'layout', 'globe', 'zap',
  'shield', 'search', 'message', 'message-circle', 'heart', 'star',
] as const

/** Shape of apps/portfolio/src/data/content.json — everything the managers edit. */
export interface PortfolioContent {
  version: number
  site: SiteSettings
  seo: SeoSettings
  theme: ThemeSettings
  services: Service[]
  process: ProcessStep[]
  team: TeamMember[]
  projects: Project[]
  testimonials: Testimonial[]
}
