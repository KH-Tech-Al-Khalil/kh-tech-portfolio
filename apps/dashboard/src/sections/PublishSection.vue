<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import type { PortfolioContent } from '@kh-tech/shared'
import SectionCard from '../components/SectionCard.vue'
import TextField from '../components/TextField.vue'
import { loadContent, publishContent, testConnection } from '../lib/github'
import { sectionForPath } from '../lib/helpers'
import {
  askConfirm, copyJson, errors, exportJson, githubConfigured, goSection, importJsonFile,
  isDirty, markPublished, replaceContent, siteUrl, state, toast, warnings,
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
    if (added || removed || changed) {
      lines.push(`${label}: ${[added && `${added} added`, removed && `${removed} removed`, changed && `${changed} edited`].filter(Boolean).join(', ')}`)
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

const doTest = () => run('Testing connection…', async () => {
  const repo = await testConnection(state.github)
  status.value = `Connected to ${repo.full_name} (default branch: ${repo.default_branch}${repo.private ? ', private' : ''}).`
  toast('success', `Connected to ${repo.full_name}.`)
})

const doLoad = () => run('Loading from GitHub…', async () => {
  if (isDirty.value && !(await askConfirm({
    title: 'Replace editor with GitHub version?',
    message: 'You have unpublished changes. Loading from GitHub will replace the editor content (your draft autosave will be overwritten).',
    confirmLabel: 'Load from GitHub', danger: true,
  }))) return
  const { content, sha } = await loadContent(state.github)
  replaceContent(content, { snapshot: true, sha })
  status.value = `Loaded ${content.projects.length} projects, ${content.team.length} team members from ${state.github.owner}/${state.github.repo}@${state.github.branch}.`
  toast('success', 'Content loaded from GitHub.')
})

const doPublish = () => run('Publishing…', async () => {
  if (errors.value.length) throw new Error(`Fix ${errors.value.length} validation error(s) before publishing.`)
  if (!(await askConfirm({
    title: 'Publish to GitHub?',
    message: `This commits content.json to ${state.github.owner}/${state.github.repo} (${state.github.branch}) and triggers the GitHub Pages redeploy. The live site updates in a minute or two.`,
    confirmLabel: 'Publish',
  }))) return
  const result = await publishContent(state.github, state.content, commitMessage.value, state.blobSha)
  markPublished(result.sha)
  lastCommitUrl.value = result.commitUrl
  status.value = 'Published! GitHub Pages is redeploying automatically — the live site updates shortly.'
  toast('success', 'Published to GitHub. Pages redeploy in progress.')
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
    <SectionCard title="GitHub connection" subtitle="First-run setup: owner/repository are preset to khalilSarme/kh-tech-portfolio — just paste a fine-grained token scoped to it (both fields stay editable for forks/renames). Settings + token are stored only on this device (localStorage) and sent only to api.github.com.">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField v-model="state.github.owner" label="Owner" placeholder="khalilSarme"
          hint="Preset to khalilSarme. Change only for a fork/rename." />
        <TextField v-model="state.github.repo" label="Repository" placeholder="kh-tech-portfolio"
          hint="Preset to kh-tech-portfolio. Any name works; the Pages URL follows it." />
        <TextField v-model="state.github.branch" label="Branch" hint="Usually main." />
        <TextField v-model="state.github.contentPath" label="Content path" hint="Leave as-is unless you moved content.json." />
        <TextField v-model="state.github.imagesDir" label="Images directory" class="sm:col-span-2"
          hint="Uploaded images are committed here and served as /images/…" />
        <div class="sm:col-span-2">
          <TextField v-model="state.github.token" label="Personal access token (fine-grained)"
            :type="showToken ? 'text' : 'password'" autocomplete="off"
            placeholder="github_pat_…"
            hint="Needs Contents: Read and write on this repo only. See Settings / Help for step-by-step creation." />
          <label class="mt-1 flex cursor-pointer items-center gap-2 text-xs opacity-70">
            <input v-model="showToken" type="checkbox" class="h-3.5 w-3.5" /> Show token
          </label>
        </div>
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20"
          :disabled="!!state.busy" @click="doTest">Test connection</button>
        <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20"
          :disabled="!!state.busy || !githubConfigured" @click="doLoad"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Load from GitHub</span></button>
        <span v-if="!githubConfigured" class="text-xs opacity-60">Add a token above to enable load / publish / uploads (owner/repository are already preset).</span>
        <span v-else class="chip"><AppIcon name="check" :size="13" />Token configured</span>
      </div>
    </SectionCard>

    <SectionCard title="Publish" subtitle="Commits content.json — GitHub Pages redeploys automatically.">
      <div class="glass-soft rounded-2xl p-4">
        <p class="text-sm font-semibold">Changes vs loaded version</p>
        <ul class="mt-1 list-inside list-disc text-sm opacity-80">
          <li v-for="line in diffSummary" :key="line">{{ line }}</li>
        </ul>
      </div>

      <div v-if="errors.length" class="mt-4 rounded-2xl border border-red-400/50 bg-red-500/10 p-4">
        <p class="text-sm font-semibold text-red-500">Publishing is blocked — {{ errors.length }} error(s) to fix:</p>
        <ul class="mt-2 space-y-1">
          <li v-for="e in errors" :key="e.path + e.message">
            <button type="button" class="text-left text-sm text-red-500 underline-offset-2 hover:underline" @click="goSection(sectionForPath(e.path))">
              {{ e.message }} <span class="font-mono text-xs opacity-60">({{ e.path }})</span>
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
        <button type="button" class="btn-accent rounded-xl px-6 py-2.5 font-medium"
          :disabled="!!state.busy || !githubConfigured || errors.length > 0" @click="doPublish">
          <span class="inline-flex items-center gap-2"><AppIcon name="rocket" :size="17" />{{ state.busy === 'Publishing…' ? 'Publishing…' : 'Publish to GitHub' }}</span>
        </button>
        <a v-if="lastCommitUrl" :href="lastCommitUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-medium underline">View commit<AppIcon name="external-link" :size="14" /></a>
        <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-medium underline">Live site<AppIcon name="external-link" :size="14" /></a>
      </div>
      <p v-if="status" class="mt-3 text-sm opacity-80" role="status">{{ status }}</p>
      <p v-if="state.busy" class="mt-2 text-sm opacity-60">{{ state.busy }}</p>
    </SectionCard>

    <SectionCard title="Import / export" subtitle="Work with content.json directly — no GitHub needed.">
      <div class="flex flex-wrap gap-2">
        <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="exportJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="download" :size="16" />Export content.json</span></button>
        <label class="cursor-pointer rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20">
          <span class="inline-flex items-center gap-1.5"><AppIcon name="upload" :size="16" />Import JSON…</span>
          <input type="file" accept="application/json,.json" class="sr-only" @change="onImport" />
        </label>
        <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="copyJson"><span class="inline-flex items-center gap-1.5"><AppIcon name="copy" :size="15" />Copy JSON to clipboard</span></button>
      </div>
      <p class="mt-3 text-sm opacity-60">Imports are normalized and validated before replacing the editor content; you'll be asked to confirm.</p>
    </SectionCard>
  </div>
</template>
