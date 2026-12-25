import {
  PROJECT_CATEGORY_LABELS,
  PROJECT_PLATFORM_LABELS,
  normalizeContent,
  type PortfolioContent,
} from '@kh-tech/shared'
import raw from '../data/content.json'

/** THE content source — committed by the dashboard manager. */
export const content: PortfolioContent = normalizeContent(raw)

/** Resolve a content image path against Vite's BASE_URL (e.g. /<repo>/). */
export function assetUrl(src: string | undefined | null): string {
  if (!src) return ''
  if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:') || src.startsWith('blob:')) return src
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/?$/, '/')}${src.replace(/^\//, '')}`
}

/**
 * Human-readable project taxonomy labels, re-exported from the shared
 * model so portfolio, dashboard and desktop can never drift apart.
 * Raw values (for example `uiux-mobile` or `flutter`) are never rendered.
 */
export const categoryLabel = PROJECT_CATEGORY_LABELS
export const platformLabel = PROJECT_PLATFORM_LABELS
export const trackLabel: Record<string, string> = {
  design: 'Design', frontend: 'Front-End', both: 'Design + Code',
}
