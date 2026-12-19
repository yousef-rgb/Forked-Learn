/* Forked Learn service worker — app-shell caching, offline fallback.
   Bump VERSION to force every client to refresh its caches. */
const VERSION = 'v4'
const SHELL = `fl-shell-${VERSION}`
const RUNTIME = `fl-runtime-${VERSION}`
const PRECACHE = [
  '/',
  '/manifest.webmanifest',
  '/loader.css',
  '/theme-init.js',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/fonts/Array-Bold.woff2',
  '/fonts/Nippo-Variable.woff2',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, RUNTIME].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const STATIC_PATH = /^\/(assets|fonts|pixel|icons|brand|cert)\//

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // Supabase, PyPI, jsDelivr, Clarity... never touched
  if (url.pathname.startsWith('/media/') || req.headers.has('range')) return // big videos: let the network handle them

  // Public static pages (/learn, /tour, /film, /about and their /ar twins) are plain HTML, not the app shell: never intercept or cache them as '/'.
  if (/^\/(ar\/)?(learn|tour|film|about)(\/|$)/.test(url.pathname)) return

  if (url.pathname === '/preview-frame.html') return // the sandboxed preview frame: never cached as the app shell

  // Page navigations: network first, fall back to the cached app shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put('/', copy)) }
          return res
        })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    )
    return
  }

  // Static files: stale-while-revalidate.
  if (STATIC_PATH.test(url.pathname) || /\.(css|js|woff2|png|svg|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(RUNTIME).then((cache) =>
        cache.match(req).then((cached) => {
          const network = fetch(req)
            .then((res) => {
              // A missing hashed file can come back as index.html (SPA fallback): never cache that under a .js/.css URL.
              const type = res.headers.get('content-type') || ''
              if (res.ok && !type.includes('text/html')) cache.put(req, res.clone())
              return res
            })
            .catch(() => cached)
          return cached || network
        }),
      ),
    )
  }
})
