/*
 * KH-TECH shared content model — single source of truth for:
 *   • apps/portfolio  (public site)
 *   • apps/dashboard  (web content manager, served at /dashboard/)
 *   • apps/mobile     (Expo / React Native content manager)
 *
 * The data itself lives in apps/portfolio/src/data/content.json and is
 * edited through the dashboard or the mobile app, which commit it back
 * to GitHub (triggering the GitHub Pages deploy).
 */

export type TeamTrack = 'design' | 'frontend'
export type ServiceTrack = 'design' | 'frontend' | 'both'
export type ProjectCategory = 'uiux' | 'frontend' | 'product'
export type ProjectPlatform = 'vue' | 'react' | 'react-native' | 'uiux' | 'other'
export type ThemeMode = 'dark' | 'light' | 'system'

export const CONTENT_VERSION = 2

/**
 * Where the managers read/write content on GitHub.
 *
 * This project is a standalone repository: nothing here is pinned to a
 * specific GitHub account or repo name. The dashboard and mobile app let
 * the user configure these values in their settings (persisted locally:
 * browser localStorage / phone AsyncStorage); the defaults below are
 * placeholders to replace on first run.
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
  owner: 'your-github-username',
  repo: 'kh-tech-portfolio',
  branch: 'main',
  contentPath: 'apps/portfolio/src/data/content.json',
  imagesDir: 'apps/portfolio/public/images',
}

/** True once the user has replaced the placeholder owner/repo. */
export function isGitHubRepoConfigured(
  s: Pick<GitHubRepoSettings, 'owner' | 'repo'>,
): boolean {
  return (
    s.owner.trim().length > 0 &&
    s.repo.trim().length > 0 &&
    s.owner.trim() !== DEFAULT_GITHUB_SETTINGS.owner
  )
}

/**
 * Public GitHub Pages URL derived from the configured owner/repo:
 * a user-site repo (<owner>.github.io) serves at the root, any other
 * repo serves under /<repo>/. Returns '' until configured.
 */
export function pagesSiteUrl(
  s: Pick<GitHubRepoSettings, 'owner' | 'repo'>,
): string {
  if (!isGitHubRepoConfigured(s)) return ''
  const owner = s.owner.trim()
  const repo = s.repo.trim()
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
  category: ProjectCategory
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
  /** Accent hue (0–360) used for the initials avatar gradient. */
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
  /** Default theme for first-time visitors. */
  defaultMode: ThemeMode
  /** Accent hue (0–360) driving gradients/glass highlights. */
  accentHue: number
}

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
