// Tells Bing, Yandex and other IndexNow engines about every URL in the sitemaps right after a deploy, so new or changed pages
// are crawled in minutes instead of days. Bing's index also feeds ChatGPT search and Copilot answers.
//
//   npm run indexnow                    (after the deploy is live)
//   SITE_URL=https://example.com npm run indexnow
//
// The key file (public/<key>.txt) proves you own the site; it is already deployed with the site.
import fs from 'node:fs'

const meta = JSON.parse(fs.readFileSync('src/seo/meta.json', 'utf8'))
const origin = (process.env.SITE_URL || meta.defaultOrigin).replace(/\/+$/, '')
const keyFile = fs.readdirSync('public').find((f) => /^[a-f0-9]{32}\.txt$/.test(f))
if (!keyFile) { console.error('No IndexNow key file in public/ (expected <32 hex chars>.txt)'); process.exit(1) }
const key = keyFile.replace('.txt', '')

const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} → ${r.status}`); return r.text() }
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
const urls = new Set()
for (const sm of ['sitemap-pages.xml', 'sitemap-images.xml', 'sitemap-video.xml']) {
  for (const u of locs(await get(`${origin}/${sm}`))) if (u.startsWith(origin) && !/\.(jpe?g|png|mp4)$/.test(u)) urls.add(u)
}
const list = [...urls]
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(origin).host, key, keyLocation: `${origin}/${keyFile}`, urlList: list }),
})
console.log(`IndexNow: submitted ${list.length} URLs → HTTP ${res.status} ${res.status === 200 || res.status === 202 ? '(accepted)' : await res.text()}`)
