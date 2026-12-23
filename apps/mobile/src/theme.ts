/** Glass-style palette derived from the content accent hue. */

export interface Palette {
  dark: boolean
  bg: string
  /** Translucent "glass" card surface. */
  surface: string
  surfaceStrong: string
  border: string
  text: string
  muted: string
  faint: string
  accent: string
  accentSoft: string
  onAccent: string
  danger: string
  dangerSoft: string
  success: string
  successSoft: string
  warning: string
  warningSoft: string
  inputBg: string
}

export function makePalette(dark: boolean, accentHue: number): Palette {
  const hue = ((accentHue % 360) + 360) % 360
  if (dark) {
    return {
      dark,
      bg: `hsl(${hue}, 38%, 7%)`,
      surface: 'rgba(255,255,255,0.06)',
      surfaceStrong: 'rgba(255,255,255,0.10)',
      border: 'rgba(255,255,255,0.14)',
      text: '#f4f4f8',
      muted: 'rgba(244,244,248,0.68)',
      faint: 'rgba(244,244,248,0.42)',
      accent: `hsl(${hue}, 85%, 72%)`,
      accentSoft: `hsla(${hue}, 85%, 65%, 0.18)`,
      onAccent: `hsl(${hue}, 60%, 12%)`,
      danger: '#ff8a8a',
      dangerSoft: 'rgba(255,90,90,0.14)',
      success: '#7ee2a8',
      successSoft: 'rgba(60,200,120,0.14)',
      warning: '#ffd479',
      warningSoft: 'rgba(255,190,60,0.14)',
      inputBg: 'rgba(0,0,0,0.28)',
    }
  }
  return {
    dark,
    bg: `hsl(${hue}, 45%, 96%)`,
    surface: 'rgba(255,255,255,0.62)',
    surfaceStrong: 'rgba(255,255,255,0.85)',
    border: `hsla(${hue}, 30%, 30%, 0.16)`,
    text: '#17171f',
    muted: 'rgba(23,23,31,0.66)',
    faint: 'rgba(23,23,31,0.42)',
    accent: `hsl(${hue}, 72%, 46%)`,
    accentSoft: `hsla(${hue}, 80%, 55%, 0.14)`,
    onAccent: '#ffffff',
    danger: '#c62828',
    dangerSoft: 'rgba(198,40,40,0.10)',
    success: '#1b7a43',
    successSoft: 'rgba(27,122,67,0.10)',
    warning: '#9a6a00',
    warningSoft: 'rgba(255,170,0,0.14)',
    inputBg: 'rgba(255,255,255,0.75)',
  }
}
