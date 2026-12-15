// Describes every social/search preview card (the 1200×630 "OG" images). Shared by scripts/media/cards.mjs, which draws
// them, and by the SEO build, which only needs the file names and sizes. One card per public page and language.
export const CARD = { w: 1200, h: 630 }
export const RATIOS = { '1x1': [1200, 1200], '4x3': [1200, 900], '16x9': [1200, 675] }

/** URL path of a card, e.g. cardFile('ar', 'learn-python-loops') → /og/ar-learn-python-loops.jpg */
export const cardFile = (lang, key) => `/og/${lang}-${key}.jpg`

const ACCENT = { cs: '#4F8DFF', python: '#FFC62E', js: '#FF5A4F' }
const ICON = { cs: 'globe', python: 'brain', js: 'code' }
const WORDS = {
  en: { lesson: 'Lesson', min: 'min read', free: 'Free', lessons: 'lessons', path: 'Learning path', paths: 'Learning paths', level: { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' } },
  ar: { lesson: 'الدرس', min: 'دقائق قراءة', free: 'مجاني', lessons: 'دروس', path: 'مسار تعلّم', paths: 'مسارات التعلّم', level: { beginner: 'مبتدئ', intermediate: 'متوسط', advanced: 'متقدم' } },
}

/** Every card to draw. `pages` supplies the copy for the non-lesson pages (see scripts/lib/site-pages.mjs). */
export function cardSpecs({ meta, readJson, pages }) {
  const specs = []
  const add = (lang, key, s) => specs.push({ lang, key, file: cardFile(lang, key), w: CARD.w, h: CARD.h, ...s })
  for (const lang of ['en', 'ar']) {
    const W = WORDS[lang]
    const host = meta.defaultOrigin.replace(/^https?:\/\//, '')
    const pre = lang === 'ar' ? '/ar' : ''
    add(lang, 'learn', { kicker: W.paths, title: lang === 'ar' ? 'دروس برمجة مجانية' : 'Free coding lessons', chips: ['Python', 'JavaScript', lang === 'ar' ? 'علوم الحاسب' : 'Computer Science'], url: `${host}${pre}/learn`, icon: 'rocket', accent: '#4F8DFF' })
    for (const page of ['tour', 'film', 'about']) {
      const p = pages[lang][page]
      add(lang, page, { kicker: p.kicker, title: p.cardTitle, chips: p.chips, url: `${host}${pre}/${page}`, icon: p.icon, accent: '#4F8DFF' })
    }
    for (const id of Object.keys(meta.learn.tracks)) {
      const tr = meta.learn.tracks[id]
      const lessons = readJson(`src/data/masar/content/${id}.${lang}.json`)
      add(lang, `learn-${id}`, { kicker: W.path, title: lang === 'ar' ? `تعلّم ${tr.name[lang]}` : `Learn ${tr.name[lang]}`, chips: [`10 ${W.lessons}`, W.free, lang === 'ar' ? 'عربي + English' : 'Arabic + English'], url: `${host}${pre}/learn/${id}`, icon: ICON[id], accent: ACCENT[id] })
      for (const l of lessons) {
        add(lang, `learn-${id}-${l.slug}`, { kicker: `${tr.name[lang]} · ${W.lesson} ${l.order}/${lessons.length}`, title: l.title, chips: [W.level[l.level] || l.level, `${l.readMinutes} ${W.min}`, W.free], url: `${host}${pre}/learn/${id}/${l.slug}`, icon: ICON[id], accent: ACCENT[id] })
      }
    }
    // Brand card in three aspect ratios (Google Discover / social feeds like 1:1, 4:3 and 16:9 alongside 1.91:1).
    for (const [r, [w, h]] of Object.entries(RATIOS)) {
      specs.push({ lang, key: `home-${r}`, file: cardFile(lang, `home-${r}`), w, h, kicker: lang === 'ar' ? 'منصة مجانية' : 'Free gamified platform', title: lang === 'ar' ? 'تعلّم البرمجة. فكّر كمهندس.' : 'Learn to code. Think like an engineer.', chips: ['Python', 'JavaScript', lang === 'ar' ? 'علوم الحاسب' : 'CS'], url: host, icon: 'mascot', accent: '#4F8DFF' })
    }
  }
  return specs
}
