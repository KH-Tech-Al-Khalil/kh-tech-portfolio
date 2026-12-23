/**
 * KH-TECH Dashboard — Expo / React Native content manager.
 * Navigation is intentionally library-free: a tab bar plus a simple
 * stack of routes held in state (see src/nav.ts).
 */
import { StatusBar } from 'expo-status-bar'
import { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import {
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context'
import { routeTitle, type Nav, type Route, type TabName } from './src/nav'
import { ContentScreen, HomeScreen } from './src/screens/Home'
import { ProjectEditorScreen, ProjectsScreen } from './src/screens/Projects'
import { PublishScreen } from './src/screens/Publish'
import {
  ProcessScreen,
  ProcessStepEditorScreen,
  SeoScreen,
  ServiceEditorScreen,
  ServicesScreen,
  SiteScreen,
  TeamMemberEditorScreen,
  TeamScreen,
  TestimonialEditorScreen,
  TestimonialsScreen,
  ThemeScreen,
} from './src/screens/Sections'
import { StoreProvider, useStore } from './src/store'

const TABS: { tab: TabName; label: string; icon: string }[] = [
  { tab: 'home', label: 'Home', icon: '⌂' },
  { tab: 'content', label: 'Content', icon: '✎' },
  { tab: 'projects', label: 'Projects', icon: '▦' },
  { tab: 'publish', label: 'Publish', icon: '⇪' },
]

function Shell() {
  const { ready, palette, dirty } = useStore()
  const [stack, setStack] = useState<Route[]>([{ name: 'tab', tab: 'home' }])
  const route = stack[stack.length - 1]
  const activeTab: TabName = (() => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const entry = stack[i]
      if (entry.name === 'tab') return entry.tab
    }
    return 'home'
  })()

  const nav = useMemo<Nav>(
    () => ({
      push: (next) => setStack((prev) => [...prev, next]),
      pop: () =>
        setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)),
      goTab: (tab) => setStack([{ name: 'tab', tab }]),
    }),
    [],
  )

  const renderRoute = useCallback(
    (current: Route) => {
      switch (current.name) {
        case 'tab':
          switch (current.tab) {
            case 'home':
              return <HomeScreen nav={nav} />
            case 'content':
              return <ContentScreen nav={nav} />
            case 'projects':
              return <ProjectsScreen nav={nav} />
            case 'publish':
              return <PublishScreen />
          }
          break
        case 'site':
          return <SiteScreen />
        case 'seo':
          return <SeoScreen />
        case 'theme':
          return <ThemeScreen />
        case 'services':
          return <ServicesScreen nav={nav} />
        case 'service':
          return <ServiceEditorScreen id={current.id} />
        case 'process':
          return <ProcessScreen nav={nav} />
        case 'processStep':
          return <ProcessStepEditorScreen id={current.id} />
        case 'team':
          return <TeamScreen nav={nav} />
        case 'teamMember':
          return <TeamMemberEditorScreen id={current.id} />
        case 'testimonials':
          return <TestimonialsScreen nav={nav} />
        case 'testimonial':
          return <TestimonialEditorScreen id={current.id} />
        case 'project':
          return <ProjectEditorScreen id={current.id} />
      }
    },
    [nav],
  )

  if (!ready) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]}>
        <View style={styles.loading}>
          <ActivityIndicator color={palette.accent} size="large" />
          <Text style={{ color: palette.muted, marginTop: 12 }}>
            Loading your draft…
          </Text>
        </View>
        <StatusBar style={palette.dark ? 'light' : 'dark'} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]}>
      <StatusBar style={palette.dark ? 'light' : 'dark'} />
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        {stack.length > 1 ? (
          <Pressable
            onPress={nav.pop}
            hitSlop={10}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={[styles.back, { color: palette.accent }]}>‹ Back</Text>
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={[styles.headerTitle, { color: palette.text }]}>
          {routeTitle(route)}
          {dirty ? <Text style={{ color: palette.warning }}> ●</Text> : null}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={{ flex: 1 }}>{renderRoute(route)}</View>

      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: palette.surfaceStrong,
            borderTopColor: palette.border,
          },
        ]}
      >
        {TABS.map(({ tab, label, icon }) => {
          const selected = activeTab === tab && stack.length === 1
          return (
            <Pressable
              key={tab}
              onPress={() => nav.goTab(tab)}
              style={({ pressed }) => [
                styles.tab,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Text
                style={[
                  styles.tabIcon,
                  { color: selected ? palette.accent : palette.muted },
                ]}
              >
                {icon}
              </Text>
              <Text
                style={[
                  styles.tabLabel,
                  { color: selected ? palette.accent : palette.muted },
                ]}
              >
                {label}
                {tab === 'publish' && dirty ? ' ●' : ''}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </SafeAreaView>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerSpacer: { width: 64 },
  back: { fontSize: 16, fontWeight: '600', width: 64 },
  headerTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingBottom: 10,
  },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  tabIcon: { fontSize: 20 },
  tabLabel: { fontSize: 12, fontWeight: '600' },
})
