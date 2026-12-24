// Mocked-fetch tests for team (pull-request) publishing.
// Run: node test/team-publish.test.mjs   (bundles src/lib/github.ts with esbuild)
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'

const outfile = '/tmp/kh-github-bundle.mjs'
await build({
  entryPoints: [fileURLToPath(new URL('../src/lib/github.ts', import.meta.url))],
  bundle: true, format: 'esm', outfile, logLevel: 'silent',
  alias: { '@kh-tech/shared': fileURLToPath(new URL('../../../packages/shared/src/index.ts', import.meta.url)) },
})
const gh = await import(outfile)

const settings = {
  owner: 'khalilSarme', repo: 'kh-tech-portfolio', branch: 'main',
  contentPath: 'apps/portfolio/src/data/content.json',
  imagesDir: 'apps/portfolio/public/images',
  token: 'github_pat_test', publishMode: 'pull-request',
}
const content = { site: { brandName: 'ZZ' } } // normalizeContent fills the rest

let calls = []
function mockFetch(handler) {
  calls = []
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url)
    calls.push({ method: init.method ?? 'GET', path: u.pathname + u.search, body: init.body ? JSON.parse(init.body) : null })
    const r = handler(u.pathname + u.search, init.method ?? 'GET', init.body ? JSON.parse(init.body) : null)
    return { ok: r.status < 300, status: r.status, json: async () => r.body }
  }
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64')

// 1) branch name sanitization
assert.equal(gh.memberBranchName('Esmaeel-M.Khalil'), 'content/esmaeel-m.khalil')
assert.equal(gh.memberBranchName('weird name!'), 'content/weird-name')

// 2) fresh member: branch created, content committed to it, PR opened
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'esmaeel' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base1' } } }
  if (path.endsWith('/git/ref/heads/content/esmaeel')) return calls.filter(c => c.method === 'POST').length
    ? { status: 200, body: { object: { sha: 'base1' } } } : { status: 404, body: { message: 'Not Found' } }
  if (path.endsWith('/git/refs') && method === 'POST') return { status: 201, body: {} }
  if (path.includes('/contents/') && method === 'GET') return { status: 200, body: { sha: 'blob1', content: b64({}) } }
  if (path.includes('/contents/') && method === 'PUT') return { status: 200, body: { content: { sha: 'blob2' }, commit: { html_url: 'https://x/commit' } } }
  if (path.includes('/pulls?')) return { status: 200, body: [] }
  if (path.endsWith('/pulls') && method === 'POST') return { status: 201, body: { number: 7, html_url: 'https://x/pull/7', title: 't' } }
  throw new Error('unexpected ' + method + ' ' + path)
})
let r = await gh.publishViaPullRequest(settings, content, 'msg')
assert.equal(r.pr.number, 7); assert.equal(r.prCreated, true); assert.equal(r.branch, 'content/esmaeel')
const put = calls.find(c => c.method === 'PUT')
assert.equal(put.body.branch, 'content/esmaeel')
const createRef = calls.find(c => c.path.endsWith('/git/refs'))
assert.equal(createRef.body.ref, 'refs/heads/content/esmaeel'); assert.equal(createRef.body.sha, 'base1')
const prPost = calls.find(c => c.path.endsWith('/pulls') && c.method === 'POST')
assert.equal(prPost.body.head, 'content/esmaeel'); assert.equal(prPost.body.base, 'main')

// 3) open PR exists: reuse, no reset, no new PR
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'mobiledev' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base2' } } }
  if (path.endsWith('/git/ref/heads/content/mobiledev')) return { status: 200, body: { object: { sha: 'head2' } } }
  if (path.includes('/pulls?state=open')) return { status: 200, body: [{ number: 9, html_url: 'https://x/pull/9', title: 't', head: { sha: 'head2' } }] }
  if (path.includes('/contents/') && method === 'GET') return { status: 200, body: { sha: 'blob1', content: b64({}) } }
  if (path.includes('/contents/') && method === 'PUT') return { status: 200, body: { content: { sha: 'blob3' }, commit: { html_url: 'https://x/c' } } }
  throw new Error('unexpected ' + method + ' ' + path)
})
r = await gh.publishViaPullRequest(settings, content, 'msg')
assert.equal(r.pr.number, 9); assert.equal(r.prCreated, false)
assert.ok(!calls.some(c => c.method === 'PATCH'), 'no reset while PR open')
assert.ok(!calls.some(c => c.path.endsWith('/pulls') && c.method === 'POST'), 'no duplicate PR')

// 4) stale branch == merged PR head: force-reset to base before committing
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'returning' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base3' } } }
  if (path.endsWith('/git/ref/heads/content/returning') && method === 'GET') return { status: 200, body: { object: { sha: 'oldhead' } } }
  if (path.endsWith('/git/refs/heads/content/returning') && method === 'PATCH') return { status: 200, body: {} }
  if (path.includes('/pulls?state=open')) return { status: 200, body: [] }
  if (path.includes('/pulls?state=all')) return { status: 200, body: [{ number: 3, html_url: 'https://x/pull/3', title: 't', head: { sha: 'oldhead' } }] }
  if (path.includes('/contents/') && method === 'GET') return { status: 200, body: { sha: 'blob1', content: b64({}) } }
  if (path.includes('/contents/') && method === 'PUT') return { status: 200, body: { content: { sha: 'blob4' }, commit: { html_url: 'https://x/c' } } }
  if (path.endsWith('/pulls') && method === 'POST') return { status: 201, body: { number: 11, html_url: 'https://x/pull/11', title: 't' } }
  throw new Error('unexpected ' + method + ' ' + path)
})
r = await gh.publishViaPullRequest(settings, content, 'msg')
const patch = calls.find(c => c.method === 'PATCH')
assert.ok(patch && patch.body.sha === 'base3' && patch.body.force === true, 'stale branch reset')

// 5) no diff: friendly error, no commit, no PR
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'uptodate' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base4' } } }
  if (path.endsWith('/git/ref/heads/content/uptodate')) return { status: 200, body: { object: { sha: 'base4' } } }
  if (path.includes('/pulls?')) return { status: 200, body: [] }
  if (path.includes('/contents/') && method === 'GET') return { status: 200, body: { sha: 'blob1', content: b64(content) } }
  throw new Error('unexpected ' + method + ' ' + path)
})
await assert.rejects(() => gh.publishViaPullRequest(settings, content, 'msg'), /Nothing to submit/)
assert.ok(!calls.some(c => c.method === 'PUT' || (c.path.endsWith('/pulls') && c.method === 'POST')))

// 6) mode forcing: known non-owner always pull-request; owner/unknown keep stored
assert.equal(gh.effectivePublishMode('esmaeel', 'khalilSarme', 'direct'), 'pull-request')
assert.equal(gh.effectivePublishMode('esmaeel', 'khalilSarme', 'pull-request'), 'pull-request')
assert.equal(gh.effectivePublishMode('KhalilSarme', 'khalilSarme', 'direct'), 'direct')
assert.equal(gh.effectivePublishMode('khalilSarme', 'khalilSarme', 'pull-request'), 'pull-request')
assert.equal(gh.effectivePublishMode('', 'khalilSarme', 'direct'), 'direct')
assert.ok(gh.isNonOwner('esmaeel', 'khalilSarme') && !gh.isNonOwner('', 'khalilSarme') && !gh.isNonOwner('KHALILSARME', 'khalilSarme'))

// 7) image upload: member with stored "direct" still commits to member branch
const fakeFile = { name: 'Shot.PNG', arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'esmaeel' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base1' } } }
  if (path.endsWith('/git/ref/heads/content/esmaeel')) return { status: 200, body: { object: { sha: 'base1' } } }
  if (path.includes('/pulls?')) return { status: 200, body: [] }
  if (path.includes('/contents/') && method === 'GET') return { status: 404, body: { message: 'Not Found' } }
  if (path.includes('/contents/') && method === 'PUT') return { status: 200, body: { content: { sha: 'img1' }, commit: { html_url: 'https://x/c' } } }
  throw new Error('unexpected ' + method + ' ' + path)
})
await gh.uploadImage({ ...settings, publishMode: 'direct' }, fakeFile, 'projects')
assert.equal(calls.find(c => c.method === 'PUT').body.branch, 'content/esmaeel')

// 8) image upload: owner in direct mode still commits to main
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'khalilSarme' } }
  if (path.includes('/contents/') && method === 'GET') return { status: 404, body: { message: 'Not Found' } }
  if (path.includes('/contents/') && method === 'PUT') return { status: 200, body: { content: { sha: 'img2' }, commit: { html_url: 'https://x/c' } } }
  throw new Error('unexpected ' + method + ' ' + path)
})
await gh.uploadImage({ ...settings, publishMode: 'direct' }, fakeFile, 'projects')
assert.equal(calls.find(c => c.method === 'PUT').body.branch, 'main')

console.log('team-publish tests: all passed')
