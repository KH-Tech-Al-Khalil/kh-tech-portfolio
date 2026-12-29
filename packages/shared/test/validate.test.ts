import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  PROJECT_CATEGORIES,
  PROJECT_CATEGORY_LABELS,
  PROJECT_PLATFORMS,
  PROJECT_PLATFORM_LABELS,
  cloneContent,
  contentHealth,
  emptyProject,
  emptyTestimonial,
  normalizeContent,
  normalizeProjectCategory,
  normalizeProjectPlatform,
  pagesSiteUrl,
  projectTaxonomyNote,
  seedContent,
  slugify,
  validateContent,
} from '../src/index'

describe('seed content', () => {
  test('has no validation errors', () => {
    const errors = validateContent(seedContent).filter(
      (i) => i.severity === 'error',
    )
    assert.deepEqual(errors, [])
  })

  test('starts clean: no team, projects or testimonials', () => {
    assert.deepEqual(seedContent.team, [])
    assert.deepEqual(seedContent.projects, [])
    assert.deepEqual(seedContent.testimonials, [])
  })

  test('keeps the real services and process defaults', () => {
    assert.ok(seedContent.services.length > 0)
    assert.ok(seedContent.process.length > 0)
    for (const service of seedContent.services) {
      assert.ok(service.title.length > 0)
      assert.ok(service.icon.length > 0)
    }
  })

  test('empty team/projects are warnings, not publish-blocking errors', () => {
    const issues = validateContent(seedContent)
    assert.ok(
      issues.some((i) => i.path === 'projects' && i.severity === 'warning'),
    )
    assert.ok(issues.some((i) => i.path === 'team' && i.severity === 'warning'))
    assert.equal(
      issues.filter((i) => i.severity === 'error').length,
      0,
    )
  })
})

describe('normalizeContent', () => {
  test('never throws on garbage input', () => {
    for (const input of [null, undefined, 42, 'nope', [], { projects: 'x' }]) {
      const content = normalizeContent(input)
      assert.equal(content.version, 2)
      assert.ok(Array.isArray(content.projects))
      assert.ok(Array.isArray(content.team))
    }
  })

  test('fills ids, slugs, initials and clamps numbers', () => {
    const content = normalizeContent({
      team: [{ name: 'Ada Lovelace', hue: 999 }],
      projects: [{ title: 'My Cool App!', gallery: [{ src: '/images/a.svg' }] }],
      theme: { defaultMode: 'banana', accentHue: -50 },
      testimonials: [{ quote: 'Great', name: 'Sam', rating: 99 }],
    })
    assert.equal(content.team[0].initials, 'AL')
    assert.equal(content.team[0].hue, 360)
    assert.ok(content.team[0].id.length > 0)
    assert.equal(content.projects[0].slug, 'my-cool-app')
    assert.ok(content.projects[0].gallery[0].id.length > 0)
    assert.equal(content.theme.defaultMode, 'dark')
    assert.equal(content.theme.accentHue, 0)
    assert.equal(content.testimonials[0].rating, 5)
  })

  test('round-trips the seed unchanged (ids preserved)', () => {
    const roundTripped = normalizeContent(cloneContent(seedContent))
    assert.deepEqual(roundTripped, seedContent)
  })
})

describe('validateContent', () => {
  test('flags duplicate slugs and missing covers as errors', () => {
    const content = cloneContent(seedContent)
    content.projects = [0, 1, 2].map((i) => ({
      ...emptyProject(i),
      title: `Project ${i}`,
      slug: `project-${i}`,
      cover: '/images/cover.svg',
      coverAlt: 'Cover',
    }))
    content.projects[1].slug = content.projects[0].slug
    content.projects[2].cover = ''
    const errors = validateContent(content).filter((i) => i.severity === 'error')
    assert.ok(errors.some((i) => i.path === 'projects[1].slug'))
    assert.ok(errors.some((i) => i.path === 'projects[2].cover'))
  })

  test('flags bad email and relative liveUrl', () => {
    const content = cloneContent(seedContent)
    content.site.email = 'not-an-email'
    content.projects = [
      { ...emptyProject(0), liveUrl: 'example.com/demo' },
    ]
    const errors = validateContent(content).filter((i) => i.severity === 'error')
    assert.ok(errors.some((i) => i.path === 'site.email'))
    assert.ok(errors.some((i) => i.path === 'projects[0].liveUrl'))
  })

  test('empty project from factory reports required fields', () => {
    const content = cloneContent(seedContent)
    content.projects = [emptyProject(0)]
    const errors = validateContent(content).filter((i) => i.severity === 'error')
    assert.ok(errors.length >= 3)
  })

  test('contentHealth scores seed highly despite placeholder warnings', () => {
    const { errors, score } = contentHealth(seedContent)
    assert.equal(errors.length, 0)
    assert.ok(score >= 80, `score=${score}`)
  })
})

describe('project taxonomy', () => {
  test('offers every project type and platform with human labels', () => {
    assert.deepEqual(
      PROJECT_CATEGORIES.map((option) => option.value),
      ['uiux', 'web-frontend', 'mobile-app', 'uiux-web', 'uiux-mobile', 'uiux-mobile-web', 'product'],
    )
    assert.deepEqual(
      PROJECT_PLATFORMS.map((option) => option.value),
      ['vue', 'react', 'react-native', 'flutter', 'figma', 'other'],
    )
    for (const option of [...PROJECT_CATEGORIES, ...PROJECT_PLATFORMS]) {
      assert.ok(option.label.length > 0)
      assert.ok(option.description.length > 0)
      assert.notEqual(option.label, option.value)
    }
    assert.equal(PROJECT_CATEGORY_LABELS['mobile-app'], 'Mobile App')
    assert.equal(PROJECT_CATEGORY_LABELS.uiux, 'UI/UX Design only')
    assert.equal(PROJECT_PLATFORM_LABELS.flutter, 'Flutter')
    assert.equal(PROJECT_PLATFORM_LABELS.figma, 'Figma / UI design')
  })

  test('migrates legacy category/platform values during normalization', () => {
    assert.equal(normalizeProjectCategory('frontend'), 'web-frontend')
    assert.equal(normalizeProjectCategory('uiux-mobile'), 'uiux-mobile')
    assert.equal(normalizeProjectCategory('banana'), 'product')
    assert.equal(normalizeProjectPlatform('uiux'), 'figma')
    assert.equal(normalizeProjectPlatform('flutter'), 'flutter')
    assert.equal(normalizeProjectPlatform('banana'), 'other')

    const content = normalizeContent({
      projects: [
        { title: 'Legacy web', category: 'frontend', platform: 'vue' },
        { title: 'Legacy design', category: 'uiux', platform: 'uiux' },
        { title: 'Mobile build', category: 'mobile-app', platform: 'flutter' },
      ],
    })
    assert.deepEqual(
      content.projects.map((project) => [project.category, project.platform]),
      [
        ['web-frontend', 'vue'],
        ['uiux', 'figma'],
        ['mobile-app', 'flutter'],
      ],
    )
  })

  test('validation rejects taxonomy values outside the shared lists', () => {
    const content = cloneContent(seedContent)
    content.projects = [
      {
        ...emptyProject(0),
        title: 'Broken taxonomy',
        slug: 'broken-taxonomy',
        cover: '/images/cover.svg',
        coverAlt: 'Cover',
        category: 'banana' as never,
        platform: 'banana' as never,
      },
    ]
    const errors = validateContent(content).filter((i) => i.severity === 'error')
    assert.ok(errors.some((i) => i.path === 'projects[0].category'))
    assert.ok(errors.some((i) => i.path === 'projects[0].platform'))
  })

  test('factory defaults use valid taxonomy values', () => {
    const project = emptyProject(0)
    assert.ok(PROJECT_CATEGORIES.some((option) => option.value === project.category))
    assert.ok(PROJECT_PLATFORMS.some((option) => option.value === project.platform))
  })
})

describe('audit regressions', () => {
  test('normalize sorts by order, reindexes, dedupes ids and list entries', () => {
    const content = normalizeContent({
      services: [
        { id: 'svc_a', title: 'Second', order: 5, points: [' One ', 'One', '', 'Two'] },
        { id: 'svc_a', title: 'First', order: 1 },
      ],
    })
    assert.deepEqual(content.services.map((s) => s.title), ['First', 'Second'])
    assert.deepEqual(content.services.map((s) => s.order), [0, 1])
    assert.notEqual(content.services[0].id, content.services[1].id)
    assert.deepEqual(content.services[1].points, ['One', 'Two'])
  })

  test('validation rejects unsafe social URLs, bad slugs and duplicate ids', () => {
    const content = cloneContent(seedContent)
    content.site.socials = { website: 'javascript:alert(1)' }
    content.projects = [
      { ...emptyProject(0), id: 'dup', title: 'A', slug: 'Bad Slug!', cover: '//evil.example/x.png', coverAlt: 'x' },
      { ...emptyProject(1), id: 'dup', title: 'B', slug: 'ok-slug', cover: '/images/b.png', coverAlt: 'x' },
    ]
    const errors = validateContent(content).filter((i) => i.severity === 'error')
    assert.ok(errors.some((i) => i.path === 'site.socials.website'))
    assert.ok(errors.some((i) => i.path === 'projects[0].slug'))
    assert.ok(errors.some((i) => i.path === 'projects[0].cover'))
    assert.ok(errors.some((i) => i.path === 'projects[1].id'))
  })

  test('new testimonial does not invent a 5-star rating', () => {
    assert.equal(emptyTestimonial(0).rating, 0)
  })
})

describe('slugify', () => {
  test('handles spaces, punctuation and accents', () => {
    assert.equal(slugify('Café Menu — v2!'), 'cafe-menu-v2')
    assert.equal(slugify('  Hello   World  '), 'hello-world')
  })
})

describe('pagesSiteUrl', () => {
  test('derives project-site and user-site URLs from owner/repo', () => {
    assert.equal(
      pagesSiteUrl({ owner: 'someone', repo: 'kh-tech-portfolio' }),
      'https://someone.github.io/kh-tech-portfolio/',
    )
    assert.equal(
      pagesSiteUrl({ owner: 'someone', repo: 'someone.github.io' }),
      'https://someone.github.io/',
    )
  })

  test('preset defaults resolve to the live site; placeholder/empty do not', () => {
    assert.equal(
      pagesSiteUrl({ owner: 'KH-Tech-Al-Khalil', repo: 'kh-tech-portfolio' }),
      'https://kh-tech-al-khalil.github.io/kh-tech-portfolio/',
    )
    assert.equal(
      pagesSiteUrl({ owner: 'your-github-username', repo: 'kh-tech-portfolio' }),
      '',
    )
    assert.equal(pagesSiteUrl({ owner: '', repo: 'x' }), '')
  })
})

describe('og image validation', () => {
  const ogIssues = (ogImage: string) => {
    const content = cloneContent(seedContent)
    content.seo.ogImage = ogImage
    return validateContent(content).filter((i) => i.path === 'seo.ogImage')
  }

  test('relative path does not warn (build absolutizes it)', () => {
    assert.deepEqual(ogIssues('/images/og-cover.png'), [])
  })

  test('full https URL does not warn', () => {
    assert.deepEqual(ogIssues('https://example.com/og.png'), [])
  })

  test('empty warns, http warns, broken values error', () => {
    assert.equal(ogIssues('')[0]?.severity, 'warning')
    assert.equal(ogIssues('http://example.com/og.png')[0]?.severity, 'warning')
    assert.equal(ogIssues('//example.com/og.png')[0]?.severity, 'error')
    assert.equal(ogIssues('images/og.png')[0]?.severity, 'error')
    assert.equal(ogIssues('javascript:alert(1)')[0]?.severity, 'error')
  })
})

describe('taxonomy combination notes', () => {
  test('mobile-first web work does not warn', () => {
    assert.equal(projectTaxonomyNote('uiux-mobile-web', 'react'), null)
    assert.equal(projectTaxonomyNote('uiux-mobile-web', 'vue'), null)
    // Existing live combination (Noor Clinic) is only an info hint.
    assert.equal(projectTaxonomyNote('uiux-mobile', 'react')?.level, 'info')
    assert.equal(projectTaxonomyNote('mobile-app', 'vue')?.level, 'info')
  })

  test('genuinely contradictory combinations still warn', () => {
    assert.equal(projectTaxonomyNote('uiux', 'flutter')?.level, 'warn')
    assert.equal(projectTaxonomyNote('uiux-web', 'figma')?.level, 'warn')
    assert.equal(projectTaxonomyNote('web-frontend', 'flutter')?.level, 'warn')
    assert.equal(projectTaxonomyNote('uiux-mobile-web', 'flutter')?.level, 'warn')
    assert.equal(projectTaxonomyNote('uiux-mobile', 'flutter'), null)
    assert.equal(projectTaxonomyNote('product', 'react'), null)
  })
})
