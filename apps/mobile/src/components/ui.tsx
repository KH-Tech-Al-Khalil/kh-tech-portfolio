/** Reusable glass-style form components shared by every editor screen. */
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native'
import type { SocialLinks } from '@kh-tech/shared'
import { resolveImageUri } from '../lib/images'
import { useStore } from '../store'

/** Scrollable, keyboard-aware screen body. */
export function Screen({ children }: { children: ReactNode }) {
  const { palette } = useStore()
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: palette.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.screenContent}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

export function Card({
  title,
  children,
}: {
  title?: string
  children: ReactNode
}) {
  const { palette } = useStore()
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      {title ? (
        <Text style={[styles.cardTitle, { color: palette.text }]}>{title}</Text>
      ) : null}
      {children}
    </View>
  )
}

export function Label({ children }: { children: ReactNode }) {
  const { palette } = useStore()
  return <Text style={[styles.label, { color: palette.muted }]}>{children}</Text>
}

export function Hint({ children }: { children: ReactNode }) {
  const { palette } = useStore()
  return <Text style={[styles.hint, { color: palette.faint }]}>{children}</Text>
}

interface FieldProps {
  label: string
  value: string
  onChangeText: (value: string) => void
  placeholder?: string
  multiline?: boolean
  keyboardType?: KeyboardTypeOptions
  autoCapitalize?: 'none' | 'sentences' | 'words'
  secureTextEntry?: boolean
  hint?: string
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  autoCapitalize,
  secureTextEntry,
  hint,
}: FieldProps) {
  const { palette } = useStore()
  return (
    <View style={styles.fieldWrap}>
      <Label>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? label}
        placeholderTextColor={palette.faint}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? (multiline ? 'sentences' : 'none')}
        autoCorrect={false}
        secureTextEntry={secureTextEntry}
        style={[
          styles.input,
          multiline ? styles.inputMultiline : null,
          {
            backgroundColor: palette.inputBg,
            borderColor: palette.border,
            color: palette.text,
          },
        ]}
      />
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  )
}

export function Btn({
  title,
  onPress,
  kind = 'ghost',
  disabled,
  busy,
}: {
  title: string
  onPress: () => void
  kind?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  busy?: boolean
}) {
  const { palette } = useStore()
  const isDisabled = Boolean(disabled || busy)
  const backgroundColor =
    kind === 'primary'
      ? palette.accent
      : kind === 'danger'
        ? palette.dangerSoft
        : palette.surfaceStrong
  const color =
    kind === 'primary'
      ? palette.onAccent
      : kind === 'danger'
        ? palette.danger
        : palette.text
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor,
          borderColor: palette.border,
          opacity: isDisabled ? 0.45 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <Text style={[styles.btnText, { color }]}>{title}</Text>
      )}
    </Pressable>
  )
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string
  selected?: boolean
  onPress?: () => void
}) {
  const { palette } = useStore()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? palette.accentSoft : palette.surface,
          borderColor: selected ? palette.accent : palette.border,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? palette.accent : palette.muted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  const { palette } = useStore()
  return (
    <View style={styles.fieldWrap}>
      <Label>{label}</Label>
      <View
        style={[
          styles.segmented,
          { backgroundColor: palette.inputBg, borderColor: palette.border },
        ]}
      >
        {options.map((option) => {
          const selected = option.value === value
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              style={[
                styles.segment,
                selected ? { backgroundColor: palette.accentSoft } : null,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: selected ? palette.accent : palette.muted },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function SwitchRow({
  label,
  value,
  onChange,
  hint,
}: {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  hint?: string
}) {
  const { palette } = useStore()
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.switchLabel, { color: palette.text }]}>{label}</Text>
        {hint ? <Hint>{hint}</Hint> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: palette.border, true: palette.accent }}
        thumbColor={palette.surfaceStrong}
      />
    </View>
  )
}

/** Editor for a string[] with add / remove / reorder. */
export function ListEditor({
  label,
  items,
  onChange,
  placeholder,
}: {
  label: string
  items: string[]
  onChange: (items: string[]) => void
  placeholder?: string
}) {
  const { palette } = useStore()
  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= items.length) return
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }
  return (
    <View style={styles.fieldWrap}>
      <Label>{label}</Label>
      {items.map((item, index) => (
        <View key={index} style={styles.listRow}>
          <TextInput
            value={item}
            onChangeText={(value) => {
              const next = [...items]
              next[index] = value
              onChange(next)
            }}
            placeholder={placeholder ?? label}
            placeholderTextColor={palette.faint}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              styles.listInput,
              {
                backgroundColor: palette.inputBg,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />
          <SmallBtn title="↑" onPress={() => move(index, -1)} />
          <SmallBtn title="↓" onPress={() => move(index, 1)} />
          <SmallBtn
            title="✕"
            danger
            onPress={() => onChange(items.filter((_, i) => i !== index))}
          />
        </View>
      ))}
      <Btn title={`+ Add ${label.replace(/s$/, '').toLowerCase()}`} onPress={() => onChange([...items, ''])} />
    </View>
  )
}

export function SmallBtn({
  title,
  onPress,
  danger,
  disabled,
}: {
  title: string
  onPress: () => void
  danger?: boolean
  disabled?: boolean
}) {
  const { palette } = useStore()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [
        styles.smallBtn,
        {
          backgroundColor: danger ? palette.dangerSoft : palette.surfaceStrong,
          borderColor: palette.border,
          opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.smallBtnText,
          { color: danger ? palette.danger : palette.text },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  )
}

/** Editor for {value,label}[] — site stats and project metrics. */
export function PairListEditor({
  label,
  items,
  onChange,
  valuePlaceholder,
  labelPlaceholder,
}: {
  label: string
  items: { value: string; label: string }[]
  onChange: (items: { value: string; label: string }[]) => void
  valuePlaceholder?: string
  labelPlaceholder?: string
}) {
  const { palette } = useStore()
  const patch = (index: number, part: Partial<{ value: string; label: string }>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...part } : item)))
  const inputStyle = [
    styles.input,
    styles.listInput,
    {
      backgroundColor: palette.inputBg,
      borderColor: palette.border,
      color: palette.text,
    },
  ]
  return (
    <View style={styles.fieldWrap}>
      <Label>{label}</Label>
      {items.map((item, index) => (
        <View key={index} style={styles.listRow}>
          <TextInput
            value={item.value}
            onChangeText={(value) => patch(index, { value })}
            placeholder={valuePlaceholder ?? 'Value'}
            placeholderTextColor={palette.faint}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          <TextInput
            value={item.label}
            onChangeText={(value) => patch(index, { label: value })}
            placeholder={labelPlaceholder ?? 'Label'}
            placeholderTextColor={palette.faint}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          <SmallBtn
            title="✕"
            danger
            onPress={() => onChange(items.filter((_, i) => i !== index))}
          />
        </View>
      ))}
      <Btn
        title="+ Add row"
        onPress={() => onChange([...items, { value: '', label: '' }])}
      />
    </View>
  )
}

const SOCIAL_KEYS: { key: keyof SocialLinks; label: string }[] = [
  { key: 'linkedin', label: 'LinkedIn URL' },
  { key: 'github', label: 'GitHub URL' },
  { key: 'dribbble', label: 'Dribbble URL' },
  { key: 'behance', label: 'Behance URL' },
  { key: 'website', label: 'Website URL' },
  { key: 'x', label: 'X (Twitter) URL' },
  { key: 'instagram', label: 'Instagram URL' },
]

export function SocialsEditor({
  value,
  onChange,
}: {
  value: SocialLinks
  onChange: (value: SocialLinks) => void
}) {
  return (
    <View>
      {SOCIAL_KEYS.map(({ key, label }) => (
        <Field
          key={key}
          label={label}
          value={value[key] ?? ''}
          placeholder="https://…"
          keyboardType="url"
          onChangeText={(text) => {
            const next = { ...value }
            if (text.trim()) next[key] = text
            else delete next[key]
            onChange(next)
          }}
        />
      ))}
    </View>
  )
}

/** Numeric hue (0–360) input with a live swatch + preset chips. */
export function HueField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  const { palette } = useStore()
  const clamped = Math.min(360, Math.max(0, Math.round(value) || 0))
  return (
    <View style={styles.fieldWrap}>
      <Label>{label}</Label>
      <View style={styles.listRow}>
        <View
          style={[
            styles.swatch,
            {
              backgroundColor: `hsl(${clamped}, 80%, 60%)`,
              borderColor: palette.border,
            },
          ]}
        />
        <TextInput
          value={String(value)}
          onChangeText={(text) => {
            const parsed = parseInt(text.replace(/[^0-9]/g, ''), 10)
            onChange(Number.isNaN(parsed) ? 0 : Math.min(360, parsed))
          }}
          keyboardType="number-pad"
          placeholder="0–360"
          placeholderTextColor={palette.faint}
          style={[
            styles.input,
            styles.listInput,
            {
              backgroundColor: palette.inputBg,
              borderColor: palette.border,
              color: palette.text,
            },
          ]}
        />
      </View>
      <View style={styles.chipRow}>
        {[190, 220, 258, 290, 330, 20, 140].map((hue) => (
          <Chip
            key={hue}
            label={String(hue)}
            selected={clamped === hue}
            onPress={() => onChange(hue)}
          />
        ))}
      </View>
      <Hint>Hue 0–360. 258 is the KH-TECH violet; 190 is teal.</Hint>
    </View>
  )
}

/** 0–5 star rating picker (0 = no rating shown). */
export function RatingPicker({
  value,
  onChange,
}: {
  value: number
  onChange: (value: number) => void
}) {
  const { palette } = useStore()
  return (
    <View style={styles.fieldWrap}>
      <Label>Rating</Label>
      <View style={styles.chipRow}>
        {[0, 1, 2, 3, 4, 5].map((rating) => (
          <Chip
            key={rating}
            label={rating === 0 ? 'None' : `${'★'.repeat(rating)} ${rating}`}
            selected={value === rating}
            onPress={() => onChange(rating)}
          />
        ))}
      </View>
      <Text style={{ color: palette.faint, fontSize: 12 }}>
        {value === 0 ? 'No rating will be shown.' : `${value} of 5 stars.`}
      </Text>
    </View>
  )
}

/** Thumbnail preview for a stored image path/URL (empty = placeholder). */
export function Thumb({
  src,
  height = 120,
}: {
  src: string
  height?: number
}) {
  const { palette, settings } = useStore()
  const uri = resolveImageUri(src, settings)
  if (!uri) {
    return (
      <View
        style={[
          styles.thumbEmpty,
          {
            height,
            backgroundColor: palette.surfaceStrong,
            borderColor: palette.border,
          },
        ]}
      >
        <Text style={{ color: palette.faint, fontSize: 12 }}>No image</Text>
      </View>
    )
  }
  return (
    <Image
      source={{ uri }}
      style={[styles.thumb, { height, borderColor: palette.border }]}
      resizeMode="cover"
    />
  )
}

/** Up / down / duplicate / delete row used by every collection list. */
export function ItemActions({
  onUp,
  onDown,
  onDuplicate,
  onDelete,
  deleteLabel,
}: {
  onUp?: () => void
  onDown?: () => void
  onDuplicate?: () => void
  onDelete?: () => void
  deleteLabel: string
}) {
  return (
    <View style={styles.actionsRow}>
      {onUp ? <SmallBtn title="↑ Up" onPress={onUp} /> : null}
      {onDown ? <SmallBtn title="↓ Down" onPress={onDown} /> : null}
      {onDuplicate ? <SmallBtn title="Duplicate" onPress={onDuplicate} /> : null}
      {onDelete ? (
        <SmallBtn
          title="Delete"
          danger
          onPress={() =>
            Alert.alert('Delete?', `Delete ${deleteLabel}? This cannot be undone (until you discard changes).`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: onDelete },
            ])
          }
        />
      ) : null}
    </View>
  )
}

export function confirmAction(
  title: string,
  message: string,
  confirmText: string,
  onConfirm: () => void,
  destructive = false,
): void {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: confirmText,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ])
}

/** Move an item within an ordered collection and reindex `order`. */
export function moveItem<T extends { order: number }>(
  list: T[],
  index: number,
  delta: number,
): T[] {
  const target = index + delta
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next.map((entry, i) => ({ ...entry, order: i }))
}

const styles = StyleSheet.create({
  screenContent: { padding: 16, paddingBottom: 48, gap: 14 },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 4 },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.6 },
  hint: { fontSize: 12, marginTop: 6, lineHeight: 16 },
  fieldWrap: { marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputMultiline: { minHeight: 84, textAlignVertical: 'top' },
  btn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  btnText: { fontSize: 15, fontWeight: '600' },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4 },
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segment: {
    flex: 1,
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: 'center',
  },
  segmentText: { fontSize: 13, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  switchLabel: { fontSize: 15, fontWeight: '600' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  listInput: { flex: 1 },
  smallBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  smallBtnText: { fontSize: 13, fontWeight: '600' },
  swatch: { width: 44, height: 44, borderRadius: 12, borderWidth: 1 },
  thumb: { width: '100%', borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  thumbEmpty: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
})
