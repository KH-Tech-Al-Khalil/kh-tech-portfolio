/**
 * Editors for Site & Hero, SEO, Theme, Services, Process, Team and
 * Testimonials. Projects and Publish live in their own files.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native'
import {
  byOrder,
  cloneContent,
  emptyProcessStep,
  emptyService,
  emptyTeamMember,
  emptyTestimonial,
  initialsOf,
  reindex,
  uid,
  type PortfolioContent,
  type ProcessStep,
  type Service,
  type ServiceTrack,
  type TeamMember,
  type TeamTrack,
  type Testimonial,
  type ThemeMode,
} from '@kh-tech/shared'
import {
  Btn,
  Card,
  Chip,
  Field,
  Hint,
  HueField,
  ItemActions,
  ListEditor,
  PairListEditor,
  RatingPicker,
  Screen,
  SegmentedControl,
  SocialsEditor,
  SwitchRow,
  Thumb,
  moveItem,
} from '../components/ui'
import type { Nav } from '../nav'
import { useStore } from '../store'

/* ------------------------------------------------------------------ Site */

export function SiteScreen() {
  const { content, update } = useStore()
  const site = content.site
  const patch = (part: Partial<PortfolioContent['site']>) =>
    update((draft) => ({ ...draft, site: { ...draft.site, ...part } }))

  return (
    <Screen>
      <Card title="Brand">
        <Field label="Brand name" value={site.brandName} onChangeText={(v) => patch({ brandName: v })} placeholder="KH" />
        <Field label="Brand suffix" value={site.brandSuffix} onChangeText={(v) => patch({ brandSuffix: v })} placeholder="TECH" />
        <Field label="Tagline" value={site.tagline} onChangeText={(v) => patch({ tagline: v })} multiline />
      </Card>
      <Card title="Hero">
        <Field label="Eyebrow" value={site.heroEyebrow} onChangeText={(v) => patch({ heroEyebrow: v })} />
        <Field label="Headline — top line" value={site.heroTitleTop} onChangeText={(v) => patch({ heroTitleTop: v })} />
        <Field label="Headline — accent line" value={site.heroTitleAccent} onChangeText={(v) => patch({ heroTitleAccent: v })} hint="Rendered in the accent gradient." />
        <Field label="Headline — bottom line" value={site.heroTitleBottom} onChangeText={(v) => patch({ heroTitleBottom: v })} />
        <Field label="Hero lead paragraph" value={site.heroLead} onChangeText={(v) => patch({ heroLead: v })} multiline />
      </Card>
      <Card title="Contact & availability">
        <Field label="Email" value={site.email} onChangeText={(v) => patch({ email: v })} keyboardType="email-address" placeholder="hello@kh-tech.example" />
        <Field label="Phone" value={site.phone} onChangeText={(v) => patch({ phone: v })} keyboardType="phone-pad" />
        <Field label="Location" value={site.location} onChangeText={(v) => patch({ location: v })} />
        <Field label="Availability text" value={site.availability} onChangeText={(v) => patch({ availability: v })} />
        <SwitchRow
          label="Open for new projects"
          value={site.availabilityOpen}
          onChange={(v) => patch({ availabilityOpen: v })}
          hint="Controls the availability badge on the site."
        />
      </Card>
      <Card title="Stats, clients & marquee">
        <PairListEditor
          label="Hero stats"
          items={site.stats}
          onChange={(stats) => patch({ stats })}
          valuePlaceholder="100%"
          labelPlaceholder="Responsive builds"
        />
        <ListEditor label="Clients" items={site.clients} onChange={(clients) => patch({ clients })} placeholder="Client name" />
        <ListEditor label="Marquee items" items={site.marquee} onChange={(marquee) => patch({ marquee })} placeholder="Vue 3" />
      </Card>
      <Card title="Social links">
        <SocialsEditor value={site.socials} onChange={(socials) => patch({ socials })} />
      </Card>
      <Card title="Footer">
        <Field label="Footer note" value={site.footerNote} onChangeText={(v) => patch({ footerNote: v })} multiline />
      </Card>
    </Screen>
  )
}

/* ------------------------------------------------------------------- SEO */

export function SeoScreen() {
  const { content, update } = useStore()
  const seo = content.seo
  const patch = (part: Partial<PortfolioContent['seo']>) =>
    update((draft) => ({ ...draft, seo: { ...draft.seo, ...part } }))

  return (
    <Screen>
      <Card title="Search & sharing">
        <Field label="Page title" value={seo.title} onChangeText={(v) => patch({ title: v })} hint={`${seo.title.length} characters — aim for under 60.`} />
        <Field label="Meta description" value={seo.description} onChangeText={(v) => patch({ description: v })} multiline hint={`${seo.description.length} characters — aim for 120–160.`} />
        <Thumb src={seo.ogImage} />
        <Field label="OG image (path or URL)" value={seo.ogImage} onChangeText={(v) => patch({ ogImage: v })} placeholder="/images/og-cover.svg" />
        <ListEditor label="Keywords" items={seo.keywords} onChange={(keywords) => patch({ keywords })} placeholder="UI/UX design" />
      </Card>
    </Screen>
  )
}

/* ----------------------------------------------------------------- Theme */

export function ThemeScreen() {
  const { content, update } = useStore()
  const theme = content.theme
  const patch = (part: Partial<PortfolioContent['theme']>) =>
    update((draft) => ({ ...draft, theme: { ...draft.theme, ...part } }))

  return (
    <Screen>
      <Card title="Site theme">
        <SegmentedControl<ThemeMode>
          label="Default mode for first-time visitors"
          value={theme.defaultMode}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
          onChange={(defaultMode) => patch({ defaultMode })}
        />
        <HueField
          label="Accent hue"
          value={theme.accentHue}
          onChange={(accentHue) => patch({ accentHue })}
        />
        <Hint>
          This app re-tints itself with the same hue, so what you see here is
          close to what visitors get on the site.
        </Hint>
      </Card>
    </Screen>
  )
}

/* ------------------------------------------------- generic collection UI */

function CollectionRow({
  title,
  subtitle,
  onPress,
  actions,
}: {
  title: string
  subtitle: string
  onPress: () => void
  actions: React.ReactNode
}) {
  const { palette } = useStore()
  return (
    <Card>
      <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Text style={[styles.rowTitle, { color: palette.text }]}>
          {title || '(untitled)'}
        </Text>
        {subtitle ? (
          <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600', marginTop: 6 }}>
          Edit ›
        </Text>
      </Pressable>
      {actions}
    </Card>
  )
}

/* -------------------------------------------------------------- Services */

export function ServicesScreen({ nav }: { nav: Nav }) {
  const { content, update } = useStore()
  const services = byOrder(content.services)
  const setServices = (next: Service[]) =>
    update((draft) => ({ ...draft, services: reindex(next) }))

  return (
    <Screen>
      <Btn
        title="+ Add service"
        kind="primary"
        onPress={() => {
          const created = emptyService(services.length)
          setServices([...services, created])
          nav.push({ name: 'service', id: created.id })
        }}
      />
      {services.map((service, index) => (
        <CollectionRow
          key={service.id}
          title={service.title}
          subtitle={`${service.track} · ${service.icon} — ${service.description}`}
          onPress={() => nav.push({ name: 'service', id: service.id })}
          actions={
            <ItemActions
              deleteLabel={`service "${service.title || 'untitled'}"`}
              onUp={() => setServices(moveItem(services, index, -1))}
              onDown={() => setServices(moveItem(services, index, 1))}
              onDuplicate={() =>
                setServices([
                  ...services.slice(0, index + 1),
                  { ...cloneContent(service), id: uid('svc'), title: `${service.title} (copy)` },
                  ...services.slice(index + 1),
                ])
              }
              onDelete={() => setServices(services.filter((s) => s.id !== service.id))}
            />
          }
        />
      ))}
      {services.length === 0 ? <Hint>No services yet — add the first one.</Hint> : null}
    </Screen>
  )
}

export function ServiceEditorScreen({ id }: { id: string }) {
  const { content, update, palette } = useStore()
  const service = content.services.find((s) => s.id === id)
  if (!service) {
    return (
      <Screen>
        <Card><Text style={{ color: palette.text }}>This service no longer exists.</Text></Card>
      </Screen>
    )
  }
  const patch = (part: Partial<Service>) =>
    update((draft) => ({
      ...draft,
      services: draft.services.map((s) => (s.id === id ? { ...s, ...part } : s)),
    }))

  return (
    <Screen>
      <Card title="Service">
        <Field label="Title" value={service.title} onChangeText={(v) => patch({ title: v })} />
        <Field label="Icon key" value={service.icon} onChangeText={(v) => patch({ icon: v })} hint="Icon name understood by the portfolio, e.g. pen-tool, layers, code, smartphone, rocket, refresh, sparkles." />
        <SegmentedControl<ServiceTrack>
          label="Track"
          value={service.track}
          options={[
            { value: 'design', label: 'Design' },
            { value: 'frontend', label: 'Front-end' },
            { value: 'both', label: 'Both' },
          ]}
          onChange={(track) => patch({ track })}
        />
        <Field label="Description" value={service.description} onChangeText={(v) => patch({ description: v })} multiline />
        <ListEditor label="Points" items={service.points} onChange={(points) => patch({ points })} placeholder="What's included" />
      </Card>
    </Screen>
  )
}

/* --------------------------------------------------------------- Process */

export function ProcessScreen({ nav }: { nav: Nav }) {
  const { content, update } = useStore()
  const steps = byOrder(content.process)
  const setSteps = (next: ProcessStep[]) =>
    update((draft) => ({ ...draft, process: reindex(next) }))

  return (
    <Screen>
      <Btn
        title="+ Add step"
        kind="primary"
        onPress={() => {
          const created = emptyProcessStep(steps.length)
          setSteps([...steps, created])
          nav.push({ name: 'processStep', id: created.id })
        }}
      />
      {steps.map((step, index) => (
        <CollectionRow
          key={step.id}
          title={`${step.number} · ${step.title}`}
          subtitle={`${step.duration} — ${step.description}`}
          onPress={() => nav.push({ name: 'processStep', id: step.id })}
          actions={
            <ItemActions
              deleteLabel={`step "${step.title || 'untitled'}"`}
              onUp={() => setSteps(moveItem(steps, index, -1))}
              onDown={() => setSteps(moveItem(steps, index, 1))}
              onDuplicate={() =>
                setSteps([
                  ...steps.slice(0, index + 1),
                  { ...cloneContent(step), id: uid('step'), title: `${step.title} (copy)` },
                  ...steps.slice(index + 1),
                ])
              }
              onDelete={() => setSteps(steps.filter((s) => s.id !== step.id))}
            />
          }
        />
      ))}
      {steps.length === 0 ? <Hint>No process steps yet.</Hint> : null}
    </Screen>
  )
}

export function ProcessStepEditorScreen({ id }: { id: string }) {
  const { content, update, palette } = useStore()
  const step = content.process.find((s) => s.id === id)
  if (!step) {
    return (
      <Screen>
        <Card><Text style={{ color: palette.text }}>This step no longer exists.</Text></Card>
      </Screen>
    )
  }
  const patch = (part: Partial<ProcessStep>) =>
    update((draft) => ({
      ...draft,
      process: draft.process.map((s) => (s.id === id ? { ...s, ...part } : s)),
    }))

  return (
    <Screen>
      <Card title="Process step">
        <Field label="Number" value={step.number} onChangeText={(v) => patch({ number: v })} placeholder="01" />
        <Field label="Title" value={step.title} onChangeText={(v) => patch({ title: v })} />
        <Field label="Duration" value={step.duration} onChangeText={(v) => patch({ duration: v })} placeholder="1–3 weeks" />
        <Field label="Description" value={step.description} onChangeText={(v) => patch({ description: v })} multiline />
      </Card>
    </Screen>
  )
}

/* ------------------------------------------------------------------ Team */

export function TeamScreen({ nav }: { nav: Nav }) {
  const { content, update, palette } = useStore()
  const team = byOrder(content.team)
  const setTeam = (next: TeamMember[]) =>
    update((draft) => ({ ...draft, team: reindex(next) }))

  return (
    <Screen>
      <Btn
        title="+ Add team member"
        kind="primary"
        onPress={() => {
          const created = emptyTeamMember(team.length)
          setTeam([...team, created])
          nav.push({ name: 'teamMember', id: created.id })
        }}
      />
      {team.map((member, index) => (
        <Card key={member.id}>
          <Pressable
            onPress={() => nav.push({ name: 'teamMember', id: member.id })}
            style={({ pressed }) => [styles.memberRow, { opacity: pressed ? 0.7 : 1 }]}
          >
            <View
              style={[
                styles.avatar,
                { backgroundColor: `hsl(${member.hue}, 75%, ${palette.dark ? 32 : 82}%)` },
              ]}
            >
              <Text style={[styles.avatarText, { color: palette.text }]}>
                {member.initials || initialsOf(member.name) || '?'}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: palette.text }]}>
                {member.name || '(unnamed)'}
              </Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>
                {member.role} · {member.location}
              </Text>
              <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600', marginTop: 4 }}>
                Edit ›
              </Text>
            </View>
          </Pressable>
          <ItemActions
            deleteLabel={`team member "${member.name || 'unnamed'}"`}
            onUp={() => setTeam(moveItem(team, index, -1))}
            onDown={() => setTeam(moveItem(team, index, 1))}
            onDuplicate={() =>
              setTeam([
                ...team.slice(0, index + 1),
                { ...cloneContent(member), id: uid('member'), name: `${member.name} (copy)` },
                ...team.slice(index + 1),
              ])
            }
            onDelete={() => setTeam(team.filter((m) => m.id !== member.id))}
          />
        </Card>
      ))}
      {team.length === 0 ? <Hint>No team members yet.</Hint> : null}
    </Screen>
  )
}

export function TeamMemberEditorScreen({ id }: { id: string }) {
  const { content, update, palette } = useStore()
  const member = content.team.find((m) => m.id === id)
  if (!member) {
    return (
      <Screen>
        <Card><Text style={{ color: palette.text }}>This team member no longer exists.</Text></Card>
      </Screen>
    )
  }
  const patch = (part: Partial<TeamMember>) =>
    update((draft) => ({
      ...draft,
      team: draft.team.map((m) => (m.id === id ? { ...m, ...part } : m)),
    }))

  return (
    <Screen>
      <Card title="Profile">
        <Thumb src={member.photo} height={160} />
        <Field label="Name" value={member.name} onChangeText={(v) => patch({ name: v })} autoCapitalize="words" />
        <Field label="Role" value={member.role} onChangeText={(v) => patch({ role: v })} />
        <SegmentedControl<TeamTrack>
          label="Track"
          value={member.track}
          options={[
            { value: 'design', label: 'Design' },
            { value: 'frontend', label: 'Front-end' },
          ]}
          onChange={(track) => patch({ track })}
        />
        <Field label="Location" value={member.location} onChangeText={(v) => patch({ location: v })} />
        <Field label="Bio" value={member.bio} onChangeText={(v) => patch({ bio: v })} multiline />
        <Field
          label="Initials"
          value={member.initials}
          onChangeText={(v) => patch({ initials: v })}
          placeholder={initialsOf(member.name) || 'KS'}
          hint="Shown on the avatar when no photo is set. Leave empty to auto-compute from the name."
        />
        <Field label="Photo (path or URL)" value={member.photo} onChangeText={(v) => patch({ photo: v })} placeholder="/images/team/name.jpg" hint="Empty = initials avatar." />
        <HueField label="Avatar hue" value={member.hue} onChange={(hue) => patch({ hue })} />
        <ListEditor label="Skills" items={member.skills} onChange={(skills) => patch({ skills })} placeholder="Vue 3" />
      </Card>
      <Card title="Social links">
        <SocialsEditor value={member.socials} onChange={(socials) => patch({ socials })} />
      </Card>
    </Screen>
  )
}

/* ----------------------------------------------------------- Testimonials */

export function TestimonialsScreen({ nav }: { nav: Nav }) {
  const { content, update } = useStore()
  const testimonials = byOrder(content.testimonials)
  const setTestimonials = (next: Testimonial[]) =>
    update((draft) => ({ ...draft, testimonials: reindex(next) }))

  return (
    <Screen>
      <Btn
        title="+ Add testimonial"
        kind="primary"
        onPress={() => {
          const created = emptyTestimonial(testimonials.length)
          setTestimonials([...testimonials, created])
          nav.push({ name: 'testimonial', id: created.id })
        }}
      />
      {testimonials.map((item, index) => (
        <CollectionRow
          key={item.id}
          title={`${item.name || '(unnamed)'}${item.rating ? ` · ${'★'.repeat(item.rating)}` : ''}`}
          subtitle={`“${item.quote}”`}
          onPress={() => nav.push({ name: 'testimonial', id: item.id })}
          actions={
            <ItemActions
              deleteLabel={`testimonial from "${item.name || 'unnamed'}"`}
              onUp={() => setTestimonials(moveItem(testimonials, index, -1))}
              onDown={() => setTestimonials(moveItem(testimonials, index, 1))}
              onDuplicate={() =>
                setTestimonials([
                  ...testimonials.slice(0, index + 1),
                  { ...cloneContent(item), id: uid('quote') },
                  ...testimonials.slice(index + 1),
                ])
              }
              onDelete={() =>
                setTestimonials(testimonials.filter((t) => t.id !== item.id))
              }
            />
          }
        />
      ))}
      {testimonials.length === 0 ? <Hint>No testimonials yet.</Hint> : null}
    </Screen>
  )
}

export function TestimonialEditorScreen({ id }: { id: string }) {
  const { content, update, palette } = useStore()
  const item = content.testimonials.find((t) => t.id === id)
  if (!item) {
    return (
      <Screen>
        <Card><Text style={{ color: palette.text }}>This testimonial no longer exists.</Text></Card>
      </Screen>
    )
  }
  const patch = (part: Partial<Testimonial>) =>
    update((draft) => ({
      ...draft,
      testimonials: draft.testimonials.map((t) =>
        t.id === id ? { ...t, ...part } : t,
      ),
    }))

  return (
    <Screen>
      <Card title="Testimonial">
        <Thumb src={item.avatar} height={96} />
        <Field label="Quote" value={item.quote} onChangeText={(v) => patch({ quote: v })} multiline />
        <Field label="Name" value={item.name} onChangeText={(v) => patch({ name: v })} autoCapitalize="words" />
        <Field label="Role" value={item.role} onChangeText={(v) => patch({ role: v })} />
        <Field label="Company" value={item.company} onChangeText={(v) => patch({ company: v })} />
        <Field label="Avatar (path or URL)" value={item.avatar} onChangeText={(v) => patch({ avatar: v })} placeholder="/images/avatars/name.jpg" />
        <RatingPicker value={item.rating} onChange={(rating) => patch({ rating })} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label={item.company || 'No company'} />
        </View>
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  rowTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: '800' },
})
