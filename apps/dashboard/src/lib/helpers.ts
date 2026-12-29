import { KNOWN_SERVICE_ICONS, cloneContent, uid } from '@kh-tech/shared'

export type SectionId =
  | 'overview' | 'site' | 'seo' | 'theme' | 'services' | 'process'
  | 'team' | 'projects' | 'testimonials' | 'publish' | 'licenses' | 'help'

export const SECTIONS: { id: SectionId; label: string; icon: string; ownerOnly?: boolean }[] = [
  { id: 'overview', label: 'Overview', icon: 'layout-dashboard' },
  { id: 'site', label: 'Site & Hero', icon: 'home' },
  { id: 'seo', label: 'SEO', icon: 'search-check' },
  { id: 'theme', label: 'Theme', icon: 'palette' },
  { id: 'services', label: 'Services', icon: 'sparkles' },
  { id: 'process', label: 'Process', icon: 'list-checks' },
  { id: 'team', label: 'Team', icon: 'users' },
  { id: 'projects', label: 'Projects', icon: 'layout-grid' },
  { id: 'testimonials', label: 'Testimonials', icon: 'message-square-quote' },
  { id: 'publish', label: 'Publish / GitHub', icon: 'rocket' },
  { id: 'licenses', label: 'Licenses', icon: 'key-round', ownerOnly: true },
  { id: 'help', label: 'Settings / Help', icon: 'sliders-horizontal' },
]

export function sectionForPath(path: string): SectionId {
  if (path.startsWith('theme')) return 'theme'
  if (path.startsWith('site')) return 'site'
  if (path.startsWith('seo')) return 'seo'
  if (path.startsWith('services')) return 'services'
  if (path.startsWith('process')) return 'process'
  if (path.startsWith('team')) return 'team'
  if (path.startsWith('projects')) return 'projects'
  if (path.startsWith('testimonials')) return 'testimonials'
  return 'overview'
}

/** Resolve a stored image path/URL to something an <img> can load for preview. */
export function previewSrc(src: string, siteUrl = ''): string {
  const v = src.trim()
  if (!v) return ''
  if (v.startsWith('http://') || v.startsWith('https://') || v.startsWith('blob:') || v.startsWith('data:')) return v
  // Protocol-relative and scheme URLs are never local previews.
  if (v.startsWith('//')) return ''
  // Public paths resolve against the configured repo's Pages URL; until the
  // repo is configured there is nothing to resolve against, so return the
  // path as-is (the preview simply won't load yet).
  if (v.startsWith('/') && siteUrl) return siteUrl.replace(/\/$/, '') + v
  return v.startsWith('/') ? v : ''
}

export function moveItem<T extends { order: number }>(list: T[], index: number, dir: -1 | 1): void {
  const target = index + dir
  if (target < 0 || target >= list.length) return
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  list.forEach((it, i) => { it.order = i })
}

export function duplicateItem<T extends { id: string; order: number }>(list: T[], index: number, idPrefix: string): T {
  const copy = cloneContent(list[index])
  copy.id = uid(idPrefix)
  list.splice(index + 1, 0, copy)
  list.forEach((it, i) => { it.order = i })
  return copy
}

export function removeItem<T extends { order: number }>(list: T[], index: number): void {
  list.splice(index, 1)
  list.forEach((it, i) => { it.order = i })
}

export const SOCIAL_KEYS = ['linkedin', 'github', 'dribbble', 'behance', 'website', 'x', 'instagram'] as const
// Selectable service icons (canonical list lives in @kh-tech/shared so
// validation and the picker can never drift). Aliases refresh-cw /
// message-circle are accepted in stored content but not offered twice.
export const SERVICE_ICONS = KNOWN_SERVICE_ICONS.filter(
  (icon) => icon !== 'refresh-cw' && icon !== 'message-circle',
)
