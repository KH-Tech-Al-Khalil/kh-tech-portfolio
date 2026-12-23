/**
 * Projects: searchable/filterable list + full case-study editor with a
 * gallery manager (add by URL, pick from library and upload to the repo,
 * reorder, alt/caption, set-as-cover).
 */
import { useMemo, useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  byOrder,
  cloneContent,
  emptyGalleryImage,
  emptyProject,
  reindex,
  slugify,
  uid,
  type GalleryImage,
  type Project,
  type ProjectCategory,
  type ProjectPlatform,
} from '@kh-tech/shared'
import {
  Btn,
  Card,
  Chip,
  Field,
  Hint,
  ItemActions,
  Label,
  ListEditor,
  PairListEditor,
  Screen,
  SegmentedControl,
  SmallBtn,
  SwitchRow,
  Thumb,
  confirmAction,
  moveItem,
} from '../components/ui'
import { uploadImage } from '../lib/github'
import { pickImages } from '../lib/images'
import type { Nav } from '../nav'
import { useStore } from '../store'

const CATEGORIES: { value: ProjectCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'uiux', label: 'UI/UX' },
  { value: 'frontend', label: 'Front-end' },
  { value: 'product', label: 'Product' },
]

export function ProjectsScreen({ nav }: { nav: Nav }) {
  const { content, update, palette } = useStore()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<ProjectCategory | 'all'>('all')
  const [featuredOnly, setFeaturedOnly] = useState(false)

  const projects = byOrder(content.projects)
  const setProjects = (next: Project[]) =>
    update((draft) => ({ ...draft, projects: reindex(next) }))

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return projects.filter((project) => {
      if (category !== 'all' && project.category !== category) return false
      if (featuredOnly && !project.featured) return false
      if (!q) return true
      return [project.title, project.client, project.slug, ...project.tags]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [projects, query, category, featuredOnly])

  return (
    <Screen>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search title, client, slug, tag…"
        placeholderTextColor={palette.faint}
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          styles.search,
          {
            backgroundColor: palette.inputBg,
            borderColor: palette.border,
            color: palette.text,
          },
        ]}
      />
      <View style={styles.chipRow}>
        {CATEGORIES.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={category === option.value}
            onPress={() => setCategory(option.value)}
          />
        ))}
        <Chip
          label="★ Featured"
          selected={featuredOnly}
          onPress={() => setFeaturedOnly((v) => !v)}
        />
      </View>
      <Btn
        title="+ Add project"
        kind="primary"
        onPress={() => {
          const created = emptyProject(projects.length)
          setProjects([...projects, created])
          nav.push({ name: 'project', id: created.id })
        }}
      />
      <Hint>{`${visible.length} of ${projects.length} projects shown. Order here is the order on the site.`}</Hint>

      {visible.map((project) => {
        const index = projects.findIndex((p) => p.id === project.id)
        return (
          <Card key={project.id}>
            <Thumb src={project.cover} height={140} />
            <Text style={[styles.rowTitle, { color: palette.text }]}>
              {project.featured ? '★ ' : ''}
              {project.title || '(untitled project)'}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 13 }}>
              {project.category} · {project.platform} · {project.year}
              {project.client ? ` · ${project.client}` : ''} ·{' '}
              {project.gallery.length} gallery image
              {project.gallery.length === 1 ? '' : 's'}
            </Text>
            <Btn
              title="Edit project ›"
              onPress={() => nav.push({ name: 'project', id: project.id })}
            />
            <ItemActions
              deleteLabel={`project "${project.title || 'untitled'}"`}
              onUp={() => setProjects(moveItem(projects, index, -1))}
              onDown={() => setProjects(moveItem(projects, index, 1))}
              onDuplicate={() =>
                setProjects([
                  ...projects.slice(0, index + 1),
                  {
                    ...cloneContent(project),
                    id: uid('proj'),
                    slug: `${project.slug}-copy`,
                    title: `${project.title} (copy)`,
                    gallery: project.gallery.map((img) => ({
                      ...img,
                      id: uid('img'),
                    })),
                  },
                  ...projects.slice(index + 1),
                ])
              }
              onDelete={() =>
                setProjects(projects.filter((p) => p.id !== project.id))
              }
            />
          </Card>
        )
      })}
      {visible.length === 0 ? (
        <Hint>No projects match — clear the search/filter or add a project.</Hint>
      ) : null}
    </Screen>
  )
}

/* ------------------------------------------------------------- editor */

export function ProjectEditorScreen({ id }: { id: string }) {
  const { content, update, palette, token, settings } = useStore()
  const [busy, setBusy] = useState<string | null>(null)
  const [newGallerySrc, setNewGallerySrc] = useState('')
  const project = content.projects.find((p) => p.id === id)

  if (!project) {
    return (
      <Screen>
        <Card>
          <Text style={{ color: palette.text }}>This project no longer exists.</Text>
        </Card>
      </Screen>
    )
  }

  const patch = (part: Partial<Project>) =>
    update((draft) => ({
      ...draft,
      projects: draft.projects.map((p) =>
        p.id === id ? { ...p, ...part } : p,
      ),
    }))

  const patchGallery = (gallery: GalleryImage[]) => patch({ gallery })

  const requireToken = (): boolean => {
    if (token) return true
    Alert.alert(
      'GitHub token needed',
      'Save a GitHub PAT on the Publish tab first — uploads are committed straight to the repository.',
    )
    return false
  }

  const uploadPicked = async (
    multiple: boolean,
  ): Promise<string[]> => {
    if (!requireToken()) return []
    const picked = await pickImages(multiple)
    if (picked.length === 0) return []
    setBusy('Uploading image(s) to GitHub…')
    try {
      const paths: string[] = []
      for (const image of picked) {
        paths.push(
          await uploadImage(token, settings, image.uri, 'projects', image.fileName),
        )
      }
      return paths
    } catch (error) {
      Alert.alert(
        'Upload failed',
        error instanceof Error ? error.message : 'Unknown error.',
      )
      return []
    } finally {
      setBusy(null)
    }
  }

  const pickCover = async () => {
    const [path] = await uploadPicked(false)
    if (path) {
      patch({
        cover: path,
        coverAlt: project.coverAlt || `${project.title || 'Project'} cover`,
      })
    }
  }

  const pickGalleryImages = async () => {
    const paths = await uploadPicked(true)
    if (paths.length > 0) {
      patchGallery([
        ...project.gallery,
        ...paths.map((src, i) => ({
          ...emptyGalleryImage(src),
          alt: `${project.title || 'Project'} screenshot ${project.gallery.length + i + 1}`,
        })),
      ])
    }
  }

  const moveGallery = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= project.gallery.length) return
    const next = [...project.gallery]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    patchGallery(next)
  }

  return (
    <Screen>
      {busy ? (
        <Card>
          <Text style={{ color: palette.accent, fontWeight: '600' }}>{busy}</Text>
        </Card>
      ) : null}

      <Card title="Basics">
        <Field
          label="Title"
          value={project.title}
          autoCapitalize="sentences"
          onChangeText={(title) => {
            // Keep the slug in sync until it is edited manually.
            const autoSlug =
              !project.slug || project.slug === slugify(project.title)
            patch(autoSlug ? { title, slug: slugify(title) } : { title })
          }}
        />
        <Field
          label="Slug"
          value={project.slug}
          onChangeText={(slug) => patch({ slug: slugify(slug) })}
          placeholder="my-project"
          hint="Used in the project URL. Must be unique."
        />
        <Field label="Client" value={project.client} onChangeText={(v) => patch({ client: v })} />
        <Field label="Year" value={project.year} onChangeText={(v) => patch({ year: v })} keyboardType="number-pad" placeholder="2026" />
        <SegmentedControl<ProjectCategory>
          label="Category"
          value={project.category}
          options={[
            { value: 'uiux', label: 'UI/UX' },
            { value: 'frontend', label: 'Front-end' },
            { value: 'product', label: 'Product' },
          ]}
          onChange={(category) => patch({ category })}
        />
        <SegmentedControl<ProjectPlatform>
          label="Platform"
          value={project.platform}
          options={[
            { value: 'vue', label: 'Vue' },
            { value: 'react', label: 'React' },
            { value: 'react-native', label: 'RN' },
            { value: 'uiux', label: 'UI/UX' },
            { value: 'other', label: 'Other' },
          ]}
          onChange={(platform) => patch({ platform })}
        />
        <Field label="Summary (card one-liner)" value={project.summary} onChangeText={(v) => patch({ summary: v })} multiline />
        <SwitchRow
          label="Featured on home page"
          value={project.featured}
          onChange={(featured) => patch({ featured })}
        />
        <Field label="Live URL" value={project.liveUrl ?? ''} onChangeText={(v) => patch({ liveUrl: v })} keyboardType="url" placeholder="https://…" />
        <Field label="Repository URL" value={project.repoUrl ?? ''} onChangeText={(v) => patch({ repoUrl: v })} keyboardType="url" placeholder="https://github.com/…" />
      </Card>

      <Card title="Cover image">
        <Thumb src={project.cover} height={180} />
        <Field
          label="Cover path or URL"
          value={project.cover}
          onChangeText={(v) => patch({ cover: v })}
          placeholder="/images/projects/my-project-cover.jpg"
        />
        <Field label="Cover alt text" value={project.coverAlt} onChangeText={(v) => patch({ coverAlt: v })} />
        <Btn
          title="Pick cover from library & upload"
          onPress={() => void pickCover()}
          busy={busy !== null}
        />
        <Hint>
          Uploads commit the image to {settings.imagesDir}/projects/ in{' '}
          {settings.owner}/{settings.repo} and fill in the /images/… path.
        </Hint>
      </Card>

      <Card title={`Gallery (${project.gallery.length})`}>
        {project.gallery.map((image, index) => (
          <View
            key={image.id}
            style={[
              styles.galleryItem,
              { borderColor: palette.border, backgroundColor: palette.surface },
            ]}
          >
            <Thumb src={image.src} height={150} />
            <Field
              label={`Image ${index + 1} — path or URL`}
              value={image.src}
              onChangeText={(src) =>
                patchGallery(
                  project.gallery.map((img) =>
                    img.id === image.id ? { ...img, src } : img,
                  ),
                )
              }
              placeholder="/images/projects/shot-1.jpg"
            />
            <Field
              label="Alt text"
              value={image.alt}
              onChangeText={(alt) =>
                patchGallery(
                  project.gallery.map((img) =>
                    img.id === image.id ? { ...img, alt } : img,
                  ),
                )
              }
            />
            <Field
              label="Caption"
              value={image.caption ?? ''}
              onChangeText={(caption) =>
                patchGallery(
                  project.gallery.map((img) =>
                    img.id === image.id ? { ...img, caption } : img,
                  ),
                )
              }
            />
            <View style={styles.galleryActions}>
              <SmallBtn title="↑" onPress={() => moveGallery(index, -1)} />
              <SmallBtn title="↓" onPress={() => moveGallery(index, 1)} />
              <SmallBtn
                title="Set as cover"
                onPress={() =>
                  patch({
                    cover: image.src,
                    coverAlt: image.alt || project.coverAlt,
                  })
                }
              />
              <SmallBtn
                title="Remove"
                danger
                onPress={() =>
                  confirmAction(
                    'Remove image?',
                    'Remove this image from the gallery? The file stays in the repo.',
                    'Remove',
                    () =>
                      patchGallery(
                        project.gallery.filter((img) => img.id !== image.id),
                      ),
                    true,
                  )
                }
              />
            </View>
          </View>
        ))}

        <Label>Add by path or URL</Label>
        <Field
          label="Image path / URL"
          value={newGallerySrc}
          onChangeText={setNewGallerySrc}
          placeholder="/images/projects/shot-1.jpg or https://…"
        />
        <Btn
          title="+ Add to gallery"
          disabled={!newGallerySrc.trim()}
          onPress={() => {
            patchGallery([
              ...project.gallery,
              {
                ...emptyGalleryImage(newGallerySrc.trim()),
                alt: `${project.title || 'Project'} screenshot ${project.gallery.length + 1}`,
              },
            ])
            setNewGallerySrc('')
          }}
        />
        <Btn
          title="Pick image(s) from library & upload"
          kind="primary"
          onPress={() => void pickGalleryImages()}
          busy={busy !== null}
        />
      </Card>

      <Card title="Tags & lists">
        <ListEditor label="Tags" items={project.tags} onChange={(tags) => patch({ tags })} placeholder="Dashboard" />
        <ListEditor label="Services" items={project.services} onChange={(services) => patch({ services })} placeholder="UI/UX Design" />
        <ListEditor label="Stack" items={project.stack} onChange={(stack) => patch({ stack })} placeholder="Vue 3" />
        <ListEditor label="Deliverables" items={project.deliverables} onChange={(deliverables) => patch({ deliverables })} placeholder="Design system" />
      </Card>

      <Card title="Case study">
        <Field label="Challenge" value={project.challenge} onChangeText={(v) => patch({ challenge: v })} multiline />
        <Field label="Approach" value={project.approach} onChangeText={(v) => patch({ approach: v })} multiline />
        <Field label="Outcome" value={project.outcome} onChangeText={(v) => patch({ outcome: v })} multiline />
        <PairListEditor
          label="Metrics"
          items={project.metrics}
          onChange={(metrics) => patch({ metrics })}
          valuePlaceholder="40%"
          labelPlaceholder="Faster checkout"
        />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  search: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowTitle: { fontSize: 17, fontWeight: '700', marginBottom: 2 },
  galleryItem: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  galleryActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
