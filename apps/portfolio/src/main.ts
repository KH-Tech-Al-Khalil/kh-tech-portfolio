import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { assetUrl, brand, content } from './lib/content'
import { initTheme } from './lib/theme'
import './style.css'

initTheme()

// Runtime SEO from content.seo (static tags in index.html cover first paint / crawlers)
document.title = content.seo.title
const setMeta = (selector: string, value: string) =>
  document.querySelector(selector)?.setAttribute('content', value)
setMeta('meta[name="description"]', content.seo.description)
setMeta('meta[name="keywords"]', content.seo.keywords.join(', '))
setMeta('meta[property="og:title"]', content.seo.title)
setMeta('meta[property="og:description"]', content.seo.description)
setMeta('meta[property="og:site_name"]', brand)
// og:image must be absolute for scrapers; resolve against the live origin.
const ogImage = content.seo.ogImage
  ? new URL(assetUrl(content.seo.ogImage), window.location.origin).href
  : ''
setMeta('meta[property="og:image"]', ogImage)
setMeta('meta[name="twitter:title"]', content.seo.title)
setMeta('meta[name="twitter:description"]', content.seo.description)
setMeta('meta[name="twitter:image"]', ogImage)

createApp(App).use(router).mount('#app')
