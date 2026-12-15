import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useI18n } from '../i18n'
import meta from './meta.json'

type Entry = { title: string; description: string }
type Route = { index: boolean; alternates?: boolean; en: Entry; ar: Entry }
const ROUTES = meta.routes as Record<string, Route>

/** Canonical origin. Set VITE_SITE_URL when the site moves to a custom domain; nothing else needs editing. */
export const SITE_ORIGIN = ((import.meta.env.VITE_SITE_URL as string | undefined) || meta.defaultOrigin).replace(/\/+$/, '')

const INDEX_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el) }
  el.setAttribute('content', content)
}

function setCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!href) { el?.remove(); return }
  if (!el) { el = document.createElement('link'); el.rel = 'canonical'; document.head.appendChild(el) }
  el.href = href
}

function setAlternates(on: boolean) {
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((n) => n.remove())
  if (!on) return
  const add = (hreflang: string, path: string) => {
    const l = document.createElement('link')
    l.rel = 'alternate'; l.hreflang = hreflang; l.href = SITE_ORIGIN + path
    document.head.appendChild(l)
  }
  add('en', '/'); add('ar', '/ar'); add('x-default', '/')
}

/**
 * Keeps <title>, description, canonical, robots, Open Graph and Twitter tags in sync with the current route and language.
 * Public pages are indexable; everything else (the signed-in app, auth callbacks, 404s) is `noindex`.
 * The same data (src/seo/meta.json) is used by scripts/seo-postbuild.mjs to bake these tags into the static HTML,
 * so crawlers that do not run JavaScript see the right tags too.
 */
export function RouteSeo() {
  const { pathname } = useLocation()
  const { lang } = useI18n()

  useEffect(() => {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
    const route = ROUTES[path]
    // "/" is always English and "/ar" always Arabic, so each URL has one stable language for search engines.
    const l = path === '/' ? 'en' : path === '/ar' ? 'ar' : lang
    const e = route ? route[l] : { title: meta.siteName, description: '' }
    const robots = route?.index ? INDEX_ROBOTS : 'noindex, nofollow'
    const url = route ? SITE_ORIGIN + (path === '/' ? '/' : path) : null

    document.title = e.title
    if (e.description) setMeta('name', 'description', e.description)
    setMeta('name', 'robots', robots)
    setCanonical(url)
    setAlternates(!!route?.alternates)
    if (url) {
      setMeta('property', 'og:url', url)
      setMeta('property', 'og:title', e.title)
      setMeta('property', 'og:description', e.description)
      setMeta('property', 'og:locale', l === 'ar' ? 'ar_AR' : 'en_US')
      setMeta('name', 'twitter:title', e.title)
      setMeta('name', 'twitter:description', e.description)
    }
  }, [pathname, lang])

  return null
}
