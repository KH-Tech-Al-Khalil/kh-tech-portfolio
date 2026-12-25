<script setup lang="ts">
import { PROJECT_CATEGORIES, PROJECT_PLATFORMS } from '@kh-tech/shared'
import SectionCard from '../components/SectionCard.vue'
import { discardDraft, goSection, resetToSeed, siteUrl, state } from '../lib/store'
</script>
<template>
  <div class="space-y-4">
    <SectionCard title="Create your GitHub token (one time)" subtitle="A fine-grained personal access token that can only touch this one repository.">
      <ol class="list-inside list-decimal space-y-2 text-sm leading-relaxed text-ink/90">
        <li>On GitHub, open <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>, then <strong>Generate new token</strong>.</li>
        <li>Name it something like <em>KH-TECH dashboard</em> and pick an expiry you're comfortable with (you can regenerate later).</li>
        <li>Under <strong>Repository access</strong>, choose <strong>Only select repositories</strong> and pick <strong>{{ state.github.owner }}/{{ state.github.repo }}</strong> (preset in Publish / GitHub — edit there only for a fork/rename).</li>
        <li>Under <strong>Permissions → Repository permissions</strong>, set <strong>Contents</strong> to <strong>Read and write</strong>. Team members publishing via pull request also set <strong>Pull requests</strong> to <strong>Read and write</strong>. Leave everything else as “No access”.</li>
        <li>Generate the token, copy it, and paste it into <button type="button" class="font-medium underline" @click="goSection('publish')">Publish / GitHub</button> in this dashboard.</li>
        <li>Press <strong>Test connection</strong>, then <strong>Load from GitHub</strong> to start from the live content.</li>
      </ol>
    </SectionCard>

    <SectionCard title="How publishing works">
      <ol class="list-inside list-decimal space-y-2 text-sm leading-relaxed text-ink/90">
        <li>Edit anything — every change autosaves as a draft on this device.</li>
        <li>Image uploads are committed to <code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">{{ state.github.imagesDir }}</code> and referenced as <code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">/images/…</code> (on your own branch in pull-request mode).</li>
        <li><strong>Direct publish</strong> (owner) commits <code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">{{ state.github.contentPath }}</code> straight to the <strong>{{ state.github.branch }}</strong> branch and GitHub Pages redeploys automatically.</li>
        <li><strong>Pull-request mode</strong> (team members) commits to your <code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">content/&lt;your-login&gt;</code> branch and opens a pull request. The owner reviews and merges it — <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="font-medium underline">the live site</a><span v-else>the live site</span> updates only after the merge.</li>
        <li>If someone else published in the meantime you'll get a conflict message — load from GitHub first, then re-apply and publish.</li>
      </ol>
    </SectionCard>

    <SectionCard title="Project types: what we did + platform" subtitle="Every project has two separate choices, so visitors can tell design-only work from web and mobile builds.">
      <div class="grid gap-5 text-sm leading-relaxed text-ink/90 lg:grid-cols-2">
        <div>
          <h3 class="font-semibold text-ink">Project type — what KH-TECH did</h3>
          <ul class="mt-2 space-y-2">
            <li v-for="option in PROJECT_CATEGORIES" :key="option.value">
              <strong>{{ option.label }}:</strong> {{ option.description }}
            </li>
          </ul>
        </div>
        <div>
          <h3 class="font-semibold text-ink">Platform / technology</h3>
          <ul class="mt-2 space-y-2">
            <li v-for="option in PROJECT_PLATFORMS" :key="option.value">
              <strong>{{ option.label }}:</strong> {{ option.description }}
            </li>
          </ul>
        </div>
      </div>
      <p class="mt-4 text-sm leading-relaxed text-ink/90">
        Examples: design-only work is usually <strong>UI/UX Design only + Figma / UI design</strong>;
        a Flutter build is <strong>Mobile App</strong> (or <strong>UI/UX + Mobile App</strong> if KH-TECH also designed it) <strong>+ Flutter</strong>;
        a Vue website KH-TECH designed and built is <strong>UI/UX + Web Front-End + Vue</strong>.
        Use <strong>Full Product</strong> only for end-to-end design-plus-build product work.
      </p>
    </SectionCard>

    <SectionCard title="Team publishing (each member, own account)" subtitle="Never share the owner's token — every member publishes with their own.">
      <ol class="list-inside list-decimal space-y-2 text-sm leading-relaxed text-ink/90">
        <li>The owner invites each member as a <strong>collaborator</strong> on the repository with <strong>Write</strong> access (GitHub → Settings → Collaborators) <strong>and</strong> adds their username under Publish / GitHub → <strong>Team access</strong> (owner only) — both are required to sign in to this dashboard.</li>
        <li>Each member creates their <strong>own</strong> fine-grained token (steps above): this repository only, <strong>Contents + Pull requests: Read and write</strong>, with an expiry date.</li>
        <li>On their own device they open this dashboard, choose <strong>Pull request</strong> mode in Publish / GitHub, paste their token, and press <strong>Test connection</strong> — it shows “Publishing as @their-login”.</li>
        <li><strong>Submit for review</strong> opens a pull request from <code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">content/&lt;their-login&gt;</code>; the owner reviews and merges. Submitting again updates the same open pull request.</li>
        <li>To remove a member, the owner removes them in <strong>Team access</strong> (sign-in stops within about a minute) and deletes them from Collaborators — everyone else is unaffected.</li>
      </ol>
    </SectionCard>

    <SectionCard title="Security">
      <ul class="list-inside list-disc space-y-2 text-sm leading-relaxed text-ink/90">
        <li>Your own token is stored in two places on this device: in <strong>localStorage</strong> (the Publish / GitHub setting, sent only to <strong>api.github.com</strong> when you load, upload or publish) and in the dashboard's secure sign-in cookie (<strong>HttpOnly</strong>, so page scripts cannot read it; it is sent only to this dashboard, which checks it with GitHub to keep you signed in). It is never shared with other members — logging out clears the cookie, and deleting the token from Publish / GitHub clears the local copy.</li>
        <li>Because the token is scoped to one repo, the worst case is someone editing this site's content — revoke it anytime in GitHub settings. With branch protection on {{ state.github.branch }}, team members can't change the live site without the owner's merge.</li>
        <li>Never share your token with a teammate — each person uses their own account and token, so access can be revoked per person and every change is attributed.</li>
        <li>Don't use the dashboard on a shared computer/account unless you clear the token afterwards (delete it from the Publish / GitHub field).</li>
        <li>Validation errors block publishing; warnings (missing alt text, empty fields…) are shown but don't block.</li>
      </ul>
    </SectionCard>

    <SectionCard title="Settings">
      <div class="grid gap-3 text-sm sm:grid-cols-2">
        <p class="glass-soft rounded-[10px] p-3"><span class="block text-muted">Repository</span><strong>{{ state.github.owner }}/{{ state.github.repo }}</strong> @ {{ state.github.branch }}</p>
        <p class="glass-soft rounded-[10px] p-3"><span class="block text-muted">Content file</span><code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">{{ state.github.contentPath }}</code></p>
        <p class="glass-soft rounded-[10px] p-3"><span class="block text-muted">Images directory</span><code class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px]">{{ state.github.imagesDir }}</code></p>
        <p class="glass-soft rounded-[10px] p-3"><span class="block text-muted">Token</span><strong>{{ state.github.token ? 'Configured (stored on this device)' : 'Not configured' }}</strong></p>
        <p class="glass-soft rounded-[10px] p-3"><span class="block text-muted">Publish mode</span><strong>{{ state.github.publishMode === 'pull-request' ? 'Pull request (team member)' : 'Direct (owner)' }}</strong></p>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button type="button" class="btn-secondary px-4 py-2" @click="resetToSeed">Reset editor to seed</button>
        <button type="button" class="min-h-11 rounded-[9px] border border-red-500/40 px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400" @click="discardDraft">Discard local draft</button>
        <button type="button" class="btn-accent min-h-11 rounded-[9px] px-4 py-2 text-sm font-medium" @click="goSection('publish')">Go to Publish / GitHub</button>
      </div>
    </SectionCard>
  </div>
</template>
