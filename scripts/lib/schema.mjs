// JSON-LD building blocks shared by the home page and the static pages. Everything points at the same @ids so engines
// that read several pages can tell they describe one organization, one site and one app.
import fs from 'node:fs'
import { cardFile, RATIOS } from './cards.mjs'

/** The developer's data (src/seo/developer.json) is the single source for every name, title and link below. */
export const developer = JSON.parse(fs.readFileSync(new URL('../../src/seo/developer.json', import.meta.url), 'utf8'))

export const ids = (origin) => ({
  org: `${origin}/#organization`, site: `${origin}/#website`, app: `${origin}/#app`,
  dev: `${origin}/about#developer`, company: `${origin}/about#forked-fd`,
})

/** Person (the developer) and Forked FD (his company), in the page's language, with the other language as alternateName. */
export const developerNodes = (origin, lang) => {
  const I = ids(origin)
  const other = lang === 'ar' ? 'en' : 'ar'
  return [
    {
      '@type': 'Person', '@id': I.dev, name: developer.name[lang], alternateName: [developer.name[other], ...developer.alternateName],
      jobTitle: developer.jobTitle[lang], description: developer.description[lang], url: developer.url,
      sameAs: developer.links.map((l) => l.url), worksFor: { '@id': I.company }, knowsAbout: developer.knowsAbout[lang],
      mainEntityOfPage: `${origin}/about`, knowsLanguage: ['ar', 'en'],
      image: {
        '@type': 'ImageObject', '@id': `${origin}${developer.image.path}#image`, url: `${origin}${developer.image.path}`, contentUrl: `${origin}${developer.image.path}`,
        width: developer.image.width, height: developer.image.height, encodingFormat: developer.image.type,
        caption: developer.image.caption[lang], description: developer.image.alt[lang], creditText: developer.name[lang],
      },
    },
    { '@type': 'Organization', '@id': I.company, name: developer.company, founder: { '@id': I.dev }, brand: { '@id': I.org } },
  ]
}

export const imageObject = ({ url, w, h, alt, caption, name, thumb, lang, type = 'image/jpeg', origin }) => ({
  '@type': 'ImageObject',
  '@id': `${url}#image`,
  url, contentUrl: url, width: w, height: h, encodingFormat: type,
  ...(name && { name }), ...(caption && { caption }), ...(alt && { description: alt }),
  ...(thumb && { thumbnailUrl: thumb }), ...(lang && { inLanguage: lang }),
  creator: { '@id': ids(origin).org }, copyrightHolder: { '@id': ids(origin).org }, copyrightYear: 2026,
  creditText: 'Forked Learn', acquireLicensePage: `${origin}/about`,
})

export function videoObject(film, lang, origin, pageUrl) {
  const at = (t) => `${pageUrl}#t=${t}`
  return {
    '@type': 'VideoObject',
    '@id': `${origin}/#film`,
    name: film.name[lang], description: film.description[lang],
    thumbnailUrl: [film.urls.thumb, film.urls.poster, ...film.chapters.slice(0, 1).map((c) => c.url)],
    uploadDate: film.uploadDate, duration: film.durationISO,
    contentUrl: film.urls.hd, embedUrl: `${origin}/film`,
    width: film.width, height: film.height, encodingFormat: 'video/mp4', contentSize: String(film.bytes),
    inLanguage: ['ar', 'en'], isFamilyFriendly: true, requiresSubscription: false,
    publisher: { '@id': ids(origin).org },
    transcript: film.captions.cues[lang].map((c) => c.text).join(' '),
    hasPart: film.chapters.map((c) => ({
      '@type': 'Clip', name: c[lang], startOffset: Math.floor(c.t), endOffset: Math.ceil(c.end), url: at(Math.floor(c.t)),
      thumbnailUrl: c.url,
    })),
    potentialAction: { '@type': 'WatchAction', target: `${origin}/film` },
  }
}

/** The compact organization + website nodes that every static page repeats, so each page is self-contained. */
export const brandNodes = (origin, lang) => [
  { '@type': 'Organization', '@id': ids(origin).org, name: 'Forked Learn', alternateName: ['فوركد ليرن', 'ForkedLearn'], url: `${origin}/`, logo: { '@type': 'ImageObject', url: `${origin}/icons/icon-512.png`, width: 512, height: 512 }, founder: { '@id': ids(origin).dev }, parentOrganization: { '@id': ids(origin).company } },
  { '@type': 'WebSite', '@id': ids(origin).site, url: `${origin}/`, name: 'Forked Learn', alternateName: 'فوركد ليرن', inLanguage: ['en', 'ar'], publisher: { '@id': ids(origin).org }, author: { '@id': ids(origin).dev } },
  ...developerNodes(origin, lang),
]

/** Brand image in every ratio search and social feeds ask for. */
export const brandImages = (origin, lang = 'en') => [
  `${origin}/og-image.png`,
  ...Object.keys(RATIOS).map((r) => `${origin}${cardFile(lang, `home-${r}`)}`),
]
