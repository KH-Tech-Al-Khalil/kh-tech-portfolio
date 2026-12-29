<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import type { PortfolioContent } from '@kh-tech/shared'
import SectionCard from '../components/SectionCard.vue'
import TeamAccessCard from '../components/TeamAccessCard.vue'
import TextField from '../components/TextField.vue'
import { effectivePublishMode, loadContent, memberBranchName, testConnection } from '../lib/github'
import { sectionForPath } from '../lib/helpers'
import {
  askConfirm, copyJson, errors, exportJson, githubConfigured, goSection,
  hasUnpublishedWork, importJsonFile,
  isDirty, isMember, publishFlow, refreshLogin, replaceContent, siteUrl, state, toast, warnings,
} from '../lib/store'

const commitMessage = ref('content: update portfolio content via dashboard')
const status = ref('')
const lastCommitUrl = ref('')
const showToken = ref(false)

const diffSummary = computed<string[]>(() => {
  if (!state.snapshot) return ['No loaded baseline — load from GitHub to see a diff summary before publishing.']
  let before: PortfolioContent
  try { before = JSON.parse(state.snapshot) as PortfolioContent } catch { return [] }
  const now = state.content
  const lines: string[] = []
  const sections: [string, unknown, unknown][] = [
    ['Site & hero', before.site, now.site], ['SEO', before.seo, now.seo], ['Theme', before.theme, now.theme],
  ]
  for (const [label, a, b] of sections) {
    if (JSON.stringify(a) !== JSON.stringify(b)) lines.push(`${label} changed`)
  }
  const lists: [string, { id: string }[], { id: string }[]][] = [
    ['Services', before.services, now.services], ['Process', before.process, now.process],
    ['Team', before.team, now.team], ['Projects', before.projects, now.projects],
    ['Testimonials', before.testimonials, now.testimonials],
  ]
  for (const [label, a, b] of lists) {
    const aIds = new Set(a.map((x) => x.id))
    const bIds = new Set(b.map((x) => x.id))
    const added = b.filter((x) => !aIds.has(x.id)).length
    const removed = a.filter((x) => !bIds.has(x.id)).length
    const changed = b.filter((x) => aIds.has(x.id) &&
      JSON.stringify(x) !== JSON.stringify(a.find((y) => y.id === x.id))).length
    // Distinguish a pure reorder (only `order` fields differ) from edits.
    const stripOrder = (items: { id: string }[]) => JSON.stringify(
      items.map((x) => {
        const rest: Record<string, unknown> = { ...(x as Record<string, unknown>) }
        delete rest.order
        return rest
      }).sort((m, n) => String(m.id).localeCompare(String(n.id))),
    )
    const reordered = !added && !removed && changed > 0
      && stripOrder(a) === stripOrder(b)
    if (added || removed || changed) {
      lines.push(reordered
        ? `${label}: reordered`
        : `${label}: ${[added && `${added} added`, removed && `${removed} removed`, changed && `${changed} edited`].filter(Boolean).join(', ')}`)
    }
  }
  return lines.length ? lines : ['No changes vs the loaded version.']
})

async function run(label: string, fn: () => Promise<void>) {
  state.busy = label
  status.value = ''
  try { await fn() } catch (err) {
    const msg = err instanceof Error ? err.message : 'Something went wrong.'
    status.value = msg
    toast('error', msg)
  } finally { state.busy = '' }
}

const isPrMode = computed(() => effectivePublishMode(state.githubLogin, state.github.publishMode) === 'pull-request')
const memberBranch = computed(() => state.githubLogin ? memberBranchName(state.githubLogin) : '')

// Resolve the connected login (PR-mode identity + owner-only Team access
// card). Token edits are debounced (~600ms) so typing/pasting does not
// fire a /user request per keystroke, the previous identity is cleared
// the moment the token changes, and a sequence guard drops stale
// responses for an older token.
let identitySeq = 0
let identityTimer: ReturnType<typeof setTimeout> | undefined
async function ensureIdentity() {
  const seq = ++identitySeq
  const token = state.github.token
  if (!token.trim()) { state.githubLogin = ''; return }
  // Identity already resolved for this token (app mount, or a previous
  // visit to this section): do not refetch /user on every section
  // switch. A token change clears githubLogin (watchers in store +
  // below) and forces a fresh lookup; publish/load/upload/allowlist
  // operations each re-verify identity with GitHub themselves, so
  // this display-level reuse cannot authorize anything.
  if (state.githubLogin) return
  try {
    const login = await refreshLogin()
    if (seq !== identitySeq || state.github.token !== token) return // stale
    state.githubLogin = login
  } catch {
    if (seq === identitySeq && state.github.token === token) state.githubLogin = ''
  }
}
onMounted(ensureIdentity)
watch(() => state.github.token, () => {
  state.githubLogin = '' // never show the previous token's identity
  identitySeq += 1 // invalidate any in-flight lookup
  clearTimeout(identityTimer)
  identityTimer = setTimeout(ensureIdentity, 600)
})
onUnmounted(() => clearTimeout(identityTimer))

const doTest = () => run('Testing connection…', async () => {
  // Identity first: pins a non-owner's settings before the repo check.
  const login = await refreshLogin()
  const repo = await testConnection(state.github)
  status.value = `Connected to ${repo.full_name} (default branch: ${repo.default_branch}${repo.private ? ', private' : ''})${login ? ` as @${login}` : ''}.`
  toast('success', `Connected to ${repo.full_name}.`)
})

const doLoad = () => run('Loading from GitHub…', async () => {
  if (hasUnpublishedWork.value && !(await askConfirm({
    title: 'Replace editor with GitHub version?',
    message: state.snapshot
      ? 'You have unpublished changes. Loading from GitHub will replace the editor content (your draft autosave will be overwritten).'
      : 'The editor has not been loaded from GitHub yet, and its current content (draft/import/seed edits) differs from seed. Loading will replace it and overwrite the autosaved draft.',
    confirmLabel: 'Load from GitHub', danger: true,
  }))) return
  const { content, sha } = await loadContent(state.github)
  replaceContent(content, { snapshot: true, sha })
  status.value = `Loaded ${content.projects.length} projects, ${content.team.length} team members from ${state.github.owner}/${state.github.repo}@${state.github.branch}.`
  toast('success', 'Content loaded from GitHub.')
})

const doPublish = () => run(isPrMode.value ? 'Submitting for review…' : 'Publishing…', async () => {
  if (errors.value.length) throw new Error(`Fix ${errors.value.length} validation error(s) before publishing.`)
  // Verify identity before showing the confirm, so the dialog (direct
  // vs submit-for-review) matches what will actually happen. If this
  // fails, publishing is refused — direct mode is never attempted
  // without a verified owner identity (publishFlow re-checks too).
  try { await refreshLogin() } catch {
    state.githubLogin = ''
    throw new Error('Could not verify your GitHub identity, so publishing was refused. Check the token and your connection, then retry.')
  }
  const publishWarnings: string[] = []
  if (!state.snapshot) {
    publishWarnings.push('No loaded baseline: you have not loaded the live content in this session, so publishing overwrites the live content.json with exactly what is in the editor.')
  } else if (!isDirty.value && !isPrMode.value) {
    publishWarnings.push('No content changes vs the loaded/published version — this creates a commit with no content change (it does re-trigger the redeploy).')
  }
  const warningText = publishWarnings.length ? ` ${publishWarnings.join(' ')}` : ''
  if (!(await askConfirm(isPrMode.value ? {
    title: 'Submit for review?',
    message: `This commits your changes to your branch (${memberBranch.value || 'content/<your-login>'}) and opens a pull request into ${state.github.branch}. The owner reviews and merges it — the live site updates only after the merge and the following redeploy.${warningText}`,
    confirmLabel: 'Submit for review',
  } : {
    title: 'Publish to GitHub?',
    message: `This commits content.json to ${state.github.owner}/${state.github.repo} (${state.github.branch}) and triggers the GitHub Pages redeploy. The commit is immediate; the live site updates once the deploy finishes.${warningText}`,
    confirmLabel: 'Publish',
  }))) return
  const result = await publishFlow(commitMessage.value)
  lastCommitUrl.value = result.commitUrl ?? ''
  if (result.mode === 'pull-request' && result.pr) {
    status.value = result.prCreated
      ? `Pull request #${result.pr.number} opened from ${result.branch} — awaiting review. The live site updates after the owner merges it.`
      : `Pull request #${result.pr.number} updated with your latest changes — awaiting review. The live site updates after the owner merges it.`
    toast('success', `Submitted for review (PR #${result.pr.number}).`)
  } else {
    status.value = 'Committed to GitHub. GitHub Pages is redeploying automatically — the live site updates when the deploy finishes. If it does not, check the repo Actions tab for a failed deploy.'
    toast('success', 'Committed to GitHub. Pages redeploy in progress.')
  }
})

function onImport(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void importJsonFile(file)
}
</script>
<template>
  <div class="space-y-4">
    <SectionCard title="GitHub connection" subtitle="First-run setup: owner/repository are preset to KH-Tech-Al-Khalil/kh-tech-portfolio — just paste a fine-grained token scoped to it. Settings + your own token are stored on this device (localStorage, sent to api.github.com for publishing; the same token also sits in the dashboard's HttpOnly sign-in cookie).">
      <div v-if="isMember" class="glass-soft mb-4 rounded-[10px] p-4" role="status">
        <p class="flex items-center gap-2 text-sm font-semibold"><AppIcon name="git-pull-request" :size="16" class="text-accent" />Team member publishing</p>
        <dl class="mt-2 grid gap-1 text-sm text-ink/85 sm:grid-cols-2">
          <div>Publishing as <strong>@{{ state.githubLogin }}</strong></div>
          <div>Your branch: <span class="font-mono">{{ memberBranch }}</span></div>
          <div>Target branch: <span class="font-mono">{{ state.github.branch }}</span> (after owner review)</div>
          <div>Action: <strong>Submit for review</strong></div>
        </dl>
        <p class="mt-2 text-sm text-muted">Direct publishing is owner-only. Your changes go to your branch <span class="font-mono">{{ memberBranch }}</span> and open a Pull Request for review — nothing goes live until the owner merges it.</p>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="state.github.owner" label="Owner" placeholder="KH-Tech-Al-Khalil" :readonly="isMember"
          :hint="isMember ? 'Locked for team members.' : 'Preset to the KH-Tech-Al-Khalil organisation. Change only for a fork/rename.'" />
        <TextField v-model="state.github.repo" label="Repository" placeholder="kh-tech-portfolio" :readonly="isMember"
          :hint="isMember ? 'Locked for team members.' : 'Preset to kh-tech-portfolio. Any name works; the Pages URL follows it.'" />
        <TextField v-model="state.github.branch" label="Branch (base)" :readonly="isMember"
          :hint="isMember ? `Base branch — your work is committed to ${memberBranch} and merged into ${state.github.branch} after review.` : 'Usually main. Team members commit to their own content/<login> branch and merge into this branch after review.'" />
        <TextField v-model="state.github.contentPath" label="Content path" :readonly="isMember"
          :hint="isMember ? 'Locked for team members.' : 'Leave as-is unless you moved content.json.'" />
        <TextField v-model="state.github.imagesDir" label="Images directory" class="sm:col-span-2" :readonly="isMember"
          :hint="isMember ? 'Locked for team members. Your uploads are committed to your branch.' : 'Uploaded images are committed here. The folder must be inside a public/ directory — everything after public/ is the served path (default: /images/…).'" />
        <div class="sm:col-span-2">
          <p class="mb-2 text-sm font-semibold">Publish mode</p>
          <div class="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Publish mode">
            <button type="button" role="radio" :aria-checked="!isPrMode" :disabled="isMember"
              class="rounded-[12px] border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45"
              :class="!isPrMode ? 'border-accent bg-accent-tint' : 'border-line bg-surface hover:bg-surface-2'"
              @click="state.github.publishMode = 'direct'">
              <span class="flex items-center gap-2 font-medium"><AppIcon :name="isMember ? 'lock' : 'rocket'" :size="16" />Direct publish</span>
              <span class="mt-1 block text-sm text-muted">{{ isMember ? `Direct publishing is owner-only. Your changes go to your branch ${memberBranch} and open a Pull Request for review.` : `Owner only. Commits straight to ${state.github.branch} and the live site redeploys immediately.` }}</span>
            </button>
            <button type="button" role="radio" :aria-checked="isPrMode"
              class="rounded-[12px] border p-4 text-left transition-colors"
              :class="isPrMode ? 'border-accent bg-accent-tint' : 'border-line bg-surface hover:bg-surface-2'"
              @click="state.github.publishMode = 'pull-request'">
              <span class="flex items-center gap-2 font-medium"><AppIcon name="git-pull-request" :size="16" />Pull request</span>
              <span class="mt-1 block text-sm text-muted">Team member. Commits to your own branch and opens a pull request — the owner reviews and merges before anything goes live.</span>
            </button>
          </div>
          <p v-if="isPrMode" class="mt-3 text-sm text-ink/80">
            <template v-if="state.githubLogin">Publishing as <strong>@{{ state.githubLogin }}</strong> · branch <span class="font-mono">{{ memberBranch }}</span> · base <span class="font-mono">{{ state.github.branch }}</span></template>
            <template v-else>Add your own token below to see your publishing identity and branch.</template>
          </p>
          <p class="mt-2 text-xs text-muted">
            Each team member uses their own GitHub account and their own fine-grained token (this repository only, with an expiry date) — never share the owner's token. Direct mode needs Contents: Read and write; Pull-request mode also needs Pull requests: Read and write.
          </p>
        </div>
        <div class="sm:col-span-2">
          <TextField v-model="state.github.token" label="Personal access token (fine-grained)"
            :type="showToken ? 'text' : 'password'" autocomplete="off"
            placeholder="github_pat_…"
            :hint="isPrMode
              ? 'Your OWN fine-grained token: this repo only, Contents + Pull requests: Read and write. Never use someone else\'s token.'
              : 'Needs Contents: Read and write on this repo only. See Settings / Help for step-by-step creation.'" />
          <label class="mt-1 flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input v-model="showToken" type="checkbox" class="h-3.5 w-3.5" /> Show token
          </label>
        </div>
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" class="btn-secondary px-4 py-2"
          :disabled="!!state.busy" @click="doTest">Test connection</button>
        <button type="button" class="btn-secondary px-4 py-2"
          :disabled="!!state.busy || !githubConfigured" @click="doLoad"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Load from GitHub</span></button>
        <span v-if="!githubConfigured" class="text-xs text-muted">Add a token above to enable load / publish / uploads (owner/repository are already preset).</span>
        <span v-else class="chip"><AppIcon name="check" :size="13" />{{ state.githubLogin ? `Token configured — @${state.githubLogin}` : 'Token entered (identity not verified yet)' }}</span>
      </div>
    </SectionCard>

    <TeamAccessCard />

    <SectionCard title="Publish" :subtitle="isPrMode ? 'Submits your changes as a pull request for the owner to review and merge.' : 'Commits content.json — GitHub Pages redeploys automatically.'">
      <div class="glass-soft rounded-[10px] p-4">
        <p class="text-sm font-semibold">Changes vs loaded version</p>
        <ul class="mt-1 list-inside list-disc text-sm text-ink/80">
          <li v-for="line in diffSummary" :key="line">{{ line }}</li>
        </ul>
      </div>

      <div v-if="errors.length" class="mt-4 rounded-[12px] border border-red-500/35 bg-red-500/8 p-4">
        <p class="text-sm font-semibold text-red-500">Publishing is blocked — {{ errors.length }} error(s) to fix:</p>
        <ul class="mt-2 space-y-1">
          <li v-for="e in errors" :key="e.path + e.message">
            <button type="button" class="text-left text-sm text-red-500 underline-offset-2 hover:underline" @click="goSection(sectionForPath(e.path))">
              {{ e.message }} <span class="font-mono text-xs text-muted">({{ e.path }})</span>
            </button>
          </li>
        </ul>
      </div>
      <p v-if="warnings.length" class="mt-3 text-sm text-amber-600 dark:text-amber-400">
        {{ warnings.length }} warning(s) — these don't block publishing. See Overview for details.
      </p>

      <div class="mt-4">
        <TextField v-model="commitMessage" label="Commit message" />
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" class="btn-accent min-h-11 rounded-[9px] px-6 py-2.5 font-medium"
          :disabled="!!state.busy || !githubConfigured || errors.length > 0" @click="doPublish">
          <span class="inline-flex items-center gap-2"><AppIcon :name="isPrMode ? 'git-pull-request' : 'rocket'" :size="17" />{{ state.busy ? state.busy : isPrMode ? 'Submit for review' : 'Publish to GitHub' }}</span>
        </button>
        <a v-if="lastCommitUrl" :href="lastCommitUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-medium underline">View commit<AppIcon name="external-link" :size="14" /></a>
        <a v-if="state.lastPr" :href="state.lastPr.html_url" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-medium underline"><AppIcon name="git-pull-request" :size="14" />Pull request #{{ state.lastPr.number }}<AppIcon name="external-link" :size="14" /></a>
        <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-medium underline">Live site<AppIcon name="external-link" :size="14" /></a>
      </div>
      <p v-if="status" class="mt-3 text-sm text-ink/80" role="status">{{ status }}</p>
      <p v-if="state.busy" class="mt-2 text-sm text-muted">{{ state.busy }}</p>
    </SectionCard>

    <SectionCard title="Import / export" subtitle="Work with content.json directly — no GitHub needed.">
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-secondary px-4 py-2" @click="exportJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Export content.json</span></button>
        <label class="cursor-pointer btn-secondary px-4 py-2">
          <span class="inline-flex items-center gap-1.5"><AppIcon name="upload" :size="16" />Import JSON…</span>
          <input type="file" accept="application/json,.json" class="sr-only" @change="onImport" />
        </label>
        <button type="button" class="btn-secondary px-4 py-2" @click="copyJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="copy" :size="15" />Copy JSON to clipboard</span></button>
      </div>
      <p class="mt-3 text-sm text-muted">Imports are normalized and validated before replacing the editor content; you'll be asked to confirm. Unknown fields are dropped (you will be told which).</p>
    </SectionCard>
  </div>
</template>
