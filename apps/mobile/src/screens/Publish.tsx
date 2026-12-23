/**
 * Publish tab: GitHub settings + PAT (secure store), test / load / publish,
 * validation summary, and JSON import/export (share sheet + paste).
 */
import { useState } from 'react'
import {
  Alert,
  Linking,
  Modal,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import {
  contentHealth,
  normalizeContent,
  pagesSiteUrl,
} from '@kh-tech/shared'
import {
  Btn,
  Card,
  Chip,
  Field,
  Hint,
  Screen,
  confirmAction,
} from '../components/ui'
import {
  loadContent,
  publishContent,
  testConnection,
} from '../lib/github'
import { useStore } from '../store'

export function PublishScreen() {
  const {
    content,
    replace,
    dirty,
    knownSha,
    markPublished,
    settings,
    updateSettings,
    token,
    saveToken,
    clearToken,
    palette,
  } = useStore()

  const [tokenInput, setTokenInput] = useState('')
  const [commitMessage, setCommitMessage] = useState(
    'Update portfolio content via KH-TECH Dashboard',
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')

  const health = contentHealth(content)
  const siteUrl = pagesSiteUrl(settings)
  const exportJson = JSON.stringify(content, null, 2)
  const exportKb = Math.max(1, Math.round(exportJson.length / 102.4) / 10)

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    setStatus(null)
    try {
      await fn()
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Something went wrong.'
      setStatus(message)
      Alert.alert(label, message)
    } finally {
      setBusy(null)
    }
  }

  const requireToken = (): boolean => {
    if (token) return true
    Alert.alert(
      'No token saved',
      'Paste a GitHub personal access token below and tap "Save token" first.',
    )
    return false
  }

  const onTest = () => {
    if (!requireToken()) return
    void run('Test connection', async () => {
      const info = await testConnection(token, settings)
      setStatus(
        `Connected to ${info.fullName} (default branch ${info.defaultBranch}). ` +
          (info.canPush
            ? 'Token can push — publishing should work.'
            : 'Warning: token does not appear to have push access.'),
      )
    })
  }

  const doLoad = () =>
    run('Load from GitHub', async () => {
      const loaded = await loadContent(token, settings)
      replace(loaded.content, { clean: true, sha: loaded.sha })
      setStatus(
        `Loaded ${settings.contentPath} from ${settings.owner}/${settings.repo}@${settings.branch}.`,
      )
    })

  const onLoad = () => {
    if (!requireToken()) return
    if (dirty) {
      confirmAction(
        'Overwrite local changes?',
        'You have unsaved edits. Loading from GitHub will replace them.',
        'Load anyway',
        () => void doLoad(),
        true,
      )
    } else {
      void doLoad()
    }
  }

  const doPublish = () =>
    run('Publish', async () => {
      const result = await publishContent(
        token,
        settings,
        content,
        commitMessage,
        knownSha ?? undefined,
      )
      markPublished(result.blobSha)
      setStatus(
        `Published! Commit ${result.commitSha.slice(0, 7)} — GitHub Pages will redeploy in a minute or two.`,
      )
      if (result.commitUrl) {
        Alert.alert('Published', 'Content committed to GitHub.', [
          { text: 'OK' },
          {
            text: 'View commit',
            onPress: () => void Linking.openURL(result.commitUrl),
          },
          ...(siteUrl
            ? [
                {
                  text: 'Preview site',
                  onPress: () => void Linking.openURL(siteUrl),
                },
              ]
            : []),
        ])
      }
    })

  const onPublish = () => {
    if (!requireToken()) return
    if (health.errors.length > 0) {
      Alert.alert(
        'Fix errors first',
        `${health.errors.length} validation error(s) block publishing:\n\n` +
          health.errors.map((e) => `• ${e.message}`).join('\n'),
      )
      return
    }
    confirmAction(
      'Publish to GitHub?',
      `Commit content.json to ${settings.owner}/${settings.repo}@${settings.branch}` +
        (health.warnings.length
          ? ` with ${health.warnings.length} warning(s) outstanding`
          : '') +
        '. The live site redeploys automatically.',
      'Publish',
      () => void doPublish(),
    )
  }

  const onExport = async () => {
    try {
      await Share.share({
        title: 'KH-TECH content.json',
        message: exportJson,
      })
    } catch {
      Alert.alert('Export failed', 'The share sheet could not be opened.')
    }
  }

  const onImport = () => {
    let parsed: unknown
    try {
      parsed = JSON.parse(importText) as unknown
    } catch {
      Alert.alert('Invalid JSON', 'The pasted text is not valid JSON.')
      return
    }
    const normalized = normalizeContent(parsed)
    const importedHealth = contentHealth(normalized)
    confirmAction(
      'Replace current content?',
      `Imported content: ${normalized.projects.length} projects, ` +
        `${normalized.team.length} team, ${normalized.services.length} services. ` +
        `Health: ${importedHealth.errors.length} errors, ${importedHealth.warnings.length} warnings. ` +
        'Your current draft will be replaced (not published).',
      'Import',
      () => {
        replace(normalized, { sha: null })
        setImportOpen(false)
        setImportText('')
        setStatus('Imported content into the local draft. Review, then publish.')
      },
    )
  }

  return (
    <Screen>
      <Card title="Status">
        <View style={styles.chipRow}>
          <Chip
            label={token ? '🔑 Token saved (secure store)' : 'No token saved'}
            selected={Boolean(token)}
          />
          <Chip
            label={dirty ? '● Unpublished changes' : '✓ No unpublished changes'}
            selected={dirty}
          />
          <Chip
            label={`Health ${health.score} · ${health.errors.length} errors · ${health.warnings.length} warnings`}
          />
        </View>
        {status ? (
          <Text style={{ color: palette.text, lineHeight: 20 }}>{status}</Text>
        ) : (
          <Hint>
            Load pulls the live content.json; Publish commits your draft back
            and triggers the GitHub Pages deploy.
          </Hint>
        )}
        <Btn
          title="Preview live site ↗"
          disabled={!siteUrl}
          onPress={() => void Linking.openURL(siteUrl)}
        />
        {!siteUrl ? (
          <Hint>
            The repository fields below look incomplete. They come preset
            to khalilSarme/kh-tech-portfolio — restore those values (or
            enter another owner/repository), then save a token scoped to
            that repo.
          </Hint>
        ) : null}
      </Card>

      <Card title="GitHub token (PAT)">
        <Field
          label={token ? 'Replace token' : 'Personal access token'}
          value={tokenInput}
          onChangeText={setTokenInput}
          placeholder="github_pat_…"
          secureTextEntry
          hint="Stored only in the device secure store (Keychain/Keystore) — never in AsyncStorage, never sent anywhere except api.github.com."
        />
        <Btn
          title="Save token"
          kind="primary"
          disabled={!tokenInput.trim()}
          onPress={() =>
            void run('Save token', async () => {
              await saveToken(tokenInput)
              setTokenInput('')
              setStatus('Token saved to secure storage.')
            })
          }
        />
        {token ? (
          <Btn
            title="Clear saved token"
            kind="danger"
            onPress={() =>
              confirmAction(
                'Clear token?',
                'The saved PAT will be removed from secure storage.',
                'Clear',
                () =>
                  void run('Clear token', async () => {
                    await clearToken()
                    setStatus('Token cleared.')
                  }),
                true,
              )
            }
          />
        ) : null}
        <Hint>
          Create a fine-grained PAT: GitHub → Settings → Developer settings →
          Fine-grained tokens → Generate new token. Repository access: only{' '}
          {settings.owner}/{settings.repo}. Permissions: Contents — Read and
          write. Nothing else is needed.
        </Hint>
      </Card>

      <Card title="Repository">
        <Hint>
          Preset to khalilSarme/kh-tech-portfolio, so first run only needs
          a token (above). The fields stay editable if the repository ever
          moves; settings persist on this device.
        </Hint>
        <Field label="Owner" value={settings.owner} onChangeText={(owner) => updateSettings({ owner })} hint="Preset: khalilSarme — edit only if the repo moves." />
        <Field label="Repository" value={settings.repo} onChangeText={(repo) => updateSettings({ repo })} hint="Preset: kh-tech-portfolio — edit only if the repo is renamed." />
        <Field label="Branch" value={settings.branch} onChangeText={(branch) => updateSettings({ branch })} />
        <Field label="Content path" value={settings.contentPath} onChangeText={(contentPath) => updateSettings({ contentPath })} />
        <Field label="Images directory" value={settings.imagesDir} onChangeText={(imagesDir) => updateSettings({ imagesDir })} hint="Uploaded images are committed here and served as /images/…" />
      </Card>

      <Card title="Load & publish">
        <Btn title="Test connection" onPress={onTest} busy={busy === 'Test connection'} />
        <Btn title="Load content from GitHub" onPress={onLoad} busy={busy === 'Load from GitHub'} />
        <Field
          label="Commit message"
          value={commitMessage}
          onChangeText={setCommitMessage}
          autoCapitalize="sentences"
        />
        {health.errors.map((issue, i) => (
          <Text key={`e${i}`} style={[styles.issue, { color: palette.danger }]}>
            ✕ {issue.message}
          </Text>
        ))}
        {health.warnings.map((issue, i) => (
          <Text key={`w${i}`} style={[styles.issue, { color: palette.warning }]}>
            ! {issue.message}
          </Text>
        ))}
        <Btn
          title={
            health.errors.length > 0
              ? `Publish blocked — ${health.errors.length} error(s)`
              : 'Publish to GitHub'
          }
          kind="primary"
          disabled={health.errors.length > 0}
          busy={busy === 'Publish'}
          onPress={onPublish}
        />
      </Card>

      <Card title="Import / export JSON">
        <Hint>
          Export shares the full content JSON (~{exportKb} KB) via the system
          share sheet — save it to Files, mail it, or paste it into the web
          dashboard. Import accepts pasted JSON (no file picker needed).
        </Hint>
        <Btn title="Export / share content.json" onPress={() => void onExport()} />
        <Btn title="Import from pasted JSON" onPress={() => setImportOpen(true)} />
      </Card>

      <Card title="Security notes">
        <Hint>
          • The PAT lives only in expo-secure-store and is used solely as the
          Authorization header for api.github.com.{'\n'}
          • Scope it to this one repository with Contents read/write only, and
          give it an expiry.{'\n'}
          • Anyone with the token can commit to the repo — treat the phone
          like a key to the site.
        </Hint>
      </Card>

      <Modal
        visible={importOpen}
        animationType="slide"
        onRequestClose={() => setImportOpen(false)}
      >
        <View style={[styles.modal, { backgroundColor: palette.bg }]}>
          <Text style={[styles.modalTitle, { color: palette.text }]}>
            Import content JSON
          </Text>
          <Hint>
            Paste a full content.json below. It is normalized and validated
            before replacing your draft; nothing is published automatically.
          </Hint>
          <Field
            label="JSON"
            value={importText}
            onChangeText={setImportText}
            placeholder='{"version":2,"site":{…}}'
            multiline
          />
          <Btn
            title="Validate & import"
            kind="primary"
            disabled={!importText.trim()}
            onPress={onImport}
          />
          <Btn title="Cancel" onPress={() => setImportOpen(false)} />
        </View>
      </Modal>
    </Screen>
  )
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  issue: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  modal: { flex: 1, padding: 20, paddingTop: 56 },
  modalTitle: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
})
