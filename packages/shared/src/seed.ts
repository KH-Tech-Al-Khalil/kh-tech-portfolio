import { CONTENT_VERSION, type PortfolioContent, type Project } from './types'

/*
 * Seed content shipped with the portfolio.
 *
 * Team members, branding and services are real (KH-TECH: Khalil F Sarme —
 * front-end, Hama; Esmaeel M Khalil — UI/UX, Homs). Projects and
 * testimonials below are clearly-marked SAMPLE entries with generated
 * artwork so galleries/filters demo properly — replace them with real
 * work from the dashboard or mobile app, then publish.
 *
 * NOTE: site.email is a placeholder (hello@example.com). Replace it in
 * the dashboard before launch.
 */

function sampleProject(
  partial: Omit<Project, 'id' | 'gallery' | 'cover' | 'coverAlt' | 'order'> & {
    order: number
    galleryCaptions: [string, string, string]
  },
): Project {
  const { galleryCaptions, ...rest } = partial
  return {
    ...rest,
    id: `proj_${rest.slug}`,
    cover: `/images/projects/${rest.slug}-cover.svg`,
    coverAlt: `${rest.title} cover artwork`,
    gallery: galleryCaptions.map((caption, i) => ({
      id: `img_${rest.slug}_${i + 1}`,
      src: `/images/projects/${rest.slug}-${i + 1}.svg`,
      alt: `${rest.title} — ${caption}`,
      caption,
    })),
  }
}

export const seedContent: PortfolioContent = {
  version: CONTENT_VERSION,
  site: {
    brandName: 'KH',
    brandSuffix: 'TECH',
    tagline: 'UI/UX design & front-end development studio',
    heroEyebrow: 'UI/UX × Front-End — Hama & Homs, Syria',
    heroTitleTop: 'We design interfaces',
    heroTitleAccent: 'people love',
    heroTitleBottom: 'and build them pixel-perfect.',
    heroLead:
      'KH-TECH is a two-person studio pairing UI/UX design with modern front-end engineering. From first wireframe to production Vue, React and React Native code — one team, no hand-off gap.',
    email: 'hello@example.com',
    phone: '',
    location: 'Hama & Homs, Syria — working worldwide, remote-first',
    availability: 'Available for new projects — Q1 2027',
    availabilityOpen: true,
    stats: [
      { value: '2', label: 'Specialists, design + code' },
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
    title: 'KH-TECH — UI/UX Design & Front-End Development',
    description:
      'KH-TECH is a UI/UX and front-end studio (Vue, React, React Native) crafting accessible, pixel-perfect web and mobile products.',
    ogImage: '/images/og-cover.svg',
    keywords: [
      'UI/UX design',
      'front-end development',
      'Vue',
      'React',
      'React Native',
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
      points: ['Design tokens & theming', 'Component libraries', 'Glass & motion guidelines', 'Documentation'],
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
        'Cross-platform React Native apps with native feel: offline drafts, secure storage and store-ready builds via EAS.',
      points: ['React Native + Expo', 'Offline-first data', 'Push & deep links', 'App Store / Play release'],
      order: 3,
    },
    {
      id: 'svc_landing',
      icon: 'rocket',
      track: 'both',
      title: 'Landing Pages',
      description:
        'Conversion-focused marketing pages with striking visuals, glassmorphism and motion — designed and shipped by the same team.',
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
  team: [
    {
      id: 'member_khalil',
      name: 'Khalil F Sarme',
      role: 'Front-End Developer',
      track: 'frontend',
      bio: 'Front-end developer from Hama building fast, accessible web and mobile interfaces with Vue, React and React Native. Khalil turns designs into production code — design systems, dashboards and content tooling included.',
      location: 'Hama, Syria',
      initials: 'KS',
      photo: '',
      skills: ['Vue 3', 'React', 'React Native', 'TypeScript', 'Tailwind CSS', 'Vite', 'Expo'],
      hue: 258,
      socials: { github: 'https://github.com/khalilSarme' },
      order: 0,
    },
    {
      id: 'member_esmaeel',
      name: 'Esmaeel M Khalil',
      role: 'UI/UX Designer',
      track: 'design',
      bio: 'UI/UX designer from Homs crafting clean, human-centered interfaces. Esmaeel leads research, flows and visual design — from first sketch to a design system developers love to build from.',
      location: 'Homs, Syria',
      initials: 'EK',
      photo: '',
      skills: ['UI Design', 'UX Research', 'Figma', 'Prototyping', 'Design Systems', 'Branding'],
      hue: 190,
      socials: {},
      order: 1,
    },
  ],
  projects: [
    sampleProject({
      slug: 'lumen-fintech-dashboard',
      title: 'Lumen Fintech Dashboard (Sample)',
      client: 'Sample project',
      year: '2026',
      category: 'product',
      platform: 'vue',
      summary: 'A dark-mode analytics dashboard for tracking accounts, cards and spending in real time.',
      liveUrl: '',
      repoUrl: '',
      tags: ['Dashboard', 'Fintech', 'Data Viz'],
      services: ['UI/UX Design', 'Web Front-End'],
      stack: ['Vue 3', 'TypeScript', 'Tailwind CSS', 'Chart.js'],
      deliverables: ['Design system', 'Dashboard UI', 'Responsive build'],
      challenge: 'Sample case study: dense financial data had to stay readable at a glance, on desktop and mobile.',
      approach: 'We designed a glass-card layout with a clear hierarchy, then built it in Vue with typed chart components.',
      outcome: 'Sample outcome: a calm, scannable dashboard concept ready to replace with real metrics.',
      metrics: [
        { value: '12', label: 'Dashboard widgets' },
        { value: '2', label: 'Themes (dark/light)' },
      ],
      featured: true,
      order: 0,
      galleryCaptions: ['Overview screen', 'Accounts & cards', 'Spending analytics'],
    }),
    sampleProject({
      slug: 'souq-ecommerce-app',
      title: 'Souq E-Commerce App (Sample)',
      client: 'Sample project',
      year: '2026',
      category: 'uiux',
      platform: 'react-native',
      summary: 'Mobile shopping experience with smart search, one-tap checkout and order tracking.',
      liveUrl: '',
      repoUrl: '',
      tags: ['Mobile', 'E-Commerce', 'UX'],
      services: ['UI/UX Design', 'Mobile Apps'],
      stack: ['React Native', 'Expo', 'TypeScript'],
      deliverables: ['App UI kit', 'Clickable prototype', 'RN build'],
      challenge: 'Sample case study: reduce checkout drop-off on small screens with large touch targets and clear steps.',
      approach: 'Mapped the full purchase flow, prototyped in Figma, then implemented the same components in React Native.',
      outcome: 'Sample outcome: a three-step checkout flow concept with offline cart drafts.',
      metrics: [
        { value: '3', label: 'Checkout steps' },
        { value: '40+', label: 'Screens designed' },
      ],
      featured: true,
      order: 1,
      galleryCaptions: ['Home & categories', 'Product detail', 'Checkout flow'],
    }),
    sampleProject({
      slug: 'clinic-booking-platform',
      title: 'Clinic Booking Platform (Sample)',
      client: 'Sample project',
      year: '2025',
      category: 'frontend',
      platform: 'react',
      summary: 'Appointment booking for clinics: doctor search, live slots and patient reminders.',
      liveUrl: '',
      repoUrl: '',
      tags: ['Health', 'Booking', 'Web App'],
      services: ['Web Front-End', 'Design Systems'],
      stack: ['React', 'TypeScript', 'Tailwind CSS'],
      deliverables: ['Booking flow', 'Admin calendar', 'Accessibility pass'],
      challenge: 'Sample case study: patients of all ages needed to book in under a minute, in Arabic and English.',
      approach: 'Big type, forgiving forms and a step-by-step wizard; built as accessible React components.',
      outcome: 'Sample outcome: a booking concept with WCAG-minded contrast and keyboard support.',
      metrics: [
        { value: '<1 min', label: 'Target booking time' },
        { value: 'AA', label: 'Contrast target' },
      ],
      featured: true,
      order: 2,
      galleryCaptions: ['Doctor search', 'Pick a time slot', 'Confirmation & reminders'],
    }),
    sampleProject({
      slug: 'pulse-saas-landing',
      title: 'Pulse SaaS Landing (Sample)',
      client: 'Sample project',
      year: '2025',
      category: 'uiux',
      platform: 'uiux',
      summary: 'A glassmorphism marketing site concept for a SaaS analytics product.',
      liveUrl: '',
      repoUrl: '',
      tags: ['Landing', 'SaaS', 'Glassmorphism'],
      services: ['UI/UX Design', 'Landing Pages'],
      stack: ['Figma', 'Design tokens'],
      deliverables: ['Art direction', 'Landing design', 'Mobile variants'],
      challenge: 'Sample case study: stand out in a crowded SaaS market without sacrificing clarity.',
      approach: 'Ambient gradients, frosted-glass cards and one clear call to action per section.',
      outcome: 'Sample outcome: a landing concept showing the KH-TECH glass style in both themes.',
      metrics: [
        { value: '2', label: 'Theme variants' },
        { value: '1', label: 'Primary CTA per section' },
      ],
      featured: false,
      order: 3,
      galleryCaptions: ['Hero section', 'Feature glass cards', 'Pricing section'],
    }),
    sampleProject({
      slug: 'delivery-ui-kit',
      title: 'Delivery UI Kit (Sample)',
      client: 'Sample project',
      year: '2025',
      category: 'uiux',
      platform: 'uiux',
      summary: 'A reusable UI kit for food-delivery apps: menus, cart, tracking and ratings.',
      liveUrl: '',
      repoUrl: '',
      tags: ['UI Kit', 'Mobile', 'Design System'],
      services: ['UI/UX Design', 'Design Systems'],
      stack: ['Figma', 'Variables & tokens'],
      deliverables: ['60+ components', 'Token library', 'Usage docs'],
      challenge: 'Sample case study: one kit that adapts to many restaurant brands with a single token swap.',
      approach: 'Token-driven color/type, auto-layout components and documented states for every element.',
      outcome: 'Sample outcome: a kit concept that re-skins in minutes per brand.',
      metrics: [
        { value: '60+', label: 'Components' },
        { value: '1', label: 'Token file to rebrand' },
      ],
      featured: false,
      order: 4,
      galleryCaptions: ['Restaurant list', 'Menu & cart', 'Live order tracking'],
    }),
    sampleProject({
      slug: 'folio-portfolio-template',
      title: 'Folio Portfolio Template (Sample)',
      client: 'Sample project',
      year: '2024',
      category: 'frontend',
      platform: 'vue',
      summary: 'A portfolio template with a content dashboard — the same idea powering this very site.',
      liveUrl: '',
      repoUrl: '',
      tags: ['Portfolio', 'Dashboard', 'CMS'],
      services: ['Web Front-End', 'UI/UX Design'],
      stack: ['Vue 3', 'Vite', 'Tailwind CSS'],
      deliverables: ['Portfolio site', 'Admin dashboard', 'JSON content model'],
      challenge: 'Sample case study: non-technical owners needed to update every word and image themselves.',
      approach: 'One typed content.json, edited through a friendly dashboard and published via GitHub.',
      outcome: 'Sample outcome: the architecture behind KH-TECH itself.',
      metrics: [
        { value: '1', label: 'Content file' },
        { value: '0', label: 'Servers to maintain' },
      ],
      featured: false,
      order: 5,
      galleryCaptions: ['Home page', 'Project gallery', 'Content dashboard'],
    }),
  ],
  testimonials: [
    {
      id: 'quote_sample_1',
      quote:
        'Sample testimonial — replace this with a real client quote from the dashboard. KH-TECH designed and built our product UI end to end, and the hand-off gap simply did not exist.',
      name: 'Sample Client',
      role: 'Product Manager',
      company: 'Sample Company',
      avatar: '',
      rating: 5,
      order: 0,
    },
    {
      id: 'quote_sample_2',
      quote:
        'Sample testimonial — swap in real feedback here. The design system they delivered made our dark and light themes consistent across web and mobile.',
      name: 'Sample Founder',
      role: 'Founder',
      company: 'Sample Startup',
      avatar: '',
      rating: 5,
      order: 1,
    },
  ],
}
