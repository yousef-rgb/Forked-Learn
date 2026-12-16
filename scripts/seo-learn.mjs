// Static, crawler-readable public pages. Called by seo-postbuild.mjs after `vite build`.
//
// The Masar lessons live behind /app (noindex), so no search or AI engine could ever retrieve them. This turns the same JSON
// the app uses (src/data/masar/content/*.json) into plain HTML pages with the full lesson text, no JavaScript required:
//   /learn                      /ar/learn                      all tracks
//   /learn/<track>              /ar/learn/<track>              track page with the lesson list, a quick answer and a FAQ
//   /learn/<track>/<slug>       /ar/learn/<track>/<slug>       one lesson (+ a Markdown twin: <slug>.md)
//   /tour   /film   /about      /ar/tour  /ar/film  /ar/about  product screenshots, the brand film, entity facts + FAQ
// Every page carries: its own preview image (public/og/*.jpg), ImageObject / VideoObject / Course / Quiz / FAQPage JSON-LD where
// it applies, hreflang twins, and an entry for the sitemaps (the function returns the records; seo-postbuild.mjs writes them).
import fs from 'node:fs'
import path from 'node:path'
import { cardFile } from './lib/cards.mjs'
import { imageSize, mmss, requireFile } from './lib/media.mjs'
import { brandNodes, developer, ids, imageObject, videoObject } from './lib/schema.mjs'
import { FAQ, sitePages } from './lib/site-pages.mjs'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'

/** Lesson text uses only **bold** and `code`. Escape first, then mark up, so nothing in the JSON can inject HTML. */
const rich = (text) =>
  esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code dir="ltr">$1</code>')
/** The same text without markup (for JSON-LD and Markdown-free summaries). */
const plain = (text) => String(text).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')

function blocks(body) {
  return String(body).split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const lines = b.split('\n').map((l) => l.trim())
    if (lines.every((l) => /^[-•*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${rich(l.replace(/^[-•*]\s+/, ''))}</li>`).join('')}</ul>`
    if (lines.every((l) => /^\d+[.)]\s+/.test(l))) return `<ol>${lines.map((l) => `<li>${rich(l.replace(/^\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`
    return `<p>${lines.map(rich).join('<br>')}</p>`
  }).join('\n')
}

/** Google shows ~60 characters of a title. Take the first (most descriptive) candidate that fits; else the shortest. */
const fit = (...candidates) => candidates.find((c) => c.length <= 60) ?? candidates[candidates.length - 1]

const T = {
  en: {
    dir: 'ltr', locale: 'en_US', other: 'ar', home: '/', learn: '/learn', brand: 'Forked Learn',
    all: 'All lessons', homeL: 'Home', min: 'min read', level: { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' },
    objectives: 'What you will learn', takeaways: 'Key takeaways', check: 'Check yourself', answer: 'Show the answer', correct: 'Correct answer',
    prev: 'Previous lesson', next: 'Next lesson', lessonsIn: 'Lessons in this path', lessonWord: 'Lesson', lessons: 'lessons',
    cta: 'Practice this lesson for free', ctaText: 'Run the code in your browser, take the quiz, watch the video, ask the AI tutor and earn a certificate.', signup: 'Start learning free', switchTo: 'العربية',
    free: 'Free', paths: 'Learning paths', pathsText: 'Three free paths with 10 lessons each. Read them here, or sign up to practice with quizzes, videos, a code lab and certificates.',
    lessonTitle: (l, t) => fit(`${l} — ${t} lesson | Forked Learn`, `${l} — ${t} | Forked Learn`, `${l} | Forked Learn`, l), trackTitle: (t) => `Learn ${t} free: 10 lessons | Forked Learn`, indexTitle: 'Free Coding Lessons: Python, JS & CS | Forked Learn',
    indexDesc: 'Read free lessons in Python, JavaScript and computer science. Ten lessons per path with code examples, quizzes and key takeaways, in English and Arabic.',
    trackH1: (t) => `Learn ${t}: 10 free lessons`, indexH1: 'Free coding lessons',
    faq: 'Frequently asked questions', quick: 'Quick answer', markdown: 'Markdown version', arabicIface: 'Arabic interface', minutes: 'minutes',
    coverAlt: (l, t, o, n) => `Cover card for the Forked Learn lesson “${l}” (${t}, lesson ${o} of ${n})`,
    coverCap: (t, o, n) => `${t} · lesson ${o} of ${n}`,
    media: 'Media', main: 'Main navigation', watchFilm: 'Watch the film', time: 'Time', download: 'Download',
  },
  ar: {
    dir: 'rtl', locale: 'ar_AR', other: 'en', home: '/ar', learn: '/ar/learn', brand: 'فوركد ليرن',
    all: 'كل الدروس', homeL: 'الرئيسية', min: 'دقائق قراءة', level: { beginner: 'مبتدئ', intermediate: 'متوسط', advanced: 'متقدم' },
    objectives: 'ماذا ستتعلم', takeaways: 'أهم النقاط', check: 'اختبر نفسك', answer: 'اعرض الإجابة', correct: 'الإجابة الصحيحة',
    prev: 'الدرس السابق', next: 'الدرس التالي', lessonsIn: 'دروس هذا المسار', lessonWord: 'الدرس', lessons: 'دروس',
    cta: 'تدرّب على هذا الدرس مجاناً', ctaText: 'شغّل الكود في متصفحك، وحُلّ الاختبار، وشاهد الفيديو، واسأل المساعد الذكي، واحصل على شهادة.', signup: 'ابدأ التعلّم مجاناً', switchTo: 'English',
    free: 'مجاني', paths: 'مسارات التعلّم', pathsText: 'ثلاثة مسارات مجانية، في كل مسار 10 دروس. اقرأها هنا، أو سجّل لتتدرّب بالاختبارات والفيديوهات ومعمل الأكواد والشهادات.',
    lessonTitle: (l, t) => fit(`${l} — درس ${t} | فوركد ليرن`, `${l} — ${t} | فوركد ليرن`, `${l} | فوركد ليرن`, l), trackTitle: (t) => `تعلّم ${t} مجاناً: 10 دروس | فوركد ليرن`, indexTitle: 'دروس برمجة مجانية: بايثون وجافاسكريبت | فوركد ليرن',
    indexDesc: 'اقرأ دروساً مجانية في بايثون وجافاسكريبت وعلوم الحاسب. عشرة دروس في كل مسار مع أمثلة أكواد واختبارات وأهم النقاط، بالعربي والإنجليزي.',
    trackH1: (t) => `تعلّم ${t}: 10 دروس مجانية`, indexH1: 'دروس برمجة مجانية',
    faq: 'أسئلة شائعة', quick: 'إجابة سريعة', markdown: 'نسخة Markdown', arabicIface: 'الواجهة العربية', minutes: 'دقيقة',
    coverAlt: (l, t, o, n) => `بطاقة الدرس «${l}» على فوركد ليرن (${t}، الدرس ${o} من ${n})`,
    coverCap: (t, o, n) => `${t} · الدرس ${o} من ${n}`,
    media: 'الوسائط', main: 'التنقل الرئيسي', watchFilm: 'شاهد الفيلم', time: 'الوقت', download: 'تنزيل',
  },
}

const CSS = `
@font-face{font-family:"Array";src:url(/fonts/Array-Bold.woff2) format("woff2");font-weight:700;font-display:swap}
:root{--bg:#fff;--fg:#14171f;--muted:#566074;--line:#d9dfec;--card:#f5f7fc;--brand:#015FFF;--code:#0f1424;--codefg:#e8ecf8}
@media (prefers-color-scheme:dark){:root{--bg:#0d1020;--fg:#eceff8;--muted:#a3adc4;--line:#262c45;--card:#151a30;--brand:#5b94ff;--code:#070a16;--codefg:#e8ecf8}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.7 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Naskh Arabic","Noto Sans Arabic",Tahoma,sans-serif}
a{color:var(--brand)}a:focus-visible,summary:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
.wrap{max-width:46rem;margin:0 auto;padding:0 16px}.wrap--wide{max-width:64rem}
header.top{border-bottom:2px solid var(--line)}header.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;flex-wrap:wrap}
.brand{font:700 1.25rem "Array",system-ui,sans-serif;color:var(--fg);text-decoration:none}.brand b{color:var(--brand)}
nav.top{display:flex;align-items:center;flex-wrap:wrap;gap:4px 16px}nav.top a{font-weight:600;text-decoration:none}
nav.crumbs{font-size:.9rem;color:var(--muted);margin:20px 0 4px}nav.crumbs a{color:var(--muted)}
h1{font:700 clamp(1.7rem,5vw,2.4rem)/1.2 "Array",system-ui,sans-serif;margin:.4em 0 .3em}
h2{font-size:1.35rem;line-height:1.3;margin:2em 0 .4em}h3{font-size:1.1rem;margin:1.4em 0 .3em}
.meta{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px;padding:0;list-style:none}.meta li{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:2px 12px;font-size:.85rem;color:var(--muted)}
.lead{font-size:1.15rem;color:var(--muted)}
code{font-family:ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace;background:var(--card);border:1px solid var(--line);border-radius:5px;padding:0 5px;font-size:.92em;unicode-bidi:isolate}
pre{background:var(--code);color:var(--codefg);border-radius:10px;padding:14px 16px;overflow:auto;direction:ltr;text-align:left;line-height:1.5;margin:14px 0}
pre code{background:none;border:0;padding:0;color:inherit;font-size:.9rem}
.out{margin:-6px 0 14px;direction:ltr;text-align:left}.out pre{margin:0;border:1px dashed var(--line)}.out small{color:var(--muted);font-size:.8rem}
.tip{border-inline-start:4px solid var(--brand);background:var(--card);padding:10px 14px;border-radius:6px;margin:14px 0}
.card{background:var(--card);border:2px solid var(--line);border-radius:12px;padding:16px 18px;margin:16px 0}
.cta{border-color:var(--brand)}.btn{display:inline-block;background:var(--brand);color:#fff;font-weight:700;text-decoration:none;padding:10px 20px;border-radius:8px}
.btn:hover{filter:brightness(1.1)}
ul,ol{padding-inline-start:1.4em}details{margin:10px 0}summary{cursor:pointer;font-weight:600}
.q{margin:18px 0;padding-bottom:6px;border-bottom:1px solid var(--line)}
.pager{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:32px 0}
.lessons{list-style:none;padding:0}.lessons li{border-bottom:1px solid var(--line);padding:12px 0}.lessons a{font-weight:700;text-decoration:none}.lessons p{margin:2px 0 0;color:var(--muted)}
footer.bot{border-top:2px solid var(--line);margin-top:48px;padding:20px 0 40px;color:var(--muted);font-size:.92rem}footer.bot a{margin-inline-end:14px;display:inline-block}
figure{margin:0}.cover{margin:8px 0 20px}.cover img,.shot img{display:block;width:100%;height:auto;border:2px solid var(--line);border-radius:10px;background:var(--card)}
figcaption{font-size:.92rem;color:var(--muted);margin-top:6px}figcaption strong{color:var(--fg)}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr));gap:26px;align-items:start;margin:18px 0}
.shot--tall img{max-width:300px;margin-inline:auto}.shot a{display:block}
.video video{display:block;width:100%;height:auto;aspect-ratio:16/9;background:#000;border-radius:10px}
table.tr{width:100%;border-collapse:collapse;font-size:.95rem}table.tr th,table.tr td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}
table.tr td:first-child,table.tr th:first-child{white-space:nowrap;font-variant-numeric:tabular-nums}
dl.facts{display:grid;grid-template-columns:max-content 1fr;gap:8px 20px}dl.facts dt{font-weight:700}dl.facts dd{margin:0}
@media (max-width:560px){dl.facts{grid-template-columns:1fr}dl.facts dd{margin-bottom:8px}}
`

/** The "Developer" block on /about (visible text a crawler and a reader both get; the Person node is in the page's JSON-LD). */
function developerHtml(lang, P) {
  const other = lang === 'ar' ? 'en' : 'ar'
  const links = developer.links.map((l) => `<li><a href="${esc(l.url)}" rel="me noopener" target="_blank">${esc(l.label[lang])}</a></li>`).join('')
  return `<section id="developer" aria-labelledby="developer-h">
<h2 id="developer-h">${esc(P.sections.developer)}</h2>
<div class="card"><img src="${developer.image.path}" width="${developer.image.width}" height="${developer.image.height}" alt="${esc(developer.image.alt[lang])}" loading="lazy" decoding="async" style="display:block;width:min(100%,240px);height:auto;border-radius:12px;margin:0 0 14px">
<p><strong>${esc(developer.name[lang])}</strong> <span lang="${other}" dir="${other === 'ar' ? 'rtl' : 'ltr'}">(${esc(developer.name[other])})</span></p>
<p>${esc(developer.role[lang])}</p>
<p>${esc(developer.description[lang])}</p>
<ul class="lessons" aria-label="${esc(P.sections.developerLinks)}">${links}</ul></div>
</section>`
}

const TRACK_LANG = { python: 'Python', js: 'JavaScript', javascript: 'JavaScript', cs: undefined }
const LEVEL_EN = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }

export function buildPublicPages({ dist, origin, meta, media, readJson, orgFull }) {
  const cfg = meta.learn
  const tracks = Object.keys(cfg.tracks)
  const data = {}
  for (const id of tracks) {
    data[id] = {}
    for (const lang of ['en', 'ar']) data[id][lang] = readJson(`src/data/masar/content/${id}.${lang}.json`)
    const [en, ar] = [data[id].en, data[id].ar]
    if (en.length !== ar.length || en.some((l, i) => l.slug !== ar[i].slug || l.order !== ar[i].order))
      throw new Error(`seo-learn: ${id} English and Arabic lessons do not line up (slug/order)`)
  }

  const I = ids(origin)
  /** '/learn/python' → '/ar/learn/python' for Arabic; '/' → '/ar'. */
  const pathFor = (lang, p) => (lang === 'ar' ? (p === '/' ? '/ar' : '/ar' + p) : p)
  const urlFor = (lang, p) => origin + pathFor(lang, p)
  const files = []
  const pages = [] // records for the sitemaps and llms.txt
  const mdFiles = []

  const card = (lang, key) => {
    const file = cardFile(lang, key)
    const s = imageSize(requireFile(file))
    return { file, url: origin + file, w: s.w, h: s.h, type: s.type }
  }

  function layout({ lang, p, title, description, h1, body, graph = [], crumbs, imageKey, imageAlt, imageCaption, ogType = 'article', mdPath, extraHead = '', images = [], video = null, pageType = 'WebPage', pageExtra = {}, wide = false, kind }) {
    const t = T[lang]
    const self = urlFor(lang, p)
    const en = urlFor('en', p)
    const ar = urlFor('ar', p)
    const img = card(lang, imageKey)
    const imgNode = imageObject({ url: img.url, w: img.w, h: img.h, alt: imageAlt, caption: imageCaption, name: title, lang, origin })
    const crumbHtml = crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${c.path}">${esc(c.name)}</a>`)).join(' › ')
    const sp = sitePages[lang]
    const webpage = {
      '@type': pageType, '@id': `${self}#webpage`, url: self, name: title, description, inLanguage: lang,
      isPartOf: { '@id': I.site }, publisher: { '@id': I.org }, primaryImageOfPage: { '@id': `${img.url}#image` }, image: img.url,
      breadcrumb: { '@id': `${self}#breadcrumb` }, ...pageExtra,
    }
    const breadcrumb = { '@type': 'BreadcrumbList', '@id': `${self}#breadcrumb`, itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: origin + c.path })) }
    // Nodes that share an @id (for example the compact and the full Organization) are merged into one.
    const byId = new Map()
    const merged = []
    for (const n of [...brandNodes(origin, lang), webpage, breadcrumb, imgNode, ...graph]) {
      const prev = n['@id'] && byId.get(n['@id'])
      if (prev) Object.assign(prev, n)
      else { merged.push(n); if (n['@id']) byId.set(n['@id'], n) }
    }
    const ld = { '@context': 'https://schema.org', '@graph': merged }
    const ogVideo = video
      ? `<meta property="og:video" content="${video.urls.hd}">
<meta property="og:video:secure_url" content="${video.urls.hd}">
<meta property="og:video:type" content="video/mp4">
<meta property="og:video:width" content="${video.width}">
<meta property="og:video:height" content="${video.height}">
`
      : ''
    const html = `<!doctype html>
<html lang="${lang}" dir="${t.dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${INDEX}">
<meta name="author" content="${esc(developer.name[lang])}">
<link rel="author" href="${origin}/about">
<link rel="author" type="text/plain" href="${origin}/humans.txt">
<link rel="canonical" href="${self}">
<link rel="alternate" hreflang="en" href="${en}">
<link rel="alternate" hreflang="ar" href="${ar}">
<link rel="alternate" hreflang="x-default" href="${en}">
${mdPath ? `<link rel="alternate" type="text/markdown" href="${origin}${mdPath}" title="${esc(t.markdown)}">\n` : ''}<link rel="alternate" type="text/plain" href="${origin}/llms.txt" title="llms.txt">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#015FFF">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="Forked Learn">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${self}">
<meta property="og:image" content="${img.url}">
<meta property="og:image:secure_url" content="${img.url}">
<meta property="og:image:type" content="${img.type}">
<meta property="og:image:width" content="${img.w}">
<meta property="og:image:height" content="${img.h}">
<meta property="og:image:alt" content="${esc(imageAlt)}">
${ogVideo}<meta property="og:locale" content="${t.locale}">
<meta property="og:locale:alternate" content="${T[t.other].locale}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${img.url}">
<meta name="twitter:image:alt" content="${esc(imageAlt)}">
${extraHead}<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>${CSS}</style>
</head>
<body>
<header class="top"><div class="wrap wrap--wide">
<a class="brand" href="${t.home}">${lang === 'ar' ? 'فوركد <b>ليرن</b>' : 'Forked <b>Learn</b>'}</a>
<nav class="top" aria-label="${esc(t.main)}"><a href="${t.learn}">${esc(t.all)}</a><a href="${pathFor(lang, '/tour')}">${esc(sp.nav.tour)}</a><a href="${pathFor(lang, '/film')}">${esc(sp.nav.film)}</a><a href="${pathFor(lang, '/about')}">${esc(sp.nav.about)}</a><a href="${pathFor(t.other, p)}" hreflang="${t.other}" lang="${t.other}">${esc(T[t.other].switchTo)}</a><a class="btn" style="padding:6px 14px" href="/signup">${esc(t.signup)}</a></nav>
</div></header>
<main class="wrap${wide ? ' wrap--wide' : ''}" id="main">
<nav class="crumbs" aria-label="Breadcrumb">${crumbHtml}</nav>
<h1>${esc(h1)}</h1>
${body}
</main>
<footer class="bot"><div class="wrap wrap--wide">
${tracks.map((id) => `<a href="${pathFor(lang, '/learn/' + id)}">${esc(cfg.tracks[id].name[lang])}</a>`).join('')}<a href="${pathFor(lang, '/tour')}">${esc(sp.nav.tour)}</a><a href="${pathFor(lang, '/film')}">${esc(sp.nav.film)}</a><a href="${pathFor(lang, '/about')}">${esc(sp.nav.about)}</a><a href="/signup">${esc(t.signup)}</a><a href="${t.home}">${esc(t.homeL)}</a>
<p>© 2026 ${esc(t.brand)}</p>
</div></footer>
${kind === 'film' ? '<script src="/film-page.js" defer></script>' : ''}
</body>
</html>
`
    files.push([path.join(dist, pathFor(lang, p).slice(1), 'index.html'), html])
    pages.push({ lang, path: pathFor(lang, p), p, url: self, title, description, kind: kind || 'page', images: [{ loc: img.url, title, caption: imageCaption || imageAlt }, ...images], video })
  }

  const ctaBox = (lang, text) => `<aside class="card cta"><h2 style="margin-top:0">${esc(T[lang].cta)}</h2><p>${esc(text || T[lang].ctaText)}</p><p><a class="btn" href="/signup">${esc(T[lang].signup)}</a></p></aside>`
  const trackAbout = (id) => (cfg.tracks[id].about || []).map((a) => ({ '@type': 'Thing', name: a.name, sameAs: a.sameAs }))
  const faqNode = (self, items) => ({ '@type': 'FAQPage', '@id': `${self}#faq`, mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) })
  const faqHtml = (lang, items) => `<section id="faq"><h2>${esc(T[lang].faq)}</h2>\n${items.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}\n</section>`

  /* ───────────── Markdown twins (for AI agents that prefer plain text) ───────────── */
  function lessonMarkdown(lang, id, l, total) {
    const t = T[lang]
    const name = cfg.tracks[id].name[lang]
    const self = urlFor(lang, `/learn/${id}/${l.slug}`)
    const out = []
    out.push(`# ${l.title}`, '', `> ${l.summary}`, '')
    out.push(`- ${lang === 'ar' ? 'المسار' : 'Path'}: ${name} · ${t.lessonWord} ${l.order}/${total} · ${t.level[l.level] || l.level} · ${l.readMinutes} ${t.min} · ${t.free}`)
    out.push(`- ${lang === 'ar' ? 'الصفحة' : 'Page'}: ${self}`)
    out.push(`- ${lang === 'ar' ? 'تدرّب مجاناً' : 'Practice free'}: ${origin}/signup`, '')
    out.push(`## ${t.objectives}`, '', ...l.objectives.map((o) => `- ${o}`), '')
    for (const s of l.sections) {
      out.push(`## ${s.heading}`, '', String(s.body).trim(), '')
      if (s.code) {
        out.push('```' + (s.code.lang || ''), s.code.code, '```', '')
        if (s.code.output) out.push(lang === 'ar' ? 'الناتج:' : 'Output:', '', '```text', s.code.output, '```', '')
      }
      if (s.tip) out.push(`> ${lang === 'ar' ? 'نصيحة' : 'Tip'}: ${s.tip.text}`, '')
    }
    out.push(`## ${t.takeaways}`, '', ...l.takeaways.map((x) => `- ${x}`), '')
    if (l.quiz?.length) {
      out.push(`## ${t.check}`, '')
      l.quiz.forEach((q, i) => {
        out.push(`${i + 1}. ${q.question}`)
        if (q.code) out.push('', '```', q.code, '```', '')
        q.options.forEach((o, k) => out.push(`   - ${String.fromCharCode(97 + k)}) ${o}`))
        out.push(`   - ${t.correct}: ${String.fromCharCode(97 + q.answerIndex)}) ${q.options[q.answerIndex]}. ${q.explanation}`, '')
      })
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n'
  }

  const lessonRecords = []

  for (const lang of ['en', 'ar']) {
    const t = T[lang]
    const sp = sitePages[lang]
    const home = { name: t.homeL, path: t.home }

    /* /learn */
    {
      const self = urlFor(lang, '/learn')
      layout({
        lang, p: '/learn', title: t.indexTitle, description: t.indexDesc, h1: t.indexH1, imageKey: 'learn', kind: 'learn-index', pageType: 'CollectionPage',
        imageAlt: lang === 'ar' ? 'بطاقة دروس البرمجة المجانية على فوركد ليرن: بايثون وجافاسكريبت وعلوم الحاسب' : 'Forked Learn free coding lessons card: Python, JavaScript and computer science',
        crumbs: [home, { name: t.all, path: t.learn }],
        graph: [{ '@type': 'ItemList', '@id': `${self}#list`, itemListElement: tracks.map((id, i) => ({ '@type': 'ListItem', position: i + 1, url: urlFor(lang, `/learn/${id}`), name: cfg.tracks[id].name[lang] })) }],
        pageExtra: { mainEntity: { '@id': `${self}#list` } },
        body: `<p class="lead">${esc(t.pathsText)}</p>
<h2>${esc(t.paths)}</h2>
<ul class="lessons">${tracks.map((id) => `<li><a href="${pathFor(lang, '/learn/' + id)}">${esc(cfg.tracks[id].name[lang])}</a><p>${esc(cfg.tracks[id].description[lang])} · ${data[id][lang].length} ${esc(t.lessons)}</p></li>`).join('')}</ul>
${ctaBox(lang)}`,
      })
    }

    for (const id of tracks) {
      const tr = cfg.tracks[id]
      const lessons = data[id][lang]
      const name = tr.name[lang]
      const trackPath = `/learn/${id}`
      const trackUrl = urlFor(lang, trackPath)
      const total = lessons.reduce((a, l) => a + l.readMinutes, 0)
      const levels = [...new Set(lessons.map((l) => l.level))]
      const levelWords = levels.map((x) => t.level[x] || x).join(lang === 'ar' ? '، ' : ', ')
      const faq = lang === 'ar'
        ? [
            { q: `هل مسار ${name} مجاني؟`, a: `نعم. كل دروس مسار ${name} (${lessons.length} دروس) مجانية للقراءة هنا وللتدرّب عليها في تطبيق فوركد ليرن. إنشاء الحساب مجاني.` },
            { q: `كم درساً في مسار ${name}؟`, a: `${lessons.length} دروس، بإجمالي نحو ${total} ${t.minutes} من القراءة، من «${lessons[0].title}» إلى «${lessons[lessons.length - 1].title}».` },
            { q: `ماذا سأتعلم في مسار ${name}؟`, a: lessons.map((l) => `${l.order}. ${l.title}`).join('، ') + '.' },
            { q: `ما مستوى دروس ${name}؟`, a: `الدروس مصنفة حسب المستوى: ${levelWords}. ابدأ من الدرس الأول «${lessons[0].title}» وتابع بالترتيب.` },
            { q: `هل أستطيع قراءة دروس ${name} بالإنجليزية؟`, a: `نعم. كل درس متاح أيضاً بالإنجليزية: ${urlFor('en', trackPath)}` },
            { q: `هل أستطيع تشغيل الأكواد والتدرّب؟`, a: 'نعم. سجّل مجاناً لتشغّل الأكواد في معمل الأكواد داخل المتصفح، وتحل الاختبارات، وتسأل المساعد الذكي، وتحصل على شهادة عند إنهاء المسار.' },
          ]
        : [
            { q: `Is the ${name} course free?`, a: `Yes. All ${lessons.length} lessons of the ${name} path are free to read here and to practice in the Forked Learn app. Creating an account is free.` },
            { q: `How many lessons are in the ${name} path?`, a: `${lessons.length} lessons, about ${total} ${t.minutes} of reading in total, from “${lessons[0].title}” to “${lessons[lessons.length - 1].title}”.` },
            { q: `What will I learn in the ${name} path?`, a: lessons.map((l) => `${l.order}. ${l.title}`).join('; ') + '.' },
            { q: `What level are the ${name} lessons?`, a: `Lessons are labelled by level: ${levelWords}. Start at lesson 1, “${lessons[0].title}”, and follow the order.` },
            { q: `Can I read the ${name} lessons in Arabic?`, a: `Yes. Every lesson is also available in Arabic: ${urlFor('ar', trackPath)}` },
            { q: 'Can I run the code and practice?', a: 'Yes. Sign up free to run code in the browser Code Lab, take the quizzes, ask the AI tutor and earn a certificate when you finish the path.' },
          ]
      const course = {
        '@type': 'Course', '@id': `${trackUrl}#course`, url: trackUrl, name: t.trackH1(name), description: tr.seoDescription[lang], inLanguage: lang,
        isAccessibleForFree: true, educationalLevel: levels.map((x) => LEVEL_EN[x] || x).join(', '), timeRequired: `PT${total}M`,
        about: trackAbout(id), teaches: lessons.map((l) => l.title), provider: { '@id': I.org }, author: { '@id': I.dev }, image: card(lang, `learn-${id}`).url,
        offers: { '@type': 'Offer', category: 'Free', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: `${origin}/signup` },
        hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online', courseWorkload: `PT${total}M`, inLanguage: lang },
        hasPart: lessons.map((l) => ({ '@type': 'LearningResource', name: l.title, url: urlFor(lang, `/learn/${id}/${l.slug}`) })),
      }
      layout({
        lang, p: trackPath, title: t.trackTitle(name), description: tr.seoDescription[lang], h1: t.trackH1(name), imageKey: `learn-${id}`, kind: 'track', pageType: 'CollectionPage',
        imageAlt: lang === 'ar' ? `بطاقة مسار ${name} المجاني على فوركد ليرن` : `Forked Learn card for the free ${name} learning path`,
        crumbs: [home, { name: t.all, path: t.learn }, { name, path: pathFor(lang, trackPath) }],
        graph: [course, faqNode(trackUrl, faq)],
        pageExtra: { mainEntity: { '@id': `${trackUrl}#course` } },
        body: `<p class="lead">${esc(tr.seoDescription[lang])}</p>
<section class="card"><h2 style="margin-top:0">${esc(t.quick)}</h2><p>${esc(faq[1].a)} ${esc(faq[0].a)}</p></section>
<h2>${esc(t.lessonsIn)}</h2>
<ol class="lessons">${lessons.map((l) => `<li><a href="${pathFor(lang, `/learn/${id}/${l.slug}`)}">${esc(l.title)}</a><p>${esc(l.summary)}</p></li>`).join('')}</ol>
${faqHtml(lang, faq)}
${ctaBox(lang)}`,
      })

      lessons.forEach((l, i) => {
        const prev = lessons[i - 1]
        const next = lessons[i + 1]
        const lp = `/learn/${id}/${l.slug}`
        const self = urlFor(lang, lp)
        const desc = l.summary.length > 170 ? l.summary.slice(0, 167).replace(/\s+\S*$/, '') + '…' : l.summary
        const sections = l.sections.map((s) => `<section>
<h2>${esc(s.heading)}</h2>
${blocks(s.body)}
${s.code ? `<pre><code>${esc(s.code.code)}</code></pre>${s.code.output ? `<div class="out"><small>${lang === 'ar' ? 'الناتج' : 'Output'}</small><pre><code>${esc(s.code.output)}</code></pre></div>` : ''}` : ''}
${s.tip ? `<p class="tip">${rich(s.tip.text)}</p>` : ''}
</section>`).join('\n')
        const quiz = (l.quiz || []).map((q, qi) => `<div class="q"><p><strong>${qi + 1}.</strong> ${rich(q.question)}</p>${q.code ? `<pre><code>${esc(q.code)}</code></pre>` : ''}
<ul>${q.options.map((o) => `<li>${rich(o)}</li>`).join('')}</ul>
<details><summary>${esc(t.answer)}</summary><p><strong>${esc(t.correct)}:</strong> ${rich(q.options[q.answerIndex])}</p><p>${rich(q.explanation)}</p></details></div>`).join('\n')

        const level = LEVEL_EN[l.level] || l.level
        const quizNode = l.quiz?.length ? {
          '@type': 'Quiz', '@id': `${self}#quiz`, name: `${l.title}: ${t.check}`, educationalLevel: level, inLanguage: lang, about: trackAbout(id),
          hasPart: l.quiz.map((q) => ({
            '@type': 'Question', eduQuestionType: 'Multiple choice', text: plain(q.question), answerCount: q.options.length,
            acceptedAnswer: { '@type': 'Answer', text: plain(q.options[q.answerIndex]), answerExplanation: { '@type': 'Comment', text: plain(q.explanation) } },
            suggestedAnswer: q.options.filter((_, k) => k !== q.answerIndex).map((o) => ({ '@type': 'Answer', text: plain(o) })),
          })),
        } : null
        const codeNodes = l.sections.filter((s) => s.code).map((s) => ({
          '@type': 'SoftwareSourceCode', name: s.heading, text: s.code.code, ...(TRACK_LANG[s.code.lang] || s.code.lang ? { programmingLanguage: TRACK_LANG[s.code.lang] || s.code.lang } : {}),
        }))
        const lesson = {
          '@type': 'LearningResource', '@id': `${self}#lesson`, url: self, name: l.title, description: l.summary, inLanguage: lang, isAccessibleForFree: true,
          educationalLevel: level, learningResourceType: 'lesson', educationalUse: 'instruction', timeRequired: `PT${l.readMinutes}M`, position: l.order,
          teaches: l.objectives.map(plain), about: trackAbout(id), provider: { '@id': I.org }, publisher: { '@id': I.org }, author: { '@id': I.dev }, creator: { '@id': I.dev },
          isPartOf: { '@type': 'Course', '@id': `${trackUrl}#course`, name: t.trackH1(name), url: trackUrl },
          mainEntityOfPage: { '@id': `${self}#webpage` }, image: card(lang, `learn-${id}-${l.slug}`).url, thumbnailUrl: card(lang, `learn-${id}-${l.slug}`).url,
          hasPart: [...(quizNode ? [{ '@id': `${self}#quiz` }] : []), ...codeNodes],
        }
        const mdPath = `${pathFor(lang, lp)}.md`
        const markdown = lessonMarkdown(lang, id, l, lessons.length)
        mdFiles.push([path.join(dist, mdPath.slice(1)), markdown])
        lessonRecords.push({ lang, track: id, trackName: name, lesson: l, url: self, md: origin + mdPath, mdPath, markdown })
        const alt = t.coverAlt(l.title, name, l.order, lessons.length)
        layout({
          lang, p: lp, title: t.lessonTitle(l.title, name), description: desc, h1: l.title, imageKey: `learn-${id}-${l.slug}`, mdPath, kind: 'lesson', imageAlt: alt, imageCaption: t.coverCap(name, l.order, lessons.length),
          crumbs: [home, { name, path: pathFor(lang, trackPath) }, { name: l.title, path: pathFor(lang, lp) }],
          graph: [lesson, ...(quizNode ? [quizNode] : [])],
          pageExtra: { mainEntity: { '@id': `${self}#lesson` } },
          body: `<figure class="cover"><img src="${cardFile(lang, `learn-${id}-${l.slug}`)}" width="1200" height="630" alt="${esc(alt)}" fetchpriority="high" decoding="async"><figcaption>${esc(t.coverCap(name, l.order, lessons.length))}</figcaption></figure>
<ul class="meta"><li>${esc(name)}</li><li>${esc(t.lessonWord)} ${l.order}/${lessons.length}</li><li>${esc(t.level[l.level] || l.level)}</li><li>${l.readMinutes} ${esc(t.min)}</li><li>${esc(t.free)}</li></ul>
<p class="lead">${esc(l.summary)}</p>
<section class="card"><h2 style="margin-top:0">${esc(t.objectives)}</h2><ul>${l.objectives.map((o) => `<li>${rich(o)}</li>`).join('')}</ul></section>
${sections}
<section><h2>${esc(t.takeaways)}</h2><ul>${l.takeaways.map((x) => `<li>${rich(x)}</li>`).join('')}</ul></section>
${quiz ? `<section><h2>${esc(t.check)}</h2>${quiz}</section>` : ''}
${ctaBox(lang)}
<nav class="pager" aria-label="Lessons">${prev ? `<a href="${pathFor(lang, `/learn/${id}/${prev.slug}`)}" rel="prev">← ${esc(t.prev)}: ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="${pathFor(lang, `/learn/${id}/${next.slug}`)}" rel="next">${esc(t.next)}: ${esc(next.title)} →</a>` : ''}</nav>
<p><a href="${mdPath}" type="text/markdown">${esc(t.markdown)}</a></p>`,
        })
      })
    }

    /* /tour */
    {
      const P = sp.tour
      const self = urlFor(lang, '/tour')
      const shots = media.screenshots
      const shotId = (s) => `shot-${s.id}-${s.lang}`
      const imgNodes = shots.map((s) => imageObject({ url: s.url, w: s.w, h: s.h, alt: s.alt[lang], caption: s.caption[lang], name: s.title[lang], thumb: s.thumbUrl, lang: s.lang, origin }))
      const fig = (s, first) => {
        const tall = s.h > s.w
        return `<figure class="shot${tall ? ' shot--tall' : ''}" id="${shotId(s)}">
<a href="${s.file}"><img src="${s.file}" srcset="${s.thumb} ${s.tw}w, ${s.file} ${s.w}w" sizes="(max-width: 700px) 92vw, 480px" width="${s.w}" height="${s.h}" alt="${esc(s.alt[lang])}"${first ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"></a>
<figcaption><strong>${esc(s.title[lang])}</strong> — ${esc(s.caption[lang])}${s.lang !== lang ? ` <em>(${esc(s.lang === 'ar' ? T.ar.arabicIface : T.en.arabicIface)})</em>` : ''}</figcaption>
</figure>`
      }
      let first = true
      const group = (g) => `<div class="shots">${shots.filter((s) => s.group === g).map((s) => { const h = fig(s, first); first = false; return h }).join('\n')}</div>`
      layout({
        lang, p: '/tour', title: P.title, description: P.description, h1: P.h1, imageKey: 'tour', kind: 'tour', wide: true, pageType: 'CollectionPage',
        imageAlt: lang === 'ar' ? 'بطاقة جولة فوركد ليرن: لوحة التحكم وخريطة المهام ومعمل الأكواد' : 'Forked Learn product tour card: dashboard, quest map and Code Lab',
        crumbs: [home, { name: P.h1, path: pathFor(lang, '/tour') }],
        images: shots.map((s) => ({ loc: s.url, title: s.title[lang], caption: s.caption[lang] })),
        graph: [
          { '@type': 'ImageGallery', '@id': `${self}#gallery`, name: P.h1, description: P.description, inLanguage: lang, image: shots.map((s) => `${s.url}#image`).map((id) => ({ '@id': id })), numberOfItems: shots.length },
          ...imgNodes,
        ],
        pageExtra: { mainEntity: { '@id': `${self}#gallery` } },
        body: `<p class="lead">${esc(P.lead)}</p>
<h2>${esc(P.sections.features)}</h2>
<dl class="facts">${P.features.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
<h2>${esc(P.sections.site)}</h2>
${group('site')}
<h2>${esc(P.sections.app)}</h2>
${group('app')}
<p><a href="${pathFor(lang, '/film')}">${esc(T[lang].watchFilm)}</a></p>
${ctaBox(lang, P.cta)}`,
      })
    }

    /* /film */
    {
      const P = sp.film
      const film = media.film
      const self = urlFor(lang, '/film')
      const other = lang === 'ar' ? 'en' : 'ar'
      const cues = { en: film.captions.cues.en, ar: film.captions.cues.ar }
      const vnode = videoObject(film, lang, origin, self)
      delete vnode.embedUrl
      const rowsFor = (a, b) => a.map((c, i) => `<tr><td><a href="#t=${Math.floor(c.start)}" data-t="${c.start}">${mmss(c.start)}</a></td><td lang="${lang}">${esc(c.text)}</td><td lang="${other}">${esc(b[i]?.text || '')}</td></tr>`).join('\n')
      layout({
        lang, p: '/film', title: P.title, description: P.description, h1: P.h1, imageKey: 'film', kind: 'film', wide: true, ogType: 'video.other', video: film,
        imageAlt: lang === 'ar' ? 'بطاقة فيلم فوركد ليرن التعريفي (٢٥ ثانية) بعربي وإنجليزي' : 'Forked Learn brand film card: 25 seconds, Arabic and English, with captions',
        crumbs: [home, { name: P.h1, path: pathFor(lang, '/film') }],
        images: [{ loc: film.urls.thumb, title: film.name[lang], caption: film.description[lang] }, ...film.chapters.map((c) => ({ loc: c.url, title: c[lang], caption: `${film.name[lang]} — ${mmss(c.t)}` }))],
        extraHead: `<link rel="preload" as="image" href="${film.thumb}">\n`,
        graph: [vnode, ...film.chapters.map((c) => imageObject({ url: c.url, w: c.w, h: c.h, alt: c[lang], caption: `${film.name[lang]} — ${mmss(c.t)}`, name: c[lang], lang, origin }))],
        pageExtra: { mainEntity: { '@id': vnode['@id'] }, video: { '@id': vnode['@id'] } },
        body: `<p class="lead">${esc(P.lead)}</p>
<div class="video"><video id="film" controls preload="metadata" playsinline poster="${film.thumb}" width="${film.width}" height="${film.height}" aria-label="${esc(film.name[lang])}">
<source src="${film.files.hd}" type="video/mp4">
<track kind="captions" srclang="en" label="English" src="${film.captions.en}">
<track kind="captions" srclang="ar" label="العربية" src="${film.captions.ar}">
<p>${esc(P.noVideo)} <a href="${film.files.hd}">1080p</a> · <a href="${film.files.sd}">720p</a></p>
</video></div>
<p>${esc(T[lang].download)}: <a href="${film.files.hd}" download>MP4 1080p</a> · <a href="${film.files.sd}" download>MP4 720p</a> · <a href="${film.captions.en}">English captions (.vtt)</a> · <a href="${film.captions.ar}">الترجمة العربية (.vtt)</a></p>
<h2>${esc(P.sections.chapters)}</h2>
<ol>${film.chapters.map((c) => `<li><a href="#t=${Math.floor(c.t)}" data-t="${c.t}">${mmss(c.t)}</a> — ${esc(c[lang])}</li>`).join('')}</ol>
<h2>${esc(P.sections.transcript)}</h2>
<p>${esc(P.transcriptNote)}</p>
<table class="tr"><thead><tr><th>${esc(T[lang].time)}</th><th>${lang === 'ar' ? 'العربية' : 'English'}</th><th>${lang === 'ar' ? 'English' : 'العربية'}</th></tr></thead><tbody>
${rowsFor(cues[lang], cues[other])}
</tbody></table>
<h2>${esc(P.sections.about)}</h2>
<p>${esc(P.aboutText)}</p>
<p><a href="${pathFor(lang, '/tour')}">${esc(sp.nav.tour)}</a></p>
${ctaBox(lang, undefined).replace(esc(T[lang].cta), esc(P.cta))}`,
      })
    }

    /* /about */
    {
      const P = sp.about
      const self = urlFor(lang, '/about')
      const faq = FAQ[lang]
      layout({
        lang, p: '/about', title: P.title, description: P.description, h1: P.h1, imageKey: 'about', kind: 'about', pageType: 'AboutPage',
        imageAlt: lang === 'ar' ? 'بطاقة عن فوركد ليرن: مجانية، عربي وإنجليزي، بايثون وجافاسكريبت وعلوم الحاسب' : 'About Forked Learn card: free, Arabic and English, Python, JavaScript and computer science',
        crumbs: [home, { name: P.h1, path: pathFor(lang, '/about') }],
        images: [{ loc: `${origin}${developer.image.path}`, title: developer.name[lang], caption: developer.image.caption[lang] }],
        graph: [...(orgFull ? [{ ...orgFull, '@id': I.org }] : []), faqNode(self, faq)],
        pageExtra: { mainEntity: { '@id': I.org }, author: { '@id': I.dev } },
        body: `<p class="lead">${esc(P.lead)}</p>
<h2>${esc(P.sections.facts)}</h2>
<dl class="facts">${P.facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${developerHtml(lang, P)}
${faqHtml(lang, faq)}
<h2>${esc(P.sections.links)}</h2>
<ul><li><a href="${t.learn}">${esc(t.all)}</a></li><li><a href="${pathFor(lang, '/tour')}">${esc(sp.nav.tour)}</a></li><li><a href="${pathFor(lang, '/film')}">${esc(sp.nav.film)}</a></li><li><a href="${t.home}">${esc(t.homeL)}</a></li></ul>
${ctaBox(lang, undefined).replace(esc(T[lang].cta), esc(P.cta))}`,
      })
    }
  }

  for (const [file, html] of [...files, ...mdFiles]) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, html) }
  return { count: files.length, markdown: mdFiles.length, pages, lessons: lessonRecords, data }
}

/** Visible fallback for the SPA shell: what a crawler that does not run JavaScript (and a visitor with JS off) reads. */
export function fallbackMain(lang, meta) {
  const t = T[lang]
  const sp = sitePages[lang]
  const cfg = meta.learn
  const pre = lang === 'ar' ? '/ar' : ''
  const links = Object.keys(cfg.tracks).map((id) => `<li><a href="${pre}/learn/${id}">${esc(cfg.tracks[id].name[lang])}</a> — ${esc(cfg.tracks[id].description[lang])}</li>`).join('\n          ')
  const more = `<a href="${pre}/tour">${esc(sp.nav.tour)}</a> · <a href="${pre}/film">${esc(sp.nav.film)}</a> · <a href="${pre}/about">${esc(sp.nav.about)}</a>`
  if (lang === 'ar') {
    return `<main id="seo-fallback">
        <h1>فوركد ليرن (Forked Learn) — تعلّم البرمجة بالألعاب مجاناً</h1>
        <p>فوركد ليرن (Forked Learn) منصة مجانية لتعلّم البرمجة وبايثون وجافاسكريبت وعلوم الحاسب بطريقة ممتعة: مهمات على خريطة، محرر أكواد في المتصفح، مساعد ذكي وشهادات.</p>
        <h2>مسارات التعلّم</h2>
        <ul>
          ${links}
        </ul>
        <p><a href="${t.learn}">${t.all}</a> · ${more} · <a href="/signup">ابدأ التعلّم</a> · <a href="/login">تسجيل الدخول</a> · <a href="/">English</a></p>
      </main>`
  }
  return `<main id="seo-fallback">
        <h1>Forked Learn (فوركد ليرن) — Learn to code. Think like an engineer.</h1>
        <p>Forked Learn is a free gamified platform to learn programming, Python, JavaScript and computer science with quests, a browser code lab, an AI tutor and certificates, in English and Arabic.</p>
        <h2>Learning paths</h2>
        <ul>
          ${links}
        </ul>
        <p><a href="${t.learn}">${t.all}</a> · ${more} · <a href="/signup">Start learning</a> · <a href="/login">Log in</a> · <a href="/ar">العربية</a></p>
      </main>`
}
