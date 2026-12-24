<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import SectionCard from './SectionCard.vue'
import { loadAllowlist, lookupUser, saveAllowlist } from '../lib/github'
import { askConfirm, state, toast } from '../lib/store'

/**
 * Owner-only control of the login-gate allowlist (allowlist.json on main).
 * Rendered only when the connected GitHub user is the repo owner; the gate
 * re-reads the file within ~1 minute of saving. Members cannot edit it:
 * main is branch-protected and CODEOWNERS review is required.
 */
const isOwner = computed(() =>
  !!state.githubLogin &&
  state.githubLogin.toLowerCase() === state.github.owner.trim().toLowerCase(),
)
const collaboratorsUrl = computed(() =>
  `https://github.com/${state.github.owner}/${state.github.repo}/settings/access`,
)

const logins = ref<string[]>([])
const savedLogins = ref<string[]>([])
const sha = ref<string | null>(null)
const loaded = ref(false)
const busy = ref('')
const error = ref('')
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
  try {
    const file = await loadAllowlist(state.github)
    const list = [...file.logins]
    if (!list.some(isOwnerLogin)) list.unshift(state.github.owner)
    logins.value = list
    savedLogins.value = [...list]
    sha.value = file.sha
    loaded.value = true
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not load the allowlist.'
  } finally { busy.value = '' }
}
onMounted(load)
watch(isOwner, (v) => { if (v && !loaded.value) void load() })

async function addMember() {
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
  busy.value = 'Saving team access…'
  error.value = ''
  try {
    const result = await saveAllowlist(state.github, logins.value, sha.value)
    sha.value = result.sha
    savedLogins.value = [...logins.value]
    toast('success', 'Team access saved — sign-in changes take effect within about a minute. · تم الحفظ، يسري التغيير خلال دقيقة تقريبًا.')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not save the allowlist.'
    toast('error', error.value)
  } finally { busy.value = '' }
}
</script>
<template>
  <SectionCard v-if="isOwner" icon="shield"
    title="Team access · صلاحيات الفريق"
    subtitle="Who may sign in to this dashboard. You control this list — changes apply within about a minute after saving.">
    <p class="mb-4 text-sm opacity-70" dir="rtl" lang="ar">
      من يحق له تسجيل الدخول إلى هذه اللوحة. أنت من يتحكم بهذه القائمة، ويسري التغيير خلال دقيقة تقريبًا بعد الحفظ.
    </p>

    <p v-if="error" class="mb-3 rounded-2xl border border-red-400/50 bg-red-500/10 p-3 text-sm text-red-500" role="alert">{{ error }}</p>
    <p v-if="!loaded && busy" class="text-sm opacity-60">{{ busy }}</p>

    <template v-else>
      <ul class="space-y-2">
        <li v-for="login in logins" :key="login.toLowerCase()"
          class="glass-soft flex items-center gap-3 rounded-2xl px-4 py-2.5">
          <img :src="`https://github.com/${login}.png?size=64`" :alt="`@${login}`"
            class="h-9 w-9 rounded-full border border-current/15" loading="lazy" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium">@{{ login }}</span>
            <span class="block text-xs opacity-60">{{ isOwnerLogin(login) ? 'Owner · المالك' : 'Team member · عضو فريق' }}</span>
          </span>
          <span v-if="isOwnerLogin(login)" class="chip"><AppIcon name="shield" :size="13" />Owner</span>
          <button v-else type="button" :disabled="!!busy"
            class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-3 py-1.5 text-sm font-medium hover:bg-red-500/10 hover:text-red-500"
            @click="removeMember(login)">
            <AppIcon name="trash-2" :size="15" />Remove
          </button>
        </li>
      </ul>

      <form class="mt-4 flex flex-wrap items-end gap-2" @submit.prevent="addMember">
        <label class="min-w-56 flex-1">
          <span class="mb-1.5 block text-sm font-semibold">Add GitHub username · إضافة اسم مستخدم GitHub</span>
          <input v-model="newLogin" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"
            placeholder="e.g. esmaeel-username"
            class="w-full rounded-xl border border-current/20 bg-transparent px-3.5 py-2.5 text-sm outline-none focus:border-current/50" />
        </label>
        <button type="submit" :disabled="!!busy || !newLogin.trim()"
          class="inline-flex items-center gap-1.5 rounded-xl border border-current/20 px-4 py-2.5 text-sm font-medium hover:bg-white/20 disabled:opacity-45">
          <AppIcon name="plus" :size="16" />Add
        </button>
        <button type="button" :disabled="!!busy || !dirty"
          class="btn-accent inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-medium"
          @click="save">
          <AppIcon name="check" :size="16" />{{ busy === 'Saving team access…' ? 'Saving…' : 'Save · حفظ' }}
        </button>
      </form>
      <p v-if="dirty" class="mt-2 text-sm text-amber-600 dark:text-amber-400">
        Unsaved changes — press Save to apply them. · تغييرات غير محفوظة، اضغط «حفظ» لتطبيقها.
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
        <p class="mt-2" dir="rtl" lang="ar">
          شرطان لدخول العضو: وجوده في هذه القائمة، ودعوة Collaborator بصلاحية Write على المستودع يقبلها — ثم يسجل دخوله بتوكنه الخاص.
        </p>
      </div>
    </template>
  </SectionCard>
</template>
