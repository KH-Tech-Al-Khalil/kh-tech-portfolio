import { normalizeContent, type PortfolioContent } from '@kh-tech/shared'
import raw from '../data/content.json'

/** THE content source — committed by the dashboard / mobile managers. */
export const content: PortfolioContent = normalizeContent(raw)

/** Resolve a content image path against Vite's BASE_URL (e.g. /<repo>/). */
export function assetUrl(src: string | undefined | null): string {
  if (!src) return ''
  if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:') || src.startsWith('blob:')) return src
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/?$/, '/')}${src.replace(/^\//, '')}`
}

export const categoryLabel: Record<string, string> = {
  uiux: 'UI/UX', frontend: 'Front-End', product: 'Product',
}
export const platformLabel: Record<string, string> = {
  vue: 'Vue', react: 'React', 'react-native': 'React Native', uiux: 'UI/UX', other: 'Other',
}
export const trackLabel: Record<string, string> = {
  design: 'Design', frontend: 'Front-End', both: 'Design + Code',
}
