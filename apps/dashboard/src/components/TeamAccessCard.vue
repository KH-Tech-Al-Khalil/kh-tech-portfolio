<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import SectionCard from './SectionCard.vue'
import TextField from './TextField.vue'
import { loadAllowlist, lookupUser, saveAllowlist } from '../lib/github'
import { askConfirm, isOwner, state, toast } from '../lib/store'

/**
 * Owner-only control of the login-gate allowlist (allowlist.json on main).
 * Rendered only when the connected GitHub user is the repo owner; the gate
 * re-reads the file within ~1 minute of saving. Members cannot edit it:
 * main is branch-protected and CODEOWNERS review is required.
 */
const collaboratorsUrl = computed(() =>
  `https://github.com/${state.github.owner}/${state.github.repo}/settings/access`,
)

const logins = ref<string[]>([])
const savedLogins = ref<string[]>([])
const sha = ref<string | null>(null)
const loaded = ref(false)
const busy = ref('')
const error = ref('')
/** True when the allowlist itself failed to load: Add/Save stay
 *  disabled (saving would overwrite a list we never saw) until Retry. */
const loadFailed = ref(false)
const newLogin = ref('')

const dirty = computed(() =>
  JSON.stringify(logins.value.map((l) => l.toLowerCase())) !==
  JSON.stringify(savedLogins.value.map((l) => l.toLowerCase())),
)
const isOwnerLogin = (login: string) =>
  login.toLowerCase() === state.github.owner.trim().toLowerCase()

async function load() {
  if (!isOwner.value) return
  busy.value = 'Loading team access…'
  error.value = ''
  loadFailed.value = false
  try {
    const file = await loadAllowlist(state.github)
    const list = [...file.logins]
    if (!list.some(isOwnerLogin)) list.unshift(state.github.owner)
    logins.value = list
    savedLogins.value = [...list]
    sha.value = file.sha
    loaded.value = true
  } catch (err) {
    loadFailed.value = true
    error.value = err instanceof Error ? err.message : 'Could not load the allowlist.'
  } finally { busy.value = '' }
}
onMounted(load)
watch(isOwner, (v) => { if (v && !loaded.value) void load() })

async function addMember() {
  if (!loaded.value || loadFailed.value) return
  const wanted = newLogin.value.trim().replace(/^@/, '')
  if (!wanted) return
  if (logins.value.some((l) => l.toLowerCase() === wanted.toLowerCase())) {
    toast('info', `@${wanted} is already on the list.`)
    newLogin.value = ''
    return
  }
  busy.value = 'Checking GitHub user…'
  error.value = ''
  try {
    const user = await lookupUser(state.github, wanted)
    if (logins.value.some((l) => l.toLowerCase() === user.login.toLowerCase())) {
      toast('info', `@${user.login} is already on the list.`)
    } else {
      logins.value = [...logins.value, user.login]
      toast('success', `@${user.login} added — press Save to apply.`)
    }
    newLogin.value = ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not check that username.'
    toast('error', error.value)
  } finally { busy.value = '' }
}

async function removeMember(login: string) {
  if (isOwnerLogin(login)) return
  if (!(await askConfirm({
    title: `Remove @${login}?`,
    message: 'They will no longer be able to sign in to this dashboard (takes effect within about a minute after you save). Their GitHub collaborator access is separate — remove that too for full revocation.',
    confirmLabel: 'Remove',
    danger: true,
  }))) return
  logins.value = logins.value.filter((l) => l.toLowerCase() !== login.toLowerCase())
}

async function save() {
  if (!loaded.value || loadFailed.value) return
  busy.value = 'Saving team access…'
  error.value = ''
  try {
    const result = await saveAllowlist(state.github, logins.value, sha.value)
    sha.value = result.sha
    savedLogins.value = [...logins.value]
    toast('success', 'Team access saved — sign-in changes take effect within about a minute.')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not save the allowlist.'
    toast('error', error.value)
  } finally { busy.value = '' }
}
</script>
<template>
  <SectionCard v-if="isOwner" icon="shield"
    title="Team access"
    subtitle="Who may sign in to this dashboard. You control this list — changes apply within about a minute after saving.">

    <div v-if="error" class="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-red-400/50 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400" role="alert">
      <p class="min-w-0 flex-1 break-words">{{ error }}</p>
      <button v-if="loadFailed" type="button" :disabled="!!busy"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-current/30 px-3 py-1.5 font-medium disabled:opacity-45"
        @click="load">
        <AppIcon name="refresh-cw" :size="15" />Retry
      </button>
    </div>
    <p v-if="!loaded && busy" class="text-sm opacity-70" role="status">{{ busy }}</p>

    <template v-else>
      <ul class="space-y-2">
        <li v-for="login in logins" :key="login.toLowerCase()"
          class="glass-soft flex items-center gap-3 rounded-2xl px-4 py-2.5">
          <img :src="`https://github.com/${login}.png?size=64`" alt="" width="36" height="36"
            class="h-9 w-9 shrink-0 rounded-full border border-current/15" loading="lazy" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium">@{{ login }}</span>
            <span class="block text-xs opacity-75">{{ isOwnerLogin(login) ? 'Owner' : 'Team member' }}</span>
          </span>
          <span v-if="isOwnerLogin(login)" class="chip"><AppIcon name="shield" :size="13" />Owner</span>
          <button v-else type="button" :disabled="!!busy || loadFailed"
            :aria-label="`Remove @${login} from team access`"
            class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-current/20 px-3 py-1.5 text-sm font-medium hover:bg-red-500/10 hover:text-red-500 disabled:opacity-45"
            @click="removeMember(login)">
            <AppIcon name="trash-2" :size="15" />Remove
          </button>
        </li>
      </ul>

      <form class="mt-4 flex flex-wrap items-end gap-2" @submit.prevent="addMember">
        <TextField v-model="newLogin" label="Add GitHub username" class="min-w-56 flex-1"
          placeholder="e.g. esmaeel-username" autocomplete="off" autocapitalize="none"
          :spellcheck="false" :disabled="!loaded || loadFailed" />
        <button type="submit" :disabled="!!busy || !loaded || loadFailed || !newLogin.trim()"
          class="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-current/20 px-4 py-2.5 text-sm font-medium hover:bg-white/20 disabled:opacity-45">
          <AppIcon name="plus" :size="16" />Add
        </button>
        <button type="button" :disabled="!!busy || !loaded || loadFailed || !dirty"
          class="btn-accent inline-flex min-h-11 items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-medium"
          @click="save">
          <AppIcon name="check" :size="16" />{{ busy === 'Saving team access…' ? 'Saving…' : 'Save' }}
        </button>
      </form>
      <p v-if="dirty" class="mt-2 text-sm text-amber-600 dark:text-amber-400">
        Unsaved changes — press Save to apply them.
      </p>

      <div class="glass-soft mt-4 rounded-2xl p-4 text-sm leading-relaxed opacity-90">
        <p class="flex items-start gap-2">
          <AppIcon name="info" :size="16" class="mt-0.5 shrink-0" />
          <span>
            Two things are required for a member to sign in: <strong>this list</strong> and a
            <strong>Collaborator (Write)</strong> invitation on the repository, which they accept —
            then they sign in here with their own token.
            <a :href="collaboratorsUrl" target="_blank" rel="noopener"
              class="inline-flex items-center gap-1 font-medium underline">Manage collaborators<AppIcon name="external-link" :size="13" /></a>
          </span>
        </p>
      </div>
    </template>
  </SectionCard>
</template>
