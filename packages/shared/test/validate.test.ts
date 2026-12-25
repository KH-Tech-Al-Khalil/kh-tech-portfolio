import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  cloneContent,
  contentHealth,
  emptyProject,
  normalizeContent,
  pagesSiteUrl,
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
