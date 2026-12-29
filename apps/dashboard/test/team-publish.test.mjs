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
  owner: 'KH-Tech-Al-Khalil', repo: 'kh-tech-portfolio', branch: 'main',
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
// Repo owner is the org; owner identity is the personal login.
assert.equal(gh.OWNER_LOGIN, 'khalilSarme')
assert.equal(gh.DEFAULT_REPO_OWNER, 'KH-Tech-Al-Khalil')
assert.equal(gh.effectivePublishMode('esmaeelkhalil64-sudo', 'direct'), 'pull-request')
assert.equal(gh.effectivePublishMode('esmaeelkhalil64-sudo', 'pull-request'), 'pull-request')
assert.equal(gh.effectivePublishMode('KhalilSarme', 'direct'), 'direct')
assert.equal(gh.effectivePublishMode('khalilSarme', 'pull-request'), 'pull-request')
assert.equal(gh.effectivePublishMode('', 'direct'), 'direct')
assert.ok(gh.isNonOwner('esmaeelkhalil64-sudo') && !gh.isNonOwner('') && !gh.isNonOwner('KHALILSARME'))
assert.ok(gh.isOwnerLogin('khalilSarme') && !gh.isOwnerLogin('KH-Tech-Al-Khalil'))

// 7) image upload: member with stored "direct" still commits to member branch
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const fakeFile = { name: 'Shot.PNG', size: PNG_BYTES.length, arrayBuffer: async () => PNG_BYTES.buffer }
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

// 9) publish decision fails closed: no verified owner identity -> refuse direct
assert.throws(() => gh.decidePublishMode('', 'direct'), /refused/)
assert.throws(() => gh.decidePublishMode('', 'direct', new Error('network')), /refused/)
assert.throws(() => gh.decidePublishMode('khalilSarme', 'direct', new Error('network')), /refused/)
assert.equal(gh.decidePublishMode('khalilSarme', 'direct'), 'direct')
assert.equal(gh.decidePublishMode('esmaeel', 'direct'), 'pull-request')
assert.equal(gh.decidePublishMode('esmaeel', 'pull-request'), 'pull-request')
assert.equal(gh.decidePublishMode('', 'pull-request', new Error('x')), 'pull-request')

// 10) non-owner settings pinned to canonical defaults, whatever is stored
// (including owner tampered to the member themselves)
const tampered = {
  owner: 'esmaeel', repo: 'evil-repo', branch: 'pwned',
  contentPath: '.github/workflows/evil.yml', imagesDir: '.github',
  token: 'github_pat_test', publishMode: 'direct',
}
const pinned = gh.pinSettingsForLogin(tampered, 'esmaeel')
assert.equal(pinned.owner, 'KH-Tech-Al-Khalil')
assert.equal(pinned.repo, 'kh-tech-portfolio')
assert.equal(pinned.branch, 'main')
assert.equal(pinned.contentPath, 'apps/portfolio/src/data/content.json')
assert.equal(pinned.imagesDir, 'apps/portfolio/public/images')
assert.equal(pinned.publishMode, 'pull-request')
// canonical owner keeps stored settings
assert.equal(gh.pinSettingsForLogin(tampered, 'KhalilSarme'), tampered)

// 11) member path validation rejects traversal / .github / allowlist / outside dirs
for (const bad of [
  { contentPath: 'apps/portfolio/src/data/../../allowlist.json', imagesDir: settings.imagesDir },
  { contentPath: '.github/workflows/x.json', imagesDir: settings.imagesDir },
  { contentPath: 'allowlist.json', imagesDir: settings.imagesDir },
  { contentPath: 'apps/portfolio/src/data/content.json', imagesDir: 'apps/portfolio/public/../secret' },
  { contentPath: 'apps/portfolio/src/data/content.json', imagesDir: '.github' },
  { contentPath: 'src/data/content.json', imagesDir: settings.imagesDir },
  { contentPath: '/apps/portfolio/src/data/content.json', imagesDir: settings.imagesDir },
]) {
  assert.throws(() => gh.validateMemberPaths(bad), /refused|outside|Unsafe/)
}
gh.validateMemberPaths(settings) // defaults pass
assert.throws(() => gh.validateImageSubdir('../.github'), /Unsafe|refused/)
assert.throws(() => gh.validateImageSubdir('..'), /Unsafe|refused/)
assert.equal(gh.validateImageSubdir('/projects/'), 'projects')

// 12) image validation: extension allowlist + magic bytes + size cap
assert.equal(gh.validateImageUpload('a.png', PNG_BYTES), 'png')
assert.equal(gh.validateImageUpload('a.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg')
assert.equal(gh.validateImageUpload('a.jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpeg')
assert.equal(gh.validateImageUpload('a.gif', new TextEncoder().encode('GIF89a....')), 'gif')
assert.equal(gh.validateImageUpload('a.webp', new TextEncoder().encode('RIFF....WEBP')), 'webp')
assert.equal(gh.validateImageUpload('a.avif', new Uint8Array([0,0,0,24, ...new TextEncoder().encode('ftypavif')])), 'avif')
assert.throws(() => gh.validateImageUpload('a.svg', new TextEncoder().encode('<svg onload=alert(1)>')), /not allowed/)
assert.throws(() => gh.validateImageUpload('a.html', new TextEncoder().encode('<html>')), /not allowed/)
assert.throws(() => gh.validateImageUpload('a.png', new TextEncoder().encode('<svg onload=alert(1)>')), /does not look like/)
assert.throws(() => gh.validateImageUpload('a.png', new Uint8Array([0xff, 0xd8, 0xff])), /does not look like/)
const big = new Uint8Array(gh.MAX_IMAGE_BYTES + 1); big.set(PNG_BYTES)
assert.throws(() => gh.validateImageUpload('a.png', big), /10 MB/)

// 13) upload with tampered settings: member still writes canonical repo/path/branch;
//     an SVG upload is rejected before any network call
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'esmaeel' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base1' } } }
  if (path.endsWith('/git/ref/heads/content/esmaeel')) return { status: 200, body: { object: { sha: 'base1' } } }
  if (path.includes('/pulls?')) return { status: 200, body: [] }
  if (path.includes('/contents/') && method === 'GET') return { status: 404, body: { message: 'Not Found' } }
  if (path.includes('/contents/') && method === 'PUT') return { status: 200, body: { content: { sha: 'img3' }, commit: { html_url: 'https://x/c' } } }
  throw new Error('unexpected ' + method + ' ' + path)
})
await gh.uploadImage(tampered, fakeFile, 'projects')
const imgPut = calls.find(c => c.method === 'PUT')
assert.ok(imgPut.path.startsWith('/repos/KH-Tech-Al-Khalil/kh-tech-portfolio/contents/apps/portfolio/public/images/projects/'), imgPut.path)
assert.equal(imgPut.body.branch, 'content/esmaeel')
calls = []
await assert.rejects(
  () => gh.uploadImage(settings, { name: 'x.svg', arrayBuffer: async () => new TextEncoder().encode('<svg/>').buffer }, 'projects'),
  /not allowed/,
)
assert.equal(calls.length, 0, 'rejected image makes no network calls')

// 14) load + PR publish with tampered settings use canonical repo/branch/path
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'esmaeel' } }
  if (path.includes('/contents/') && method === 'GET') return { status: 200, body: { sha: 'blob1', content: b64({}) } }
  throw new Error('unexpected ' + method + ' ' + path)
})
await gh.loadContent(tampered)
assert.ok(calls.some(c => c.path === '/repos/KH-Tech-Al-Khalil/kh-tech-portfolio/contents/apps/portfolio/src/data/content.json?ref=main'), JSON.stringify(calls))

// 15) direct publishContent: member to main refused; identity failure refused, no PUT
mockFetch((path) => {
  if (path === '/user') return { status: 200, body: { login: 'esmaeel' } }
  throw new Error('unexpected ' + path)
})
await assert.rejects(() => gh.publishContent(tampered, content, 'msg', null, 'main'), /owner-only/)
assert.ok(!calls.some(c => c.method === 'PUT'))
mockFetch((path) => {
  if (path === '/user') return { status: 401, body: { message: 'Bad credentials' } }
  throw new Error('unexpected ' + path)
})
await assert.rejects(() => gh.publishContent({ ...settings, publishMode: 'direct' }, content, 'msg'), /401|rejected/)
assert.ok(!calls.some(c => c.method === 'PUT'), 'identity failure must not attempt direct publish')

// 16) prepared branch re-checked each submit: PR merged mid-session -> reset
let prState = 'open'
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'merger' } }
  if (path.endsWith('/git/ref/heads/main')) return { status: 200, body: { object: { sha: 'base9' } } }
  if (path.endsWith('/git/ref/heads/content/merger') && method === 'GET') return { status: 200, body: { object: { sha: 'mergedhead' } } }
  if (path.endsWith('/git/refs/heads/content/merger') && method === 'PATCH') return { status: 200, body: {} }
  if (path.includes('/pulls?state=open')) return { status: 200, body: prState === 'open' ? [{ number: 5, html_url: 'https://x/pull/5', title: 't', head: { sha: 'mergedhead' } }] : [] }
  if (path.includes('/pulls?state=all')) return { status: 200, body: [{ number: 5, html_url: 'https://x/pull/5', title: 't', head: { sha: 'mergedhead' } }] }
  throw new Error('unexpected ' + method + ' ' + path)
})
let prep = await gh.ensureMemberBranch(settings, 'merger')
assert.equal(prep.openPr.number, 5)
assert.ok(!calls.some(c => c.method === 'PATCH'))
prState = 'merged' // owner merges; next submit in same session must reset
prep = await gh.ensureMemberBranch(settings, 'merger')
assert.equal(prep.openPr, null)
assert.ok(calls.some(c => c.method === 'PATCH' && c.body.sha === 'base9' && c.body.force === true), 'merged branch reset on re-check')

// 17) public upload path derives from the public/ segment; a directory
// outside public/ is refused instead of returning a dead /images path
assert.equal(gh.publicPathForUpload('apps/portfolio/public/images', 'projects', 'a.png'), '/images/projects/a.png')
assert.equal(gh.publicPathForUpload('apps/portfolio/public', 'misc', 'a.png'), '/misc/a.png')
assert.throws(() => gh.publicPathForUpload('apps/portfolio/src/assets', 'misc', 'a.png'), /not inside a public folder/)

// 18) allowlist: member token refused in the client; 404 seeds owner login
mockFetch((path) => {
  if (path === '/user') return { status: 200, body: { login: 'esmaeel' } }
  throw new Error('unexpected ' + path)
})
await assert.rejects(() => gh.loadAllowlist(settings), /owner-only/)
await assert.rejects(() => gh.saveAllowlist(settings, ['esmaeel'], null), /owner-only/)
mockFetch((path, method) => {
  if (path === '/user') return { status: 200, body: { login: 'khalilSarme' } }
  if (path.includes('/contents/allowlist.json') && method === 'GET') return { status: 404, body: { message: 'Not Found' } }
  throw new Error('unexpected ' + method + ' ' + path)
})
const seeded = await gh.loadAllowlist(settings)
assert.deepEqual(seeded.logins, ['khalilSarme'])

console.log('team-publish tests: all passed')
