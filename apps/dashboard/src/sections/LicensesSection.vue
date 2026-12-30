<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import SectionCard from '../components/SectionCard.vue'
import SectionSkeleton from '../components/SectionSkeleton.vue'
import SelectField from '../components/SelectField.vue'
import TextField from '../components/TextField.vue'
import { askConfirm, isOwner, toast } from '../lib/store'

/*
 * KH-TECH License Manager — owner-only admin.
 * Talks to /api/admin/licenses (Pages Functions + D1). The server
 * re-checks that the gate session belongs to the repo owner; this
 * section is additionally hidden from team members in the sidebar.
 */

interface License {
  id: string
  keyPrefix: string
  clientName: string
  projectName: string
  plan: 'trial' | 'subscription' | 'perpetual'
  status: 'active' | 'revoked' | 'expired'
  expiresAt: string | null
  maxActivations: number
  boundDomain: string | null
  notes: string
  activationsCount: number
  lastSeenAt: string | null
  createdAt: string
}

const licenses = ref<License[]>([])
const configured = ref(true)
const publicKey = ref('')
const loading = ref(true)
/** Reloads after the first load keep the list mounted (aria-busy). */
const reloading = ref(false)
const hasLoaded = ref(false)
const busy = ref('')
const error = ref('')
const search = ref('')
const statusFilter = ref('all')
const newKey = ref('')
const newKeyFor = ref('')
const newKeyCopied = ref(false)
const newKeyPanel = ref<HTMLElement | null>(null)

const form = ref({
  clientName: '',
  projectName: '',
  plan: 'trial',
  duration: '14',
  maxActivations: '3',
  boundDomain: '',
  notes: '',
})

const durationOptions = computed(() => {
  if (form.value.plan === 'trial') return [{ value: '14', label: '14 days (trial)' }, { value: '30', label: '30 days' }]
  if (form.value.plan === 'subscription') return [{ value: '365', label: '1 year' }, { value: '180', label: '6 months' }, { value: '30', label: '1 month' }]
  return [{ value: '0', label: 'No expiry' }]
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return licenses.value.filter((l) => {
    if (statusFilter.value !== 'all' && l.status !== statusFilter.value) return false
    if (!q) return true
    return [l.clientName, l.projectName, l.keyPrefix, l.boundDomain ?? '', l.notes, l.plan, l.status]
      .some((v) => v.toLowerCase().includes(q))
  })
})

async function api(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(init.headers ?? {}) },
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : ''
    const code = typeof data.error === 'string' ? data.error : ''
    throw new Error(detail || (code ? `Request failed: ${code} (${res.status}).` : `Request failed (${res.status}).`))
  }
  return data
}

async function load() {
  if (!isOwner.value) { loading.value = false; return }
  if (hasLoaded.value) reloading.value = true
  else loading.value = true
  error.value = ''
  try {
    const data = await api('/api/admin/licenses')
    licenses.value = (data.licenses as License[]) ?? []
    configured.value = data.configured !== false
    publicKey.value = typeof data.publicKey === 'string' ? data.publicKey : ''
    hasLoaded.value = true
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not load licenses.'
  } finally {
    loading.value = false
    reloading.value = false
  }
}

onMounted(load)

// Move focus to the one-time key panel when a key is issued, so it is
// announced and cannot be missed before navigating away.
watch(newKey, async (key) => {
  if (!key) return
  await nextTick()
  newKeyPanel.value?.focus()
})

async function create() {
  const clientName = form.value.clientName.trim()
  const projectName = form.value.projectName.trim()
  if (!clientName || !projectName) {
    toast('error', 'Client and project names are required.')
    return
  }
  const maxActivations = Number(form.value.maxActivations)
  if (!Number.isInteger(maxActivations) || maxActivations < 1 || maxActivations > 100) {
    toast('error', 'Max activations must be a whole number between 1 and 100.')
    return
  }
  busy.value = 'create'
  try {
    const data = await api('/api/admin/licenses', {
      method: 'POST',
      body: JSON.stringify({
        clientName,
        projectName,
        plan: form.value.plan,
        durationDays: Number(form.value.duration) || null,
        maxActivations,
        boundDomain: form.value.boundDomain.trim().toLowerCase() || null,
        notes: form.value.notes.trim(),
      }),
    })
    const issuedKey = typeof data.key === 'string' ? data.key : ''
    if (!issuedKey) {
      throw new Error('The server did not return the license key. Refresh the list — if the license was created, revoke it and issue a new one so you hold the key.')
    }
    newKeyCopied.value = false
    newKey.value = issuedKey
    newKeyFor.value = `${clientName} / ${projectName}`
    form.value = { clientName: '', projectName: '', plan: 'trial', duration: '14', maxActivations: '3', boundDomain: '', notes: '' }
    toast('success', 'License issued. Copy the key now — it is shown only once.')
    await load()
  } catch (err) {
    toast('error', err instanceof Error ? err.message : 'Could not issue the license.')
  } finally {
    busy.value = ''
  }
}

async function copyKey() {
  try {
    await navigator.clipboard.writeText(newKey.value)
    newKeyCopied.value = true
    toast('success', 'License key copied.')
  } catch {
    toast('info', 'Select the key and copy it manually.')
  }
}

async function copyPublicKey() {
  try {
    await navigator.clipboard.writeText(publicKey.value)
    toast('success', 'SDK public key copied.')
  } catch {
    toast('info', 'Select the public key and copy it manually.')
  }
}

async function dismissNewKey() {
  if (!newKeyCopied.value && !(await askConfirm({
    title: 'Discard this key without copying?',
    message: 'The key is shown only once and only its hash is stored. If you have not copied it, discarding means revoking this license and issuing a new one.',
    confirmLabel: 'Discard key',
    danger: true,
  }))) return
  newKey.value = ''
  newKeyFor.value = ''
  newKeyCopied.value = false
}

async function renew(license: License) {
  const converting = license.plan === 'trial'
  const reactivates = license.status === 'revoked'
  const stillValid = !!license.expiresAt && Date.parse(license.expiresAt) > Date.now()
  const ok = await askConfirm({
    title: converting ? 'Convert to a 1-year subscription?' : 'Renew for 1 year?',
    message: `${license.clientName} / ${license.projectName} will ${converting ? 'convert from trial to a subscription' : 'be renewed'}: 365 days are added ${stillValid ? 'to the current expiry date (remaining time is kept)' : 'from today'}.${reactivates ? ' This license is currently revoked — renewing will also reactivate it, so the product will validate again.' : ''}`,
    confirmLabel: reactivates ? 'Renew and reactivate' : converting ? 'Convert license' : 'Renew license',
  })
  if (ok) await act(license, 'renew', { days: 365 })
}
function onPlanChange(plan: string) {
  form.value.plan = plan
  form.value.duration = plan === 'trial' ? '14' : plan === 'subscription' ? '365' : '0'
}

async function act(license: License, action: 'revoke' | 'reactivate' | 'renew', body: Record<string, unknown> = {}) {
  busy.value = `${action}:${license.id}`
  try {
    await api(`/api/admin/licenses/${license.id}/${action}`, { method: 'POST', body: JSON.stringify(body) })
    toast('success', action === 'revoke'
      ? 'License revoked. The product locks at its next validation.'
      : action === 'renew' ? 'License renewed.' : 'License reactivated.')
    await load()
  } catch (err) {
    toast('error', err instanceof Error ? err.message : 'Action failed.')
  } finally {
    busy.value = ''
  }
}

async function revoke(license: License) {
  const ok = await askConfirm({
    title: 'Revoke this license?',
    message: `${license.clientName} / ${license.projectName} will lock at its next validation (within 24 hours online, after the 7-day offline grace at the latest). Client data is never deleted. You can reactivate later.`,
    confirmLabel: 'Revoke license',
    danger: true,
  })
  if (ok) await act(license, 'revoke')
}

async function remove(license: License) {
  const ok = await askConfirm({
    title: 'Delete this license?',
    message: `Permanently delete the ${license.plan} license for ${license.clientName} / ${license.projectName}? The product will lock at its next validation (within 24 hours online, after the 7-day offline grace at the latest) — not necessarily immediately. Client data is never deleted. Prefer Revoke: deletion cannot be undone and the license can never be reactivated.`,
    confirmLabel: 'Delete license',
    danger: true,
  })
  if (!ok) return
  busy.value = `delete:${license.id}`
  try {
    await api(`/api/admin/licenses/${license.id}`, { method: 'DELETE' })
    toast('success', 'License deleted.')
    await load()
  } catch (err) {
    toast('error', err instanceof Error ? err.message : 'Delete failed.')
  } finally {
    busy.value = ''
  }
}

function expiryLabel(license: License): string {
  if (!license.expiresAt) return 'Perpetual'
  const date = new Date(license.expiresAt)
  const days = Math.ceil((date.getTime() - Date.now()) / 86400000)
  const when = date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })
  if (license.status === 'expired' || days < 0) return `Expired ${when}`
  if (days === 0) return `${when} (expires today)`
  return `${when} (${days}d left)`
}

const statusChip: Record<License['status'], string> = {
  active: 'bg-emerald-500/12 text-emerald-700 ring-1 ring-inset ring-emerald-500/30 dark:text-emerald-400',
  revoked: 'bg-red-500/10 text-red-700 ring-1 ring-inset ring-red-500/30 dark:text-red-400',
  expired: 'bg-amber-500/12 text-amber-700 ring-1 ring-inset ring-amber-500/35 dark:text-amber-400',
}
</script>

<template>
  <div class="space-y-5">
    <SectionCard title="Licenses" icon="key-round"
      subtitle="Issue, renew and revoke client licenses. Owner only — team members never see this section.">
      <template #actions>
        <button type="button" class="inline-flex min-h-11 items-center gap-1.5 btn-secondary px-3 py-2 disabled:opacity-45"
          :disabled="loading || reloading" @click="load">
          <AppIcon name="refresh-cw" :size="15" />{{ reloading ? 'Refreshing…' : 'Refresh' }}
        </button>
      </template>

      <p v-if="!isOwner" class="rounded-[12px] border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alert">
        License management is restricted to the owner. If you are the owner, add your token in Publish / GitHub so your identity resolves.
      </p>
      <div v-else-if="error" class="flex flex-wrap items-center gap-3 rounded-[12px] border border-red-500/35 bg-red-500/8 p-3 text-sm text-red-600 dark:text-red-400" role="alert">
        <p class="min-w-0 flex-1 break-words">
          {{ error }}<template v-if="!hasLoaded"> Licenses could not be loaded, so issuing is unavailable until this succeeds. Setup steps are in docs/license-manager.md.</template>
        </p>
        <button type="button" class="btn-secondary gap-1.5 px-3 py-1.5"
          :disabled="loading || reloading" @click="load">
          <AppIcon name="refresh-cw" :size="15" />Retry
        </button>
      </div>
      <SectionSkeleton v-if="isOwner && loading && !hasLoaded" variant="list" label="Loading licenses…" class="mt-3" />
      <p v-if="isOwner && !configured && !error" class="mb-3 rounded-[12px] border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alert">
        The license database (D1 binding DB) is not available, so client products cannot validate. See docs/license-manager.md.
      </p>

      <div v-if="isOwner && publicKey" class="mb-3 flex flex-wrap items-center gap-3 rounded-[10px] border border-line p-3 text-xs">
        <p class="min-w-0 flex-1 break-all text-ink/80">
          SDK public key (embed in client products; also at /api/license/public-key):
          <code class="font-mono">{{ publicKey }}</code>
        </p>
        <button type="button" class="btn-secondary shrink-0 gap-1.5 px-3 py-1.5"
          aria-label="Copy SDK public key" @click="copyPublicKey">
          <AppIcon name="copy" :size="15" />Copy
        </button>
      </div>

      <div v-if="newKey" ref="newKeyPanel" tabindex="-1" aria-live="polite"
        class="mb-4 rounded-[12px] border border-emerald-500/35 bg-emerald-500/8 p-4">
        <p class="flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="key-round" :size="16" />License key for {{ newKeyFor }} — shown once
        </p>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <code class="min-w-0 flex-1 break-all rounded-[9px] border border-line bg-surface px-3 py-2 font-mono text-sm tracking-wide">{{ newKey }}</code>
          <button type="button" class="btn-accent inline-flex min-h-11 items-center gap-1.5 rounded-[9px] px-4 py-2 text-sm font-medium"
            :aria-label="`Copy license key for ${newKeyFor}`" @click="copyKey">
            <AppIcon name="copy" :size="15" />Copy
          </button>
          <button type="button" class="inline-flex min-h-11 items-center gap-1.5 btn-secondary px-3 py-2" @click="dismissNewKey">
            <AppIcon name="check" :size="15" />Done
          </button>
        </div>
        <p class="mt-2 text-xs text-ink/80">Only a hash of this key is stored. If it is lost, revoke the license and issue a new one.</p>
      </div>

      <template v-if="isOwner && hasLoaded">
      <form class="glass-soft grid gap-3 rounded-[10px] p-4 sm:grid-cols-2" @submit.prevent="create">
        <TextField v-model="form.clientName" label="Client name" placeholder="Acme Studio" required autocapitalize="words" :maxlength="200" />
        <TextField v-model="form.projectName" label="Project name" placeholder="Acme website" required autocapitalize="words" :maxlength="200" />
        <SelectField :model-value="form.plan" label="Plan" :options="[
          { value: 'trial', label: 'Trial' },
          { value: 'subscription', label: 'Subscription' },
          { value: 'perpetual', label: 'Perpetual' },
        ]" @update:model-value="onPlanChange" />
        <SelectField v-model="form.duration" label="Duration" :options="durationOptions" />
        <TextField v-model="form.maxActivations" label="Max activations" type="number"
          inputmode="numeric" :min="1" :max="100" step="1" required
          hint="Devices/browsers allowed (1–100). Web products: each browser counts once." />
        <TextField v-model="form.boundDomain" label="Bound domain (optional)" placeholder="client.com"
          autocapitalize="none" :spellcheck="false" inputmode="url" autocomplete="off"
          hint="If set, the license only validates on this domain (www. is ignored; *.example.com matches one subdomain level)." />
        <TextField v-model="form.notes" label="Notes" placeholder="Paid 50%, balance on delivery" :maxlength="1000" />
        <div class="flex items-end">
          <button type="submit" class="btn-accent inline-flex min-h-11 items-center gap-1.5 rounded-[9px] px-5 py-2.5 text-sm font-medium disabled:opacity-45"
            :disabled="busy === 'create' || !configured">
            <AppIcon name="plus" :size="16" />Issue license
          </button>
        </div>
      </form>

      <div class="mt-5 flex flex-wrap items-end gap-3">
        <TextField v-model="search" label="Search" type="search" class="min-w-52 flex-1"
          placeholder="Client, project, domain, key prefix, notes"
          autocapitalize="none" :spellcheck="false" autocomplete="off" />
        <SelectField v-model="statusFilter" label="Status" :options="[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'Active' },
          { value: 'expired', label: 'Expired' },
          { value: 'revoked', label: 'Revoked' },
        ]" />
      </div>

      <p v-if="!filtered.length" class="mt-4 text-sm text-muted">
        {{ licenses.length ? 'No licenses match your search.' : 'No licenses yet. Issue your first trial above.' }}
      </p>

      <ul v-else class="mt-4 space-y-2" :aria-busy="reloading">
        <li v-for="license in filtered" :key="license.id" class="glass rounded-[12px] px-4 py-3.5">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span class="min-w-0 break-words font-semibold">{{ license.clientName }}</span>
            <span class="text-muted">/</span>
            <span class="min-w-0 break-words">{{ license.projectName }}</span>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide" :class="statusChip[license.status]">
              {{ license.status }}
            </span>
            <span class="chip">{{ license.plan }}</span>
            <code class="ml-auto break-all font-mono text-xs text-muted">{{ license.keyPrefix }}-…</code>
          </div>
          <p class="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink/80">
            <span class="inline-flex items-center gap-1"><AppIcon name="clock" :size="13" />{{ expiryLabel(license) }}</span>
            <span class="inline-flex items-center gap-1"><AppIcon name="smartphone" :size="13" />{{ license.activationsCount }}/{{ license.maxActivations }} activations</span>
            <span v-if="license.boundDomain" class="inline-flex min-w-0 items-center gap-1 break-all"><AppIcon name="globe" :size="13" class="shrink-0" />{{ license.boundDomain }}</span>
            <span v-if="license.lastSeenAt">Last validation {{ new Date(license.lastSeenAt).toLocaleString() }}</span>
            <span v-if="license.notes" class="min-w-0 break-words">{{ license.notes }}</span>
          </p>
          <div v-if="isOwner" class="mt-2.5 flex flex-wrap gap-2">
            <button v-if="license.status !== 'revoked'" type="button"
              class="btn-secondary gap-1.5 px-3 py-1.5 hover:!border-red-500/40 hover:!bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
              :aria-label="`Revoke license for ${license.clientName} / ${license.projectName}`"
              :disabled="!!busy" @click="revoke(license)">
              <AppIcon name="lock" :size="14" />Revoke
            </button>
            <button v-if="license.status === 'revoked'" type="button"
              class="btn-secondary gap-1.5 px-3 py-1.5 hover:!border-emerald-500/40 hover:!bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400"
              :aria-label="`Reactivate license for ${license.clientName} / ${license.projectName}`"
              :disabled="!!busy" @click="act(license, 'reactivate')">
              <AppIcon name="check" :size="14" />Reactivate
            </button>
            <button v-if="license.plan !== 'perpetual'" type="button"
              class="btn-secondary gap-1.5 px-3 py-1.5 disabled:opacity-45"
              :aria-label="`${license.status === 'revoked' ? 'Renew and reactivate' : license.plan === 'trial' ? 'Convert to 1-year subscription' : 'Renew for 1 year'} license for ${license.clientName} / ${license.projectName}`"
              :disabled="!!busy" @click="renew(license)">
              <AppIcon name="refresh-cw" :size="14" />{{ license.status === 'revoked' ? 'Renew & reactivate' : license.plan === 'trial' ? 'Convert to 1-year subscription' : 'Renew 1 year' }}
            </button>
            <button type="button"
              class="btn-secondary gap-1.5 px-3 py-1.5 hover:!border-red-500/40 hover:!bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
              :aria-label="`Delete license for ${license.clientName} / ${license.projectName}`"
              :disabled="!!busy" @click="remove(license)">
              <AppIcon name="trash-2" :size="14" />Delete
            </button>
          </div>
        </li>
      </ul>
      </template>

      <div class="glass-soft mt-5 rounded-[10px] p-4 text-sm leading-relaxed text-ink/90">
        <p class="flex items-start gap-2">
          <AppIcon name="info" :size="16" class="mt-0.5 shrink-0" />
          <span>
            Client flow: issue a 14-day trial for the demo, convert it to a subscription when paid —
            no re-delivery needed. Revocation locks the product at its next validation
            (daily heartbeat; 7-day offline grace). Integrate the SDK from
            <code class="font-mono text-[13px]">packages/license-sdk</code> into each client product.
          </span>
        </p>
      </div>
    </SectionCard>
  </div>
</template>
