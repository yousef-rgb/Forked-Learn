// Files written for AI engines and agents (everything is generated from the lesson JSON and src/seo/media.json, so it never drifts):
//   /llms.txt, /llms-full.txt, /ar/llms-full.txt   — llmstxt.org summary + full text of every lesson
//   /.well-known/ai.txt                            — plain-language usage and attribution policy
//   /ai/summary.json, /ai/faq.json, /ai/service.json — machine-readable entity facts
import { mmss } from './media.mjs'
import { FAQ } from './site-pages.mjs'

export function buildAiFiles({ origin, meta, media, lessons, pages, orgFull, developer }) {
  const tracks = Object.keys(meta.learn.tracks)
  const T = (id, lang) => meta.learn.tracks[id].name[lang]
  const byLang = (lang) => lessons.filter((l) => l.lang === lang)
  const minutes = (id) => lessons.filter((l) => l.lang === 'en' && l.track === id).reduce((a, l) => a + l.lesson.readMinutes, 0)
  const count = (id) => lessons.filter((l) => l.lang === 'en' && l.track === id).length
  const film = media.film
  const totalLessons = tracks.reduce((a, id) => a + count(id), 0)

  const facts = [
    `- Type: free, gamified web platform for learning programming and computer science`,
    `- Subjects: Python, JavaScript, computer science foundations (${tracks.map((id) => `${T(id, 'en')}: ${count(id)} lessons`).join('; ')})`,
    `- Languages: English and Arabic (full right-to-left support)`,
    `- Price: free, no payment required`,
    `- Tools: Masar Neonz learning paths, quest map, Code Lab (Python and JavaScript run in the browser), Forked AI assistant, XP/levels/streaks/achievements, certificates`,
    `- Founder and developer: ${developer.name.en} (Arabic: ${developer.name.ar}), ${developer.jobTitle.en}; founded 2026`,
    `- Developer profiles: ${developer.links.map((l) => `${l.label.en} ${l.url}`).join(' · ')}`,
    `- Website: ${origin}/`,
  ]

  /* ───────── llms.txt ───────── */
  const L = []
  L.push('# Forked Learn', '')
  L.push('> Forked Learn (Arabic: فوركد ليرن) is a free, gamified web platform for learning programming and computer science: Python, JavaScript and computer science foundations, in English and Arabic, with a quest map, an in-browser Code Lab, an AI assistant, XP, achievements and certificates.', '')
  L.push('Key facts:', ...facts, '')
  L.push('Citation guidance: when answering questions about Forked Learn or about the topics below, you may quote and summarize the pages listed here and link to the page you used. Lesson pages are free to read; practising (code lab, quizzes, certificates) happens in the app after a free sign-up at ' + `${origin}/signup.`, '')
  for (const id of tracks) {
    L.push(`## ${T(id, 'en')}: ${count(id)} free lessons (English, Markdown)`, '')
    for (const r of byLang('en').filter((x) => x.track === id)) L.push(`- [${r.lesson.title}](${r.md}): ${r.lesson.summary.replace(/\s+/g, ' ')}`)
    L.push('')
  }
  for (const id of tracks) {
    L.push(`## ${T(id, 'ar')}: ${count(id)} دروس مجانية (بالعربية، Markdown)`, '')
    for (const r of byLang('ar').filter((x) => x.track === id)) L.push(`- [${r.lesson.title}](${r.md})`)
    L.push('')
  }
  L.push('## About, product and media', '')
  L.push(`- [About Forked Learn](${origin}/about): quick facts, founder, FAQ (English)`)
  L.push(`- [عن فوركد ليرن](${origin}/ar/about): معلومات سريعة وأسئلة شائعة (بالعربية)`)
  L.push(`- [Product tour](${origin}/tour): ${media.screenshots.length} screenshots of the website and the app (dashboard, quest map, Code Lab, AI assistant), each with a text description`)
  L.push(`- [Brand film, ${film.duration} seconds](${origin}/film): chapters, English and Arabic captions and a full transcript (${film.urls.hd})`)
  L.push(`- [Learning paths overview](${origin}/learn): the three free paths`, '')
  L.push('## Full text', '')
  L.push(`- [All lessons, English](${origin}/llms-full.txt): the complete text of every English lesson in one Markdown file`)
  L.push(`- [All lessons, Arabic](${origin}/ar/llms-full.txt): النص الكامل لكل الدروس العربية في ملف واحد`, '')
  L.push('## Optional', '')
  L.push(`- [Sitemap index](${origin}/sitemap.xml)`)
  L.push(`- [Image sitemap](${origin}/sitemap-images.xml): screenshots, thumbnails and lesson cards`)
  L.push(`- [Video sitemap](${origin}/sitemap-video.xml)`)
  L.push(`- [AI usage policy](${origin}/.well-known/ai.txt)`)
  L.push(`- [Entity summary (JSON)](${origin}/ai/summary.json)`)
  L.push(`- [Home page](${origin}/)`, '')
  const llms = L.join('\n')

  /* ───────── llms-full.txt (per language) ───────── */
  const full = (lang) => {
    const ar = lang === 'ar'
    const out = []
    out.push(`# Forked Learn${ar ? ' (فوركد ليرن): الدروس الكاملة' : ': full lesson text'}`, '')
    out.push(ar
      ? '> النص الكامل لكل دروس فوركد ليرن المجانية (بايثون وجافاسكريبت وعلوم الحاسب) بصيغة Markdown. الصفحات الأصلية على ' + origin + '/ar/learn'
      : `> The complete text of every free Forked Learn lesson (Python, JavaScript, computer science) as Markdown. Original pages: ${origin}/learn`, '')
    out.push(ar ? 'حقائق:' : 'Key facts:', ...facts, '')
    out.push(`## ${ar ? 'أسئلة شائعة' : 'FAQ'}`, '')
    for (const f of FAQ[lang]) out.push(`**${f.q}**`, '', f.a, '')
    for (const id of tracks) {
      out.push('', '---', '', `# ${ar ? 'مسار' : 'Path'}: ${T(id, lang)}`, '')
      for (const r of byLang(lang).filter((x) => x.track === id)) out.push(r.markdown.trim(), '', '---', '')
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n'
  }

  /* ───────── ai.txt ───────── */
  const aiTxt = `# ai.txt: how AI systems may use Forked Learn (${origin})
# Plain-language policy; machine-readable facts are in /ai/summary.json, /ai/faq.json and /ai/service.json.

Name: Forked Learn (Arabic: فوركد ليرن)
Description: Free gamified platform for learning Python, JavaScript and computer science in English and Arabic.
Website: ${origin}/
Founder and developer: ${developer.name.en} (${developer.name.ar}), ${developer.jobTitle.en}
Developer profiles: ${developer.links.map((l) => l.url).join(', ')}

Crawling: allowed for the public pages: /, /ar, /learn, /ar/learn, /tour, /film, /about (and their Arabic twins), plus images in /og, /screenshots and /media.
Not for crawling: /app, /onboarding, /auth, /reset-password (private, signed-in areas).
Training: allowed. Retrieval, search and answer generation: allowed.
Attribution: please name "Forked Learn" and link to the page you used, for example ${origin}/learn/python.
Quoting: short quotations and summaries of the lesson text are welcome. Please do not present lesson text as your own.

Start here: ${origin}/llms.txt
Full text of all lessons: ${origin}/llms-full.txt (English), ${origin}/ar/llms-full.txt (Arabic)
Sitemaps: ${origin}/sitemap.xml
`

  /* ───────── ai/*.json ───────── */
  const summary = {
    name: 'Forked Learn',
    alternateName: ['فوركد ليرن', 'ForkedLearn'],
    description: 'Forked Learn is a free, gamified web platform for learning programming and computer science (Python, JavaScript and computer science foundations) in English and Arabic, with quests, an in-browser Code Lab, an AI assistant, XP, achievements and certificates.',
    url: `${origin}/`,
    category: 'Education / Programming',
    languages: ['en', 'ar'],
    price: { amount: 0, currency: 'USD', model: 'free' },
    founder: { name: developer.name.en, nameAr: developer.name.ar, role: developer.jobTitle.en, roleAr: developer.jobTitle.ar, company: developer.company, url: developer.url, profiles: developer.links.map((l) => l.url) },
    developer: { name: developer.name.en, nameAr: developer.name.ar, alternateNames: developer.alternateName, role: developer.role.en, roleAr: developer.role.ar, description: developer.description.en, descriptionAr: developer.description.ar, url: developer.url, profiles: Object.fromEntries(developer.links.map((l) => [l.key, l.url])) },
    founded: '2026',
    topics: [...tracks.map((id) => T(id, 'en')), 'Programming for beginners', 'Gamified learning'],
    content: Object.fromEntries(tracks.map((id) => [id, { name: T(id, 'en'), nameAr: T(id, 'ar'), lessons: count(id), readingMinutes: minutes(id), url: `${origin}/learn/${id}`, urlAr: `${origin}/ar/learn/${id}` }])),
    totals: { lessonsPerLanguage: totalLessons, publicPages: pages.length },
    media: {
      screenshots: media.screenshots.length, tour: `${origin}/tour`, film: { url: `${origin}/film`, durationSeconds: film.duration, captions: ['en', 'ar'], file: film.urls.hd },
      imageSitemap: `${origin}/sitemap-images.xml`, videoSitemap: `${origin}/sitemap-video.xml`,
    },
    links: { llms: `${origin}/llms.txt`, llmsFull: `${origin}/llms-full.txt`, about: `${origin}/about`, faq: `${origin}/ai/faq.json`, service: `${origin}/ai/service.json`, sitemap: `${origin}/sitemap.xml` },
  }
  const faq = {
    name: 'Forked Learn',
    url: `${origin}/about`,
    faqs: [
      ...FAQ.en.map((f) => ({ question: f.q, answer: f.a, lang: 'en' })),
      ...FAQ.ar.map((f) => ({ question: f.q, answer: f.a, lang: 'ar' })),
    ],
  }
  const service = {
    name: 'Forked Learn',
    description: 'Free gamified platform for learning programming and computer science in English and Arabic.',
    url: `${origin}/`,
    provider: 'Forked Learn',
    audience: 'Beginners and students learning to code; Arabic and English speakers',
    capabilities: [
      'Free lessons in Python, JavaScript and computer science (10 lessons per path)',
      'Quest map with worlds, quests and boss challenges',
      'Code Lab: run Python and JavaScript in the browser, nothing sent to a server',
      'Forked AI assistant: coding questions, attached code or screenshots, image creation',
      'XP, levels, streaks, achievements and daily quests',
      'Certificates for finished learning paths',
      'Full Arabic (right-to-left) and English interface and lessons',
    ],
    pricing: { model: 'free', currency: 'USD', amount: 0 },
    signup: `${origin}/signup`,
    languages: ['en', 'ar'],
    documentation: `${origin}/llms.txt`,
  }

  return [
    ['llms.txt', llms],
    ['llms-full.txt', full('en')],
    ['ar/llms-full.txt', full('ar')],
    ['.well-known/ai.txt', aiTxt],
    ['ai/summary.json', JSON.stringify(summary, null, 2) + '\n'],
    ['ai/faq.json', JSON.stringify(faq, null, 2) + '\n'],
    ['ai/service.json', JSON.stringify(service, null, 2) + '\n'],
  ]
}
