// Runs after `vite build`. Turns the single SPA shell (dist/index.html) into one static HTML file per public route
// (dist/ar/index.html, dist/signup/index.html, ...) with the right <title>, description, canonical, robots, hreflang,
// Open Graph tags, JSON-LD and crawler-readable fallback text, then builds everything search and AI engines read:
//   • the public pages (scripts/seo-learn.mjs): /learn lessons, /tour, /film, /about, in English and Arabic
//   • sitemap.xml (an index) → sitemap-pages.xml · sitemap-images.xml · sitemap-video.xml
//   • robots.txt with explicit rules for search and AI crawlers
//   • llms.txt, llms-full.txt, /.well-known/ai.txt, /ai/*.json (scripts/lib/ai-files.mjs)
// Vercel serves real files before applying the SPA rewrite, so crawlers get correct HTML even without running JavaScript.
//
// Custom domain later? Build with SITE_URL=https://your-domain.com (Vercel → Environment Variables) and every URL below follows.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { buildAiFiles } from './lib/ai-files.mjs'
import { cardFile, RATIOS } from './lib/cards.mjs'
import { loadMedia } from './lib/media.mjs'
import { developer, developerNodes, ids, imageObject, videoObject } from './lib/schema.mjs'
import { buildPublicPages, fallbackMain } from './seo-learn.mjs'

const dist = path.resolve('dist')
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const meta = readJson('src/seo/meta.json')
const ORIGIN = (process.env.SITE_URL || process.env.VITE_SITE_URL || meta.defaultOrigin).replace(/\/+$/, '')
const OLD = meta.defaultOrigin
const shell = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
const write = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body) }

const FALLBACK = { en: fallbackMain('en', meta), ar: fallbackMain('ar', meta) }
const media = loadMedia(ORIGIN, readJson)

// The hand-written brand graph in the shell (organization, founder, website, app) stays the source of truth.
const ldMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(shell)
if (!ldMatch) throw new Error('seo-postbuild: JSON-LD block not found in dist/index.html')
const shellGraph = JSON.parse(ldMatch[1].split(OLD).join(ORIGIN))
const orgFull = shellGraph['@graph'].find((n) => n['@type'] === 'Organization')
// The founder is one Person node (src/seo/developer.json, in the page's language), not an inline copy on the organization.
const I = ids(ORIGIN)
orgFull.founder = { '@id': I.dev }
orgFull.parentOrganization = { '@id': I.company }
for (const n of shellGraph['@graph']) {
  if (n['@type'] === 'WebSite' || n['@type'] === 'WebApplication') n.author = { '@id': I.dev }
}

/** The home page graph: the shell's nodes plus the page, the film and the brand image. */
function homeGraph(lang) {
  const self = ORIGIN + (lang === 'ar' ? '/ar' : '/')
  const g = JSON.parse(JSON.stringify(shellGraph))
  const nodes = g['@graph']
  const org = nodes.find((n) => n['@type'] === 'Organization')
  const app = nodes.find((n) => n['@type'] === 'WebApplication')
  nodes.push(...developerNodes(ORIGIN, lang))
  org.image = [`${ORIGIN}/og-image.png`, ...Object.keys(RATIOS).map((r) => `${ORIGIN}${cardFile(lang, `home-${r}`)}`)]
  org.knowsAbout = ['Programming', 'Python', 'JavaScript', 'Computer science', 'Gamified learning', 'Arabic programming education']
  const film = videoObject(media.film, lang, ORIGIN, self)
  delete film.embedUrl
  const brand = imageObject({ url: media.brand.url, w: media.brand.w, h: media.brand.h, alt: media.brand.alt[lang], name: 'Forked Learn', type: media.brand.type, origin: ORIGIN })
  app.screenshot = ['landing-hero', 'dashboard', 'quest-map', 'code-lab'].map((id) => {
    const s = media.screenshots.find((m) => m.id === id && m.lang === (id === 'landing-hero' || id === 'dashboard' ? lang : 'en')) || media.screenshots.find((m) => m.id === id)
    return imageObject({ url: s.url, w: s.w, h: s.h, alt: s.alt[lang], caption: s.caption[lang], name: s.title[lang], thumb: s.thumbUrl, lang: s.lang, origin: ORIGIN })
  })
  app.video = { '@id': film['@id'] }
  const p = (path) => `${ORIGIN}${lang === 'ar' ? '/ar' : ''}${path}`
  nodes.push({
    '@type': 'WebPage', '@id': `${self}#webpage`, url: self, name: meta.routes[lang === 'ar' ? '/ar' : '/'][lang].title, description: meta.routes[lang === 'ar' ? '/ar' : '/'][lang].description,
    inLanguage: lang, isPartOf: { '@id': `${ORIGIN}/#website` }, about: { '@id': `${ORIGIN}/#organization` }, primaryImageOfPage: { '@id': `${brand['@id']}` },
    image: `${ORIGIN}/og-image.png`, video: { '@id': film['@id'] }, mainEntity: { '@id': `${ORIGIN}/#app` },
    significantLink: [p('/learn'), p('/tour'), p('/film'), p('/about')],
  }, brand, film)
  return g
}

function page(route, cfg, lang) {
  const e = cfg[lang]
  const url = ORIGIN + (route === '/' ? '/' : route)
  let h = shell
  const rep = (re, to) => { if (!re.test(h)) throw new Error(`seo-postbuild: pattern not found for ${route}: ${re}`); h = h.replace(re, () => to) }
  rep(/<html lang="en" dir="ltr"/, `<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`)
  rep(/<title>[\s\S]*?<\/title>/, `<title>${esc(e.title)}</title>`)
  rep(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(e.description)}" />`)
  rep(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${cfg.index ? INDEX : 'noindex, nofollow'}" />`)
  rep(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`)
  h = h.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>/g, '')
  if (cfg.alternates) {
    rep(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />
    <link rel="alternate" hreflang="en" href="${ORIGIN}/" />
    <link rel="alternate" hreflang="ar" href="${ORIGIN}/ar" />
    <link rel="alternate" hreflang="x-default" href="${ORIGIN}/" />
    <link rel="alternate" type="text/plain" href="${ORIGIN}/llms.txt" title="llms.txt" />`)
  }
  rep(/<meta name="author" content="[^"]*" \/>/, `<meta name="author" content="${esc(developer.name[lang])}" />
    <link rel="author" href="${ORIGIN}/about" />`)
  rep(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(e.title)}" />`)
  rep(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(e.description)}" />`)
  rep(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`)
  rep(/<meta property="og:locale" content="[^"]*" \/>/, `<meta property="og:locale" content="${lang === 'ar' ? 'ar_AR' : 'en_US'}" />`)
  rep(/<meta property="og:locale:alternate" content="[^"]*" \/>/, `<meta property="og:locale:alternate" content="${lang === 'ar' ? 'en_US' : 'ar_AR'}" />`)
  rep(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${esc(e.title)}" />`)
  rep(/<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${esc(e.description)}" />`)
  if (cfg.index) {
    const alt = esc(media.brand.alt[lang])
    const film = media.film
    rep(/<meta property="og:image:alt" content="[^"]*" \/>/, `<meta property="og:image:alt" content="${alt}" />
    <meta property="og:video" content="${film.urls.hd}" />
    <meta property="og:video:secure_url" content="${film.urls.hd}" />
    <meta property="og:video:type" content="video/mp4" />
    <meta property="og:video:width" content="${film.width}" />
    <meta property="og:video:height" content="${film.height}" />`)
    rep(/<meta name="twitter:image:alt" content="[^"]*" \/>/, `<meta name="twitter:image:alt" content="${alt}" />`)
  }
  if (route === '/' || route === '/ar') {
    rep(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(homeGraph(lang)).replace(/</g, '\\u003c')}</script>`)
  } else {
    // Inner pages keep the brand graph in the shell but should not claim to be the homepage entity.
    h = h.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
  }
  rep(/<main id="seo-fallback">[\s\S]*?<\/main>/, FALLBACK[lang])
  if (ORIGIN !== OLD) h = h.split(OLD).join(ORIGIN)
  return h
}

const outputs = []
for (const [route, cfg] of Object.entries(meta.routes)) {
  const lang = route === '/ar' ? 'ar' : 'en'
  write(route === '/' ? path.join(dist, 'index.html') : path.join(dist, route.slice(1), 'index.html'), page(route, cfg, lang))
  outputs.push(route)
}

// Public pages (/learn, /tour, /film, /about): static HTML built from the same JSON the app uses + src/seo/media.json.
const pub = buildPublicPages({ dist, origin: ORIGIN, meta, media, readJson, orgFull })

/* ───────────────────────── sitemaps ───────────────────────── */
// <lastmod> is the date a page's content last changed, not the build date: every page's built HTML (with the origin
// normalised) is hashed and compared with src/seo/lastmod.json. An unchanged hash keeps its date; a new or changed page gets
// today's date. Commit lastmod.json after a build so the dates survive a deploy from a clean checkout.
const LASTMOD_FILE = path.resolve('src/seo/lastmod.json')
const prevLastmod = fs.existsSync(LASTMOD_FILE) ? JSON.parse(fs.readFileSync(LASTMOD_FILE, 'utf8')) : {}
const today = process.env.SEO_TODAY || new Date().toISOString().slice(0, 10)
const lastmod = {}
const lastmodFor = (loc) => {
  const pathname = new URL(loc).pathname.replace(/\/$/, '')
  const html = fs.readFileSync(path.join(dist, pathname, 'index.html'), 'utf8').split(ORIGIN).join('https://origin.invalid')
  const hash = crypto.createHash('sha256').update(html).digest('hex').slice(0, 16)
  const key = pathname || '/'
  const prev = prevLastmod[key]
  lastmod[key] = prev && prev.hash === hash ? prev : { hash, lastmod: today }
  return lastmod[key].lastmod
}
const hreflang = (p) => `\n    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}${p === '/' ? '/' : p}" />\n    <xhtml:link rel="alternate" hreflang="ar" href="${ORIGIN}${p === '/' ? '/ar' : '/ar' + p}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${p === '/' ? '/' : p}" />`
const NS_PAGES = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"'
const NS_IMG = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'
const NS_VID = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"'
const xml = (ns, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset ${ns}>\n${body.join('\n')}\n</urlset>\n`

// Every indexable page, with its language twin.
const home = Object.entries(meta.routes).filter(([, c]) => c.index).map(([r, c]) => ({ loc: ORIGIN + (r === '/' ? '/' : r), p: r === '/ar' ? '/' : r, alternates: c.alternates, lang: r === '/ar' ? 'ar' : 'en', kind: 'home' }))
const all = [
  ...home,
  ...pub.pages.map((r) => ({ loc: r.url, p: r.p, alternates: true, lang: r.lang, kind: r.kind, images: r.images, video: r.video })),
]
for (const u of all) u.lastmod = lastmodFor(u.loc)
const newestLastmod = [...all.map((u) => u.lastmod)].sort().at(-1)
const pagesXml = xml(NS_PAGES, all.map((u) => `  <url>\n    <loc>${x(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>${u.alternates ? hreflang(u.p) : ''}\n  </url>`))
// Keep the file stable (sorted keys) and only rewrite it when something changed.
const lastmodJson = JSON.stringify(Object.fromEntries(Object.entries(lastmod).sort(([a], [b]) => a.localeCompare(b))), null, 2) + '\n'
if (!fs.existsSync(LASTMOD_FILE) || fs.readFileSync(LASTMOD_FILE, 'utf8') !== lastmodJson) fs.writeFileSync(LASTMOD_FILE, lastmodJson)

// Images: the brand image and the film thumbnail on the home pages, and each page's own preview image, screenshots and film stills.
const homeImages = (lang) => [
  { loc: media.brand.url, title: 'Forked Learn', caption: media.brand.alt[lang] },
  { loc: media.film.urls.poster, title: media.film.name[lang], caption: media.film.description[lang] },
]
const withImages = all.map((u) => ({ ...u, images: u.kind === 'home' ? homeImages(u.lang) : u.images })).filter((u) => u.images?.length)
const imagesXml = xml(NS_IMG, withImages.map((u) => `  <url>\n    <loc>${x(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n${[...new Map(u.images.map((i) => [i.loc, i])).values()].map((i) => `    <image:image>\n      <image:loc>${x(i.loc)}</image:loc>\n      <image:title>${x(i.title)}</image:title>\n      <image:caption>${x(i.caption)}</image:caption>\n    </image:image>`).join('\n')}\n  </url>`))

// Video: the brand film, listed on every page that plays it. The watch pages are /film and /ar/film.
const film = media.film
const tags = ['learn to code', 'Python', 'JavaScript', 'computer science', 'gamified learning', 'Forked Learn', 'برمجة', 'تعلم البرمجة']
const videoPages = all.filter((u) => u.kind === 'home' || u.kind === 'film')
const videoXml = xml(NS_VID, videoPages.map((u) => `  <url>
    <loc>${x(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <video:video>
      <video:thumbnail_loc>${x(film.urls.thumb)}</video:thumbnail_loc>
      <video:title>${x(film.name[u.lang])}</video:title>
      <video:description>${x(film.description[u.lang])}</video:description>
      <video:content_loc>${x(film.urls.hd)}</video:content_loc>
      <video:duration>${film.duration}</video:duration>
      <video:publication_date>${film.uploadDate}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:requires_subscription>no</video:requires_subscription>
      <video:live>no</video:live>
${tags.map((t) => `      <video:tag>${x(t)}</video:tag>`).join('\n')}
      <video:uploader info="${x(ORIGIN + '/about')}">Forked Learn</video:uploader>
    </video:video>
  </url>`))

const index = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['sitemap-pages.xml', 'sitemap-images.xml', 'sitemap-video.xml'].map((f) => `  <sitemap>\n    <loc>${ORIGIN}/${f}</loc>\n    <lastmod>${newestLastmod}</lastmod>\n  </sitemap>`).join('\n')}\n</sitemapindex>\n`
write(path.join(dist, 'sitemap.xml'), index)
write(path.join(dist, 'sitemap-pages.xml'), pagesXml)
write(path.join(dist, 'sitemap-images.xml'), imagesXml)
write(path.join(dist, 'sitemap-video.xml'), videoXml)

/* ───────────────────────── robots.txt ───────────────────────── */
// Search crawlers, AI search/answer bots and AI training bots are all welcome on the public pages (the platform is free and
// wants to be found and cited). The private signed-in areas stay closed. A bot that has its own group ignores the "*" group,
// so each group repeats the Disallow lines. To keep training bots out, move GPTBot, ClaudeBot, Google-Extended, CCBot,
// Bytespider, meta-externalagent and Applebot-Extended into their own group with "Disallow: /".
const PRIVATE = ['/app', '/app/', '/onboarding', '/auth/', '/reset-password', '/forgot-password']
const GROUPS = [
  ['Search engines', ['Googlebot', 'Googlebot-Image', 'Googlebot-Video', 'Bingbot', 'Applebot', 'DuckDuckBot', 'YandexBot']],
  ['AI search and answers: these power citations and links in AI products', ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'DuckAssistBot']],
  ['AI model training', ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'meta-externalagent', 'Bytespider', 'CCBot', 'AI2Bot']],
  ['Everyone else', ['*']],
]
const robots = [
  `# robots.txt for ${ORIGIN}`,
  '# Public pages, images and media are open to search engines and AI crawlers. Signed-in areas are private.',
  '',
  ...GROUPS.flatMap(([title, bots]) => [`# ${title}`, ...bots.map((b) => `User-agent: ${b}`), 'Allow: /', ...PRIVATE.map((p) => `Disallow: ${p}`), '']),
  `Sitemap: ${ORIGIN}/sitemap.xml`,
  `Sitemap: ${ORIGIN}/sitemap-pages.xml`,
  `Sitemap: ${ORIGIN}/sitemap-images.xml`,
  `Sitemap: ${ORIGIN}/sitemap-video.xml`,
  '',
].join('\n')
write(path.join(dist, 'robots.txt'), robots)

/* ───────────────────────── AI files ───────────────────────── */
const ai = buildAiFiles({ origin: ORIGIN, meta, media, lessons: pub.lessons, pages: pub.pages, orgFull, developer })
for (const [rel, body] of ai) write(path.join(dist, rel), body)

const nImg = withImages.reduce((a, u) => a + new Set(u.images.map((i) => i.loc)).size, 0)
console.log(`seo-postbuild: ${outputs.join(', ')} · ${pub.count} public pages (+${pub.markdown} .md) · sitemaps: ${all.length} urls, ${nImg} images, ${videoPages.length} video entries · ${ai.length} AI files · origin ${ORIGIN}`)
