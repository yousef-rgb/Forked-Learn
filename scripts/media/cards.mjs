// Draws the preview card for every public page (public/og/*.jpg) with the brand fonts, from the same data the pages use.
//
//   npm run media:cards      (needs: npm i -D playwright && npx playwright install chromium)
//
// Cards are committed to the repo, so the Vercel build never needs a browser. Re-run after adding lessons or changing copy.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cardSpecs } from '../lib/cards.mjs'
import { sitePages } from '../lib/site-pages.mjs'

let chromium
try { ({ chromium } = await import('playwright')) } catch {
  console.error('playwright is not installed. Run: npm i -D playwright && npx playwright install chromium'); process.exit(1)
}

const meta = JSON.parse(fs.readFileSync('src/seo/meta.json', 'utf8'))
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const specs = cardSpecs({ meta, readJson, pages: sitePages })
const PUB = path.resolve('public')
const font = (f) => `file://${PUB}/fonts/${f}`
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const css = `
@font-face{font-family:Array;src:url(${font('Array-Bold.woff2')});font-weight:700}
@font-face{font-family:Nippo;src:url(${font('Nippo-Variable.woff2')});font-weight:200 700}
@font-face{font-family:ArH;src:url(${font('arabic-heading.woff2')});font-weight:400 900;unicode-range:U+0020-0023,U+0027-002F,U+0030-0039,U+003A,U+003C,U+003E,U+00A0,U+00AB,U+00B7,U+00BB,U+0600-06FF,U+FB50-FDFF,U+FE70-FEFF,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026}
@font-face{font-family:ArB;src:url(${font('arabic-body.woff2')});font-weight:400 900;unicode-range:U+0020-0023,U+0027-002F,U+0030-0039,U+003A,U+003C,U+003E,U+00A0,U+00AB,U+00B7,U+00BB,U+0600-06FF,U+FB50-FDFF,U+FE70-FEFF,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026}
*{box-sizing:border-box;margin:0}
body{background:#0A0D13;color:#fff;overflow:hidden;position:relative;font-family:Nippo,ArB,sans-serif}
.rtl{font-family:ArB,Nippo,sans-serif}
.dots{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.13) 2px,transparent 2.4px);background-size:26px 26px}
.slab{position:absolute;inset:0;background:var(--accent);clip-path:polygon(66% 0,100% 0,100% 100%,38% 100%);opacity:.95}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,#0A0D13 0%,#0A0D13 52%,rgba(10,13,19,0) 78%)}
.rtl .shade{background:linear-gradient(270deg,#0A0D13 0%,#0A0D13 52%,rgba(10,13,19,0) 78%)}
.rtl .slab{clip-path:polygon(34% 0,0 0,0 100%,62% 100%)}
.art{position:absolute;bottom:54px;right:60px;height:var(--art);filter:drop-shadow(10px 10px 0 rgba(0,0,0,.35));image-rendering:auto}
.rtl .art{right:auto;left:60px}
.wrap{position:absolute;inset:0;padding:var(--pad);display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:16px}
.top img{height:58px}
.brand{font:700 36px Array;letter-spacing:.5px}.brand b{color:var(--accent)}
.rtl .brand{font-family:ArH,Array,sans-serif}
.main{margin-top:auto;margin-bottom:auto;max-width:var(--tw)}
.kicker{display:inline-block;background:#fff;color:#0A0D13;font:700 24px Array;padding:8px 18px;border:3px solid #0A0D13;box-shadow:6px 6px 0 var(--accent);margin-bottom:30px;text-transform:uppercase;letter-spacing:.5px}
.rtl .kicker{font-family:ArH,Array,sans-serif;text-transform:none;font-size:28px;box-shadow:-6px 6px 0 var(--accent)}
h1{font:700 var(--fs)/1.08 Array;letter-spacing:-.5px;text-wrap:balance}
.rtl h1{font-family:ArH,Array,sans-serif;line-height:1.4;letter-spacing:0}
.chips{display:flex;gap:14px;flex-wrap:wrap;margin-top:34px}
.chip{border:3px solid #fff;padding:6px 16px;font:600 24px Nippo;border-radius:6px;background:rgba(255,255,255,.06)}
.rtl .chip{font-family:ArB,Nippo,sans-serif;font-size:26px}
.url{margin-top:auto;font:600 25px Nippo;color:#c8d2ee;letter-spacing:.3px;direction:ltr}
.rtl .url{text-align:right}
`

const fsFor = (t, ar) => {
  const n = [...t].length
  const k = ar ? 0.86 : 1
  return Math.round((n <= 22 ? 84 : n <= 36 ? 72 : n <= 52 ? 62 : n <= 72 ? 52 : 44) * k)
}

function html(s) {
  const ar = s.lang === 'ar'
  const square = s.h > s.w * 0.7
  const art = s.icon === 'mascot' ? 'mascot' : s.icon
  const artH = square ? 470 : s.h > 640 ? 330 : 300
  const pad = square ? 80 : 60
  return `<!doctype html><html lang="${s.lang}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>${css}
:root{--accent:${s.accent};--art:${artH}px;--pad:${pad}px;--tw:${square ? 1000 : 700}px;--fs:${fsFor(s.title, ar) * (square ? 1.1 : 1)}px}
body{width:${s.w}px;height:${s.h}px}</style></head>
<body class="${ar ? 'rtl' : ''}"><div class="dots"></div><div class="slab"></div><div class="shade"></div>
<img class="art" src="file://${PUB}/pixel/${art}.png" alt="">
<div class="wrap">
<div class="top"><img src="file://${PUB}/pixel/flag.png" alt=""><div class="brand">${ar ? 'فوركد <b>ليرن</b>' : 'Forked <b>Learn</b>'}</div></div>
<div class="main"><div class="kicker">${esc(s.kicker)}</div><h1>${esc(s.title)}</h1><div class="chips">${s.chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div></div>
<div class="url">${esc(s.url)}</div>
</div></body></html>`
}

const only = process.argv[2] // optional filter, e.g. `node scripts/media/cards.mjs learn-python`
const browser = await chromium.launch()
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'))
let n = 0
for (const s of specs.filter((x) => !only || x.key.includes(only))) {
  const page = await browser.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1 })
  const f = path.join(tmp, 'card.html')
  fs.writeFileSync(f, html(s))
  await page.goto(`file://${f}`, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const out = path.join(PUB, s.file.slice(1))
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await page.screenshot({ path: out, type: 'jpeg', quality: 86 })
  await page.close()
  n++
}
await browser.close()
console.log(`cards: ${n} written to public/og/`)
