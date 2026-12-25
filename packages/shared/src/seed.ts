import { CONTENT_VERSION, type PortfolioContent } from './types'

/*
 * Seed content shipped with the portfolio / used when the dashboard resets.
 *
 * Branding, services and process are the real KH-TECH defaults. Team,
 * projects and testimonials intentionally start EMPTY — Khalil cleared the
 * sample data to build the portfolio up with real entries from the
 * dashboard, then publish.
 *
 * NOTE: site.email is a placeholder (hello@example.com) in this seed; the
 * live content.json carries the real address. Replace it in the dashboard
 * after a reset.
 */

export const seedContent: PortfolioContent = {
  version: CONTENT_VERSION,
  site: {
    brandName: 'KH',
    brandSuffix: 'TECH',
    logo: '/images/logo.png',
    tagline: 'UI/UX design, web & mobile front-end development studio',
    heroEyebrow: 'UI/UX × Web & Mobile Front-End — Hama & Homs, Syria',
    heroTitleTop: 'We design interfaces',
    heroTitleAccent: 'people love',
    heroTitleBottom: 'and build them pixel-perfect.',
    heroLead:
      'KH-TECH is a studio pairing UI/UX design with modern web and mobile front-end engineering. From first wireframe to production Vue, React, React Native and Flutter code — one team, no hand-off gap.',
    email: 'hello@example.com',
    phone: '',
    location: 'Hama & Homs, Syria — working worldwide, remote-first',
    availability: 'Available for new projects — Q1 2027',
    availabilityOpen: true,
    stats: [
      { value: 'Web + Mobile', label: 'Interfaces designed & built in-house' },
      { value: '100%', label: 'Responsive, accessible builds' },
      { value: 'Vue · React', label: 'Production front-end stacks' },
      { value: 'Figma → Code', label: 'Zero hand-off loss' },
    ],
    clients: [],
    marquee: [
      'UI/UX Design',
      'Vue 3',
      'React',
      'React Native',
      'Flutter',
      'Mobile UI',
      'Design Systems',
      'TypeScript',
      'Tailwind CSS',
      'Prototyping',
      'Accessibility',
      'Motion Design',
    ],
    socials: {
      github: 'https://github.com/khalilSarme',
    },
    footerNote: 'Designed and built by KH-TECH.',
  },
  seo: {
    title: 'KH-TECH — UI/UX Design, Web & Mobile Front-End Development',
    description:
      'KH-TECH is a UI/UX, web and mobile front-end studio (Vue, React, React Native, Flutter) crafting accessible, pixel-perfect websites and mobile app interfaces.',
    ogImage: '/images/og-cover.png',
    keywords: [
      'UI/UX design',
      'front-end development',
      'Vue',
      'React',
      'React Native',
      'mobile app development',
      'mobile UI design',
      'Flutter',
      'design systems',
      'KH-TECH',
    ],
  },
  theme: {
    defaultMode: 'dark',
    accentHue: 258,
  },
  services: [
    {
      id: 'svc_uiux',
      icon: 'pen-tool',
      track: 'design',
      title: 'UI/UX Design',
      description:
        'Research-driven product design: flows, wireframes and polished interfaces that feel effortless on every screen size.',
      points: ['UX research & user flows', 'Wireframes to hi-fi UI', 'Interactive Figma prototypes', 'Usability reviews'],
      order: 0,
    },
    {
      id: 'svc_design_systems',
      icon: 'layers',
      track: 'both',
      title: 'Design Systems',
      description:
        'Token-based component libraries that keep design and code in sync — dark/light themes included from day one.',
      points: ['Design tokens & theming', 'Component libraries', 'Motion & interaction guidelines', 'Documentation'],
      order: 1,
    },
    {
      id: 'svc_frontend_web',
      icon: 'code',
      track: 'frontend',
      title: 'Web Front-End',
      description:
        'Fast, accessible Vue and React applications with TypeScript — dashboards, marketing sites and full product UIs.',
      points: ['Vue 3 & React + TypeScript', 'Tailwind CSS builds', 'Performance & SEO', 'CMS-driven content'],
      order: 2,
    },
    {
      id: 'svc_mobile',
      icon: 'smartphone',
      track: 'frontend',
      title: 'Mobile Apps',
      description:
        'Mobile app interfaces and cross-platform builds — React Native and Flutter apps with a native feel: offline drafts, secure storage and store-ready releases.',
      points: ['React Native + Flutter', 'Mobile UI development', 'Offline-first data', 'App Store / Play release'],
      order: 3,
    },
    {
      id: 'svc_landing',
      icon: 'rocket',
      track: 'both',
      title: 'Landing Pages',
      description:
        'Conversion-focused marketing pages with striking visuals, refined typography and motion — designed and shipped by the same team.',
      points: ['Art direction', 'Copy structure', 'Animation & micro-interactions', 'Analytics-ready'],
      order: 4,
    },
    {
      id: 'svc_redesign',
      icon: 'refresh',
      track: 'both',
      title: 'Redesign & Audit',
      description:
        'We audit your existing product, find the friction, and redesign + rebuild the flows that matter most.',
      points: ['UX & accessibility audit', 'Heuristic evaluation', 'Prioritized fix roadmap', 'Incremental rebuild'],
      order: 5,
    },
  ],
  process: [
    {
      id: 'step_discover',
      number: '01',
      title: 'Discover',
      description:
        'We dig into your goals, users and constraints, then agree on scope, success metrics and a realistic timeline.',
      duration: '2–4 days',
      order: 0,
    },
    {
      id: 'step_design',
      number: '02',
      title: 'Design',
      description:
        'Flows and wireframes first, then a polished UI in Figma with a clickable prototype you can test with real users.',
      duration: '1–3 weeks',
      order: 1,
    },
    {
      id: 'step_build',
      number: '03',
      title: 'Build',
      description:
        'The same team writes the production front-end — Vue, React or React Native — with accessibility and performance baked in.',
      duration: '2–6 weeks',
      order: 2,
    },
    {
      id: 'step_ship',
      number: '04',
      title: 'Ship & Support',
      description:
        'Deployment, QA across devices, handover docs, and a content dashboard so you can update everything yourself.',
      duration: 'Ongoing',
      order: 3,
    },
  ],
  team: [],
  projects: [],
  testimonials: [],
}
