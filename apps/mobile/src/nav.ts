/** In-app navigation state (no navigation library — tab bar + stack). */

export type TabName = 'home' | 'content' | 'projects' | 'publish'

export type Route =
  | { name: 'tab'; tab: TabName }
  | { name: 'site' }
  | { name: 'seo' }
  | { name: 'theme' }
  | { name: 'services' }
  | { name: 'service'; id: string }
  | { name: 'process' }
  | { name: 'processStep'; id: string }
  | { name: 'team' }
  | { name: 'teamMember'; id: string }
  | { name: 'testimonials' }
  | { name: 'testimonial'; id: string }
  | { name: 'project'; id: string }

export interface Nav {
  /** Push a screen onto the stack. */
  push: (route: Route) => void
  /** Pop the top screen (no-op at a tab root). */
  pop: () => void
  /** Switch tab and reset the stack to that tab root. */
  goTab: (tab: TabName) => void
}

export function routeTitle(route: Route): string {
  switch (route.name) {
    case 'tab':
      return route.tab === 'home'
        ? 'KH-TECH Dashboard'
        : route.tab === 'content'
          ? 'Content'
          : route.tab === 'projects'
            ? 'Projects'
            : 'Publish'
    case 'site':
      return 'Site & Hero'
    case 'seo':
      return 'SEO'
    case 'theme':
      return 'Theme'
    case 'services':
      return 'Services'
    case 'service':
      return 'Edit Service'
    case 'process':
      return 'Process'
    case 'processStep':
      return 'Edit Step'
    case 'team':
      return 'Team'
    case 'teamMember':
      return 'Edit Team Member'
    case 'testimonials':
      return 'Testimonials'
    case 'testimonial':
      return 'Edit Testimonial'
    case 'project':
      return 'Edit Project'
  }
}
