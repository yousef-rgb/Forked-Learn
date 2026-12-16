// Audits the built site in dist/ (run after `npm run build`): `npm run seo:check`.
// Fails (exit 1) on hard problems that hurt indexing; prints warnings for snippet-length issues.
//   errors:   missing/invalid sitemap <lastmod>, missing/duplicate <title> or description, not exactly one <h1>, missing canonical, missing lang,
//             indexable page without Open Graph image or JSON-LD, <img> without alt, sitemap URL with no matching file
//   warnings: title > 60 characters, description > 160 or < 70 characters (Google truncates or rewrites these)
import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve('dist')
if (!fs.existsSync(dist)) { console.error('seo-check: dist/ not found, run `npm run build` first'); process.exit(1) }

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name)
  return e.isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : []
})
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;|&#39;/g, "'")
const pick = (h, re) => { const m = h.match(re); return m ? decode(m[1]) : null }

const errors = []
const warnings = []
const titles = new Map()
const descriptions = new Map()
let pages = 0

for (const file of walk(dist)) {
  const rel = path.relative(dist, file)
  if (rel === '404.html' || /^google[0-9a-f]+\.html$/.test(rel)) continue // 404 and Search Console verification file
  const html = fs.readFileSync(file, 'utf8')
  const noindex = /<meta name="robots" content="[^"]*noindex/i.test(html)
  pages++
  const title = pick(html, /<title>([\s\S]*?)<\/title>/)
  const desc = pick(html, /<meta name="description" content="([^"]*)"/)
  const err = (m) => errors.push(`${rel}: ${m}`)
  const warn = (m) => warnings.push(`${rel}: ${m}`)

  if (!title) err('missing <title>')
  else {
    if (title.length > 60) warn(`title is ${title.length} chars (>60): ${title}`)
    if (!noindex) titles.set(title, [...(titles.get(title) ?? []), rel])
  }
  if (!desc) err('missing meta description')
  else {
    if (desc.length > 160) warn(`description is ${desc.length} chars (>160)`)
    if (desc.length < 70) warn(`description is only ${desc.length} chars (<70)`)
    if (!noindex) descriptions.set(desc, [...(descriptions.get(desc) ?? []), rel])
  }
  const h1s = (html.match(/<h1[\s>]/g) ?? []).length
  if (h1s !== 1) err(`${h1s} <h1> elements (expected 1)`)
  if (!/<html[^>]*\blang="/.test(html)) err('missing <html lang>')
  if (!/<link rel="canonical" href="https?:\/\//.test(html)) err('missing absolute canonical')
  for (const img of html.match(/<img\b[^>]*>/g) ?? []) {
    if (!/\balt=/.test(img)) err(`<img> without alt: ${img.slice(0, 80)}`)
  }
  if (!noindex) {
    if (!/property="og:image"/.test(html)) err('indexable page without og:image')
    if (!/application\/ld\+json/.test(html)) err('indexable page without JSON-LD')
  }
}

for (const [t, list] of titles) if (list.length > 1) err(`duplicate title "${t}" on ${list.join(', ')}`)
for (const [d, list] of descriptions) if (list.length > 1) err(`duplicate description on ${list.join(', ')}`)

// Every <loc> in the page sitemap must exist as a built file.
const sm = path.join(dist, 'sitemap-pages.xml')
if (fs.existsSync(sm)) {
  const locs = [...fs.readFileSync(sm, 'utf8').matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/')
  for (const loc of locs) {
    const base = path.join(dist, loc)
    if (!fs.existsSync(path.join(base, 'index.html')) && !fs.existsSync(base + '.html')) errors.push(`sitemap-pages.xml: ${loc} has no built file`)
  }
  const xml = fs.readFileSync(sm, 'utf8')
  const mods = [...xml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1])
  const today = new Date().toISOString().slice(0, 10)
  if (mods.length !== locs.length) errors.push(`sitemap-pages.xml: ${mods.length} <lastmod> for ${locs.length} URLs`)
  for (const m of new Set(mods)) if (!/^\d{4}-\d{2}-\d{2}$/.test(m) || m > today) errors.push(`sitemap-pages.xml: invalid <lastmod> ${m}`)
  console.log(`seo-check: ${locs.length} sitemap URLs verified`)
}

console.log(`seo-check: ${pages} pages audited, ${errors.length} errors, ${warnings.length} warnings`)
for (const w of warnings) console.warn('  warn  ' + w)
for (const e of errors) console.error('  ERROR ' + e)
process.exit(errors.length ? 1 : 0)
