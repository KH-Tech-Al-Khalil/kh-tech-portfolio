import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

/*
 * Inject content-driven head tags at build/dev time.
 *
 * Crawlers and social scrapers don't run JS, and the pre-paint theme script
 * runs before the app bundle, so the SEO meta tags, favicon and theme
 * defaults (defaultMode + accentHue) must come from src/data/content.json
 * when index.html is transformed — otherwise dashboard edits to those fields
 * would never reach the static HTML. The file is re-read on every transform
 * so `vite dev` picks up dashboard-published content after a reload.
 */
interface ContentHead {
  brand: string
  logo: string
  title: string
  description: string
  ogImage: string
  keywords: string[]
  defaultMode: 'dark' | 'light' | 'system'
  accentHue: number
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function readContentHead(): ContentHead {
  const fallback: ContentHead = {
    brand: 'KH-TECH',
    logo: '',
    title: 'KH-TECH',
    description: '',
    ogImage: '',
    keywords: [],
    defaultMode: 'dark',
    accentHue: 258,
  }
  try {
    const raw = JSON.parse(
      readFileSync(fileURLToPath(new URL('./src/data/content.json', import.meta.url)), 'utf8'),
    ) as Record<string, Record<string, unknown>>
    const site = raw.site ?? {}
    const seo = raw.seo ?? {}
    const theme = raw.theme ?? {}
    const brandName = str(site.brandName) || 'KH'
    const brandSuffix = str(site.brandSuffix)
    const hue = typeof theme.accentHue === 'number' && Number.isFinite(theme.accentHue)
      ? Math.min(360, Math.max(0, theme.accentHue))
      : fallback.accentHue
    return {
      brand: brandSuffix ? `${brandName}-${brandSuffix}` : brandName,
      logo: str(site.logo),
      title: str(seo.title) || fallback.title,
      description: str(seo.description),
      ogImage: str(seo.ogImage),
      keywords: Array.isArray(seo.keywords)
        ? seo.keywords.filter((k): k is string => typeof k === 'string')
        : [],
      defaultMode: (['dark', 'light', 'system'] as const).includes(
        theme.defaultMode as ContentHead['defaultMode'],
      )
        ? (theme.defaultMode as ContentHead['defaultMode'])
        : fallback.defaultMode,
      accentHue: hue,
    }
  } catch {
    return fallback
  }
}

function contentHeadPlugin(): Plugin {
  let base = '/'
  /** Resolve a content image path against the deploy base (and site origin if known). */
  const asset = (src: string, absolute = false): string => {
    if (!src) return ''
    if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:')) return src
    const path = `${base.replace(/\/?$/, '/')}${src.replace(/^\//, '')}`
    // og:image should be absolute; VITE_SITE_URL (e.g. https://owner.github.io)
    // provides the origin when the deploy pipeline sets it.
    const origin = (process.env.VITE_SITE_URL || '').replace(/\/$/, '')
    return absolute && origin ? `${origin}${path}` : path
  }
  const meta = (attrs: Record<string, string>): HtmlTagDescriptor => ({
    tag: 'meta',
    attrs,
    injectTo: 'head',
  })

  return {
    name: 'kh-tech-content-head',
    configResolved(config) {
      base = config.base || '/'
    },
    transformIndexHtml(html) {
      const c = readContentHead()
      const ogImage = asset(c.ogImage, true)
      // Favicon follows the dashboard-managed logo; fall back to the bundled icon.
      const favicon = c.logo ? asset(c.logo) : asset('/favicon.png')
      const faviconType = /\.svg($|\?)/i.test(favicon)
        ? 'image/svg+xml'
        : /\.jpe?g($|\?)/i.test(favicon)
          ? 'image/jpeg'
          : 'image/png'

      const tags: HtmlTagDescriptor[] = [
        { tag: 'title', children: c.title, injectTo: 'head' },
        meta({ name: 'description', content: c.description }),
        ...(c.keywords.length
          ? [meta({ name: 'keywords', content: c.keywords.join(', ') })]
          : []),
        meta({ property: 'og:type', content: 'website' }),
        meta({ property: 'og:site_name', content: c.brand }),
        meta({ property: 'og:title', content: c.title }),
        meta({ property: 'og:description', content: c.description }),
        ...(ogImage ? [meta({ property: 'og:image', content: ogImage })] : []),
        meta({ name: 'twitter:card', content: 'summary_large_image' }),
        meta({ name: 'twitter:title', content: c.title }),
        meta({ name: 'twitter:description', content: c.description }),
        ...(ogImage ? [meta({ name: 'twitter:image', content: ogImage })] : []),
        {
          tag: 'link',
          attrs: { rel: 'icon', type: faviconType, href: favicon },
          injectTo: 'head',
        },
        {
          tag: 'link',
          attrs: { rel: 'apple-touch-icon', href: asset('/apple-touch-icon.png') },
          injectTo: 'head',
        },
      ]

      const out = html
        // Correct first paint even before the inline script runs (and if JS
        // is off): only a dark default gets the class; light/system start
        // light and the script resolves 'system' synchronously pre-paint.
        .replace(
          /<html([^>]*)>/,
          c.defaultMode === 'dark' ? '<html lang="en" class="dark">' : '<html lang="en">',
        )
        .replaceAll('__KH_DEFAULT_MODE__', c.defaultMode)
        .replaceAll('__KH_ACCENT_HUE__', String(c.accentHue))
      return { html: out, tags }
    },
  }
}

// Base is '/' locally; the deploy workflow sets VITE_BASE from the
// repository name (/<repo>/, or / for a <user>.github.io repo).
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [vue(), tailwindcss(), contentHeadPlugin()],
  resolve: {
    alias: {
      '@kh-tech/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
