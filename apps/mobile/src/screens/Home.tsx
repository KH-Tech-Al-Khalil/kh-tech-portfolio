/** Overview tab: health score, counts, draft status, quick navigation. */
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { contentHealth, pagesSiteUrl, type ThemeMode } from '@kh-tech/shared'
import {
  Btn,
  Card,
  Chip,
  Hint,
  Screen,
  SegmentedControl,
  confirmAction,
} from '../components/ui'
import type { Nav, Route } from '../nav'
import { useStore } from '../store'

export const SECTION_LINKS: {
  title: string
  subtitle: string
  route: Route
}[] = [
  { title: 'Site & Hero', subtitle: 'Brand, headline, stats, socials', route: { name: 'site' } },
  { title: 'SEO', subtitle: 'Title, description, keywords, OG image', route: { name: 'seo' } },
  { title: 'Theme', subtitle: 'Default mode & accent hue', route: { name: 'theme' } },
  { title: 'Services', subtitle: 'What the studio offers', route: { name: 'services' } },
  { title: 'Process', subtitle: 'How a project runs, step by step', route: { name: 'process' } },
  { title: 'Team', subtitle: 'Members, skills, socials', route: { name: 'team' } },
  { title: 'Projects', subtitle: 'Case studies, covers & galleries', route: { name: 'tab', tab: 'projects' } },
  { title: 'Testimonials', subtitle: 'Client quotes & ratings', route: { name: 'testimonials' } },
  { title: 'Publish', subtitle: 'GitHub connection, load & publish', route: { name: 'tab', tab: 'publish' } },
]

export function SectionList({ nav }: { nav: Nav }) {
  const { palette, content } = useStore()
  const counts: Record<string, string> = {
    Services: `${content.services.length}`,
    Process: `${content.process.length} steps`,
    Team: `${content.team.length} members`,
    Projects: `${content.projects.length}`,
    Testimonials: `${content.testimonials.length}`,
  }
  return (
    <>
      {SECTION_LINKS.map((link) => (
        <Pressable
          key={link.title}
          onPress={() =>
            link.route.name === 'tab'
              ? nav.goTab(link.route.tab)
              : nav.push(link.route)
          }
          style={({ pressed }) => [
            styles.sectionRow,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              {link.title}
              {counts[link.title] ? (
                <Text style={{ color: palette.accent }}>  ·  {counts[link.title]}</Text>
              ) : null}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 13 }}>
              {link.subtitle}
            </Text>
          </View>
          <Text style={{ color: palette.faint, fontSize: 18 }}>›</Text>
        </Pressable>
      ))}
    </>
  )
}

export function HomeScreen({ nav }: { nav: Nav }) {
  const {
    content,
    dirty,
    draftSavedAt,
    discardChanges,
    resetToSeed,
    themeMode,
    setThemeMode,
    palette,
    settings,
  } = useStore()
  const siteUrl = pagesSiteUrl(settings)
  const health = contentHealth(content)
  const scoreColor =
    health.errors.length > 0
      ? palette.danger
      : health.warnings.length > 0
        ? palette.warning
        : palette.success

  return (
    <Screen>
      <Card>
        <Text style={[styles.heroBrand, { color: palette.text }]}>
          {content.site.brandName}
          <Text style={{ color: palette.accent }}>
            -{content.site.brandSuffix}
          </Text>{' '}
          Dashboard
        </Text>
        <Text style={{ color: palette.muted, lineHeight: 20 }}>
          {content.site.tagline}
        </Text>
        <View style={styles.chipRow}>
          <Chip
            label={dirty ? '● Unsaved changes vs published' : '✓ In sync with baseline'}
            selected={dirty}
          />
          <Chip label={`${content.projects.length} projects`} />
          <Chip label={`${content.team.length} team`} />
          <Chip label={`${content.services.length} services`} />
        </View>
        <Hint>
          {draftSavedAt
            ? `Offline draft autosaved ${new Date(draftSavedAt).toLocaleString()}.`
            : 'Offline draft autosaves as you edit.'}
        </Hint>
        <Btn
          title="Preview live site ↗"
          disabled={!siteUrl}
          onPress={() => {
            void Linking.openURL(siteUrl)
          }}
        />
        {!siteUrl ? (
          <Hint>
            Check the owner / repository in the Publish tab (preset to
            khalilSarme/kh-tech-portfolio) to enable the live-site preview.
          </Hint>
        ) : null}
      </Card>

      <Card title="Content health">
        <View style={styles.healthRow}>
          <Text style={[styles.score, { color: scoreColor }]}>
            {health.score}
          </Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>
              {health.errors.length} error{health.errors.length === 1 ? '' : 's'} ·{' '}
              {health.warnings.length} warning{health.warnings.length === 1 ? '' : 's'}
            </Text>
            <Hint>
              Errors block publishing. Warnings are worth fixing but do not block.
            </Hint>
          </View>
        </View>
        {health.errors.map((issue, i) => (
          <Text key={`e${i}`} style={[styles.issue, { color: palette.danger }]}>
            ✕ {issue.message}
          </Text>
        ))}
        {health.warnings.slice(0, 8).map((issue, i) => (
          <Text key={`w${i}`} style={[styles.issue, { color: palette.warning }]}>
            ! {issue.message}
          </Text>
        ))}
        {health.warnings.length > 8 ? (
          <Hint>{`…and ${health.warnings.length - 8} more warnings (see Publish).`}</Hint>
        ) : null}
        {health.errors.length === 0 && health.warnings.length === 0 ? (
          <Text style={{ color: palette.success }}>Everything looks complete.</Text>
        ) : null}
      </Card>

      <Card title="Sections">
        <SectionList nav={nav} />
      </Card>

      <Card title="Appearance">
        <SegmentedControl<ThemeMode>
          label="App theme"
          value={themeMode}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
          onChange={setThemeMode}
        />
        <Hint>
          Accent colour follows the site accent hue ({content.theme.accentHue}) —
          change it under Theme.
        </Hint>
      </Card>

      <Card title="Draft">
        <Btn
          title="Discard changes (revert to last loaded/published)"
          disabled={!dirty}
          onPress={() =>
            confirmAction(
              'Discard changes?',
              'All edits since the last load/publish will be lost.',
              'Discard',
              discardChanges,
              true,
            )
          }
        />
        <Btn
          title="Reset to bundled seed content"
          kind="danger"
          onPress={() =>
            confirmAction(
              'Reset to seed?',
              'This replaces the current draft with the sample seed content shipped in the app.',
              'Reset',
              resetToSeed,
              true,
            )
          }
        />
      </Card>
    </Screen>
  )
}

export function ContentScreen({ nav }: { nav: Nav }) {
  return (
    <Screen>
      <Card title="Edit content">
        <SectionList nav={nav} />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  heroBrand: { fontSize: 26, fontWeight: '800', marginBottom: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  healthRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 8 },
  score: { fontSize: 48, fontWeight: '800' },
  issue: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
})
