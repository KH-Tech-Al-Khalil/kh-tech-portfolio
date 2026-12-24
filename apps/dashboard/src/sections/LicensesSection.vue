<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import SectionCard from '../components/SectionCard.vue'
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
const busy = ref('')
const error = ref('')
const search = ref('')
const statusFilter = ref('all')
const newKey = ref('')
const newKeyFor = ref('')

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
    return [l.clientName, l.projectName, l.keyPrefix, l.boundDomain ?? '']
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
    throw new Error(detail || `Request failed (${res.status}).`)
  }
  return data
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await api('/api/admin/licenses')
    licenses.value = (data.licenses as License[]) ?? []
    configured.value = data.configured !== false
    publicKey.value = typeof data.publicKey === 'string' ? data.publicKey : ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not load licenses.'
  } finally {
    loading.value = false
  }
}

onMounted(load)

async function create() {
  if (!form.value.clientName.trim() || !form.value.projectName.trim()) {
    toast('error', 'Client and project names are required.')
    return
  }
  busy.value = 'create'
  try {
    const data = await api('/api/admin/licenses', {
      method: 'POST',
      body: JSON.stringify({
        clientName: form.value.clientName,
        projectName: form.value.projectName,
        plan: form.value.plan,
        durationDays: Number(form.value.duration) || null,
        maxActivations: Number(form.value.maxActivations) || 3,
        boundDomain: form.value.boundDomain.trim() || null,
        notes: form.value.notes,
      }),
    })
    newKey.value = String(data.key ?? '')
    newKeyFor.value = `${form.value.clientName} / ${form.value.projectName}`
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
    toast('success', 'License key copied.')
  } catch {
    toast('info', 'Select the key and copy it manually.')
  }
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
    message: `Permanently delete the ${license.plan} license for ${license.clientName} / ${license.projectName}? Prefer Revoke — deletion cannot be undone and the key stops working immediately.`,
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
  if (license.status === 'expired') return `Expired ${when}`
  return `${when} (${days}d left)`
}

const statusChip: Record<License['status'], string> = {
  active: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  revoked: 'bg-red-500/15 text-red-600 dark:text-red-400',
  expired: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
}
</script>

<template>
  <div class="space-y-5">
    <SectionCard title="Licenses" icon="key-round"
      subtitle="Issue, renew and revoke client licenses. Owner only — team members never see this section.">
      <template #actions>
        <button type="button" class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20 disabled:opacity-45"
          :disabled="loading" @click="load">
          <AppIcon name="refresh-cw" :size="15" />Refresh
        </button>
      </template>

      <p v-if="!isOwner" class="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm" role="alert">
        License management is restricted to the owner. If you are the owner, add your token in Publish / GitHub so your identity resolves.
      </p>
      <p v-else-if="error" class="rounded-2xl border border-red-400/50 bg-red-500/10 p-3 text-sm text-red-500" role="alert">
        {{ error }} Setup steps are in docs/license-manager.md.
      </p>
      <p v-if="isOwner && !configured && !error" class="mb-3 rounded-2xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm" role="alert">
        The license database (D1 binding DB) is not available, so client products cannot validate. See docs/license-manager.md.
      </p>

      <p v-if="isOwner && publicKey" class="mb-3 break-all rounded-2xl border border-current/15 p-3 text-xs opacity-80">
        SDK public key (embed in client products; also at /api/license/public-key):
        <code class="font-mono">{{ publicKey }}</code>
      </p>

      <div v-if="newKey" class="mb-4 rounded-2xl border border-emerald-400/50 bg-emerald-500/10 p-4">
        <p class="flex items-center gap-2 text-sm font-semibold">
          <AppIcon name="key-round" :size="16" />License key for {{ newKeyFor }} — shown once
        </p>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <code class="min-w-0 flex-1 break-all rounded-xl bg-black/25 px-3 py-2 font-mono text-sm tracking-wide">{{ newKey }}</code>
          <button type="button" class="btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium" @click="copyKey">
            <AppIcon name="copy" :size="15" />Copy
          </button>
          <button type="button" class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-2 text-sm font-medium hover:bg-white/20" @click="newKey = ''">
            <AppIcon name="check" :size="15" />Done
          </button>
        </div>
        <p class="mt-2 text-xs opacity-65">Only a hash of this key is stored. If it is lost, revoke the license and issue a new one.</p>
      </div>

      <form v-if="isOwner" class="glass-soft grid gap-3 rounded-2xl p-4 sm:grid-cols-2" @submit.prevent="create">
        <TextField v-model="form.clientName" label="Client name" placeholder="Acme Studio" />
        <TextField v-model="form.projectName" label="Project name" placeholder="Acme website" />
        <SelectField v-model="form.plan" label="Plan" :options="[
          { value: 'trial', label: 'Trial' },
          { value: 'subscription', label: 'Subscription' },
          { value: 'perpetual', label: 'Perpetual' },
        ]" @update:model-value="form.duration = form.plan === 'trial' ? '14' : form.plan === 'subscription' ? '365' : '0'" />
        <SelectField v-model="form.duration" label="Duration" :options="durationOptions" />
        <TextField v-model="form.maxActivations" label="Max activations" type="number"
          hint="Devices/browsers allowed. Web products: each browser counts once." />
        <TextField v-model="form.boundDomain" label="Bound domain (optional)" placeholder="client.com"
          hint="If set, the license only validates on this domain." />
        <TextField v-model="form.notes" label="Notes" placeholder="Paid 50%, balance on delivery" />
        <div class="flex items-end">
          <button type="submit" class="btn-accent inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-medium disabled:opacity-45"
            :disabled="busy === 'create'">
            <AppIcon name="plus" :size="16" />Issue license
          </button>
        </div>
      </form>

      <div class="mt-5 flex flex-wrap items-end gap-3">
        <label class="min-w-52 flex-1">
          <span class="mb-1 block text-[13px] font-medium opacity-80">Search</span>
          <input v-model="search" type="search" class="field" placeholder="Client, project, domain, key prefix" />
        </label>
        <SelectField v-model="statusFilter" label="Status" :options="[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'Active' },
          { value: 'expired', label: 'Expired' },
          { value: 'revoked', label: 'Revoked' },
        ]" />
      </div>

      <p v-if="loading" class="mt-4 text-sm opacity-60">Loading licenses…</p>
      <p v-else-if="!filtered.length" class="mt-4 text-sm opacity-60">
        {{ licenses.length ? 'No licenses match your search.' : 'No licenses yet. Issue your first trial above.' }}
      </p>

      <ul v-else class="mt-4 space-y-2">
        <li v-for="license in filtered" :key="license.id" class="glass-soft rounded-2xl px-4 py-3">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span class="min-w-0 font-semibold">{{ license.clientName }}</span>
            <span class="opacity-60">/</span>
            <span class="min-w-0">{{ license.projectName }}</span>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide" :class="statusChip[license.status]">
              {{ license.status }}
            </span>
            <span class="chip">{{ license.plan }}</span>
            <code class="ml-auto font-mono text-xs opacity-55">{{ license.keyPrefix }}-…</code>
          </div>
          <p class="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs opacity-65">
            <span class="inline-flex items-center gap-1"><AppIcon name="clock" :size="13" />{{ expiryLabel(license) }}</span>
            <span class="inline-flex items-center gap-1"><AppIcon name="smartphone" :size="13" />{{ license.activationsCount }}/{{ license.maxActivations }} activations</span>
            <span v-if="license.boundDomain" class="inline-flex items-center gap-1"><AppIcon name="globe" :size="13" />{{ license.boundDomain }}</span>
            <span v-if="license.lastSeenAt">Last validation {{ new Date(license.lastSeenAt).toLocaleString() }}</span>
            <span v-if="license.notes">{{ license.notes }}</span>
          </p>
          <div v-if="isOwner" class="mt-2.5 flex flex-wrap gap-2">
            <button v-if="license.status !== 'revoked'" type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-1.5 text-sm font-medium hover:bg-red-500/10 hover:text-red-500 disabled:opacity-45"
              :disabled="!!busy" @click="revoke(license)">
              <AppIcon name="lock" :size="14" />Revoke
            </button>
            <button v-if="license.status === 'revoked'" type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-1.5 text-sm font-medium hover:bg-emerald-500/10 hover:text-emerald-500 disabled:opacity-45"
              :disabled="!!busy" @click="act(license, 'reactivate')">
              <AppIcon name="check" :size="14" />Reactivate
            </button>
            <button v-if="license.plan !== 'perpetual'" type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-1.5 text-sm font-medium hover:bg-white/20 disabled:opacity-45"
              :disabled="!!busy" @click="act(license, 'renew', { days: license.plan === 'trial' ? 365 : 365 })">
              <AppIcon name="refresh-cw" :size="14" />{{ license.plan === 'trial' ? 'Convert to 1-year subscription' : 'Renew 1 year' }}
            </button>
            <button type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-1.5 text-sm font-medium hover:bg-red-500/10 hover:text-red-500 disabled:opacity-45"
              :disabled="!!busy" @click="remove(license)">
              <AppIcon name="trash-2" :size="14" />Delete
            </button>
          </div>
        </li>
      </ul>

      <div class="glass-soft mt-5 rounded-2xl p-4 text-sm leading-relaxed opacity-90">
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
