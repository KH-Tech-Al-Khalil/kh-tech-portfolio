<script setup lang="ts">
import SectionCard from '../components/SectionCard.vue'
import { discardDraft, goSection, resetToSeed, siteUrl, state } from '../lib/store'
</script>
<template>
  <div class="space-y-4">
    <SectionCard title="Create your GitHub token (one time)" subtitle="A fine-grained personal access token that can only touch this one repository.">
      <ol class="list-inside list-decimal space-y-2 text-sm leading-relaxed opacity-90">
        <li>On GitHub, open <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>, then <strong>Generate new token</strong>.</li>
        <li>Name it something like <em>KH-TECH dashboard</em> and pick an expiry you're comfortable with (you can regenerate later).</li>
        <li>Under <strong>Repository access</strong>, choose <strong>Only select repositories</strong> and pick <strong>{{ state.github.owner }}/{{ state.github.repo }}</strong> (set these in Publish / GitHub first if they still show the placeholders).</li>
        <li>Under <strong>Permissions → Repository permissions</strong>, set <strong>Contents</strong> to <strong>Read and write</strong>. Leave everything else as “No access”.</li>
        <li>Generate the token, copy it, and paste it into <button type="button" class="font-medium underline" @click="goSection('publish')">Publish / GitHub</button> in this dashboard.</li>
        <li>Press <strong>Test connection</strong>, then <strong>Load from GitHub</strong> to start from the live content.</li>
      </ol>
    </SectionCard>

    <SectionCard title="How publishing works">
      <ol class="list-inside list-decimal space-y-2 text-sm leading-relaxed opacity-90">
        <li>Edit anything — every change autosaves as a draft in this browser.</li>
        <li>Image uploads are committed straight to <code class="font-mono text-[13px]">{{ state.github.imagesDir }}</code> and referenced as <code class="font-mono text-[13px]">/images/…</code>.</li>
        <li><strong>Publish</strong> commits <code class="font-mono text-[13px]">{{ state.github.contentPath }}</code> to the <strong>{{ state.github.branch }}</strong> branch.</li>
        <li>GitHub Pages redeploys automatically; <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="font-medium underline">the live site</a><span v-else>the live site</span> updates within a minute or two.</li>
        <li>If someone else published in the meantime you'll get a conflict message — load from GitHub first, then re-apply and publish.</li>
      </ol>
    </SectionCard>

    <SectionCard title="Security">
      <ul class="list-inside list-disc space-y-2 text-sm leading-relaxed opacity-90">
        <li>Your token never leaves this browser except in requests to <strong>api.github.com</strong>. It is stored only in this browser's localStorage.</li>
        <li>Because the token is scoped to one repo with Contents access only, the worst case is someone editing this site's content — revoke it anytime in GitHub settings.</li>
        <li>Don't use the dashboard on a shared computer unless you clear the token afterwards (delete it from the Publish / GitHub field).</li>
        <li>Validation errors block publishing; warnings (missing alt text, empty fields…) are shown but don't block.</li>
      </ul>
    </SectionCard>

    <SectionCard title="Settings">
      <div class="grid gap-3 text-sm sm:grid-cols-2">
        <p class="glass-soft rounded-2xl p-3"><span class="block opacity-55">Repository</span><strong>{{ state.github.owner }}/{{ state.github.repo }}</strong> @ {{ state.github.branch }}</p>
        <p class="glass-soft rounded-2xl p-3"><span class="block opacity-55">Content file</span><code class="font-mono text-[13px]">{{ state.github.contentPath }}</code></p>
        <p class="glass-soft rounded-2xl p-3"><span class="block opacity-55">Images directory</span><code class="font-mono text-[13px]">{{ state.github.imagesDir }}</code></p>
        <p class="glass-soft rounded-2xl p-3"><span class="block opacity-55">Token</span><strong>{{ state.github.token ? 'Configured (stored in this browser)' : 'Not configured' }}</strong></p>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button type="button" class="rounded-xl border border-current/20 px-4 py-2 text-sm font-medium hover:bg-white/20" @click="resetToSeed">Reset editor to seed</button>
        <button type="button" class="rounded-xl border border-red-400/50 px-4 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10" @click="discardDraft">Discard local draft</button>
        <button type="button" class="btn-accent rounded-xl px-4 py-2 text-sm font-medium" @click="goSection('publish')">Go to Publish / GitHub</button>
      </div>
    </SectionCard>
  </div>
</template>
