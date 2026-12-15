import type { Lang } from '../../i18n'

/**
 * Masar Neonz course data.
 *  - Lesson text is large, so each track/language file is its own lazily-loaded chunk (`loadTrack`).
 *  - Videos are tiny (a handful of YouTube ids per file), so they ship eagerly and the language switch can swap them instantly.
 */
export type TrackId = 'js' | 'python' | 'cs'

export interface MasarQuestion {
  id: string
  type: 'mcq' | 'tf'
  question: string
  options: string[]
  answerIndex: number
  explanation: string
  code?: string
  lang?: string
}

export interface MasarSection {
  heading: string
  body: string
  code?: { code: string; lang: string; output?: string }
  tip?: { kind: 'tip' | 'warning' | 'note'; text: string }
}

export interface MasarLesson {
  order: number
  slug: string
  title: string
  summary: string
  readMinutes: number
  objectives: string[]
  sections: MasarSection[]
  takeaways: string[]
  quiz: MasarQuestion[]
}

export interface MasarVideo {
  lesson: number
  videoId: string
  title: string
  channel: string
  durationMin: number | null
  sourceUrl?: string
}

export interface MasarTrack {
  id: TrackId
  /** matches the Forked Learn course of the same subject, so the same colour and pixel icon follow it everywhere */
  accent: 'blue' | 'red' | 'yellow' | 'green'
  icon: string
  lessons: number
  name: Record<Lang, string>
  description: Record<Lang, string>
}

export const TRACKS: MasarTrack[] = [
  {
    id: 'js', accent: 'red', icon: 'code', lessons: 10,
    name: { ar: 'جافاسكريبت', en: 'JavaScript' },
    description: { ar: 'من أول برنامج إلى صفحات الويب والتطبيقات التفاعلية.', en: 'From your first program to interactive websites and apps.' },
  },
  {
    id: 'python', accent: 'yellow', icon: 'brain', lessons: 10,
    name: { ar: 'بايثون', en: 'Python' },
    description: { ar: 'تعلّم أساسيات بايثون وطبّقها خطوةً بعد خطوة.', en: 'Learn Python fundamentals and put them into practice.' },
  },
  {
    id: 'cs', accent: 'blue', icon: 'globe', lessons: 10,
    name: { ar: 'علوم الحاسب', en: 'Computer Science' },
    description: { ar: 'اكتشف كيف تعمل الحواسيب والبرمجيات والشبكات.', en: 'Explore how computers, software, and networks work.' },
  },
]

export const TOTAL_LESSONS = TRACKS.reduce((n, t) => n + t.lessons, 0)
export const trackById = (id: string | undefined) => TRACKS.find((t) => t.id === id)

/* ───── videos (one file per track + language; the language switch picks the matching one) ───── */

const videoFiles = import.meta.glob('./videos/*.json', { eager: true, import: 'default' }) as Record<string, MasarVideo[]>
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

export function getVideo(track: TrackId, lang: Lang, order: number): MasarVideo | null {
  const list = videoFiles[`./videos/${track}.${lang}.json`]
  const v = Array.isArray(list) ? list.find((x) => x.lesson === order) : undefined
  return v && VIDEO_ID.test(v.videoId) ? v : null
}

/* ───── lesson content (lazy) ───── */

const loaders = import.meta.glob('./content/*.json', { import: 'default' }) as Record<string, () => Promise<MasarLesson[]>>
const cache = new Map<string, MasarLesson[]>()
const pending = new Map<string, Promise<void>>()
const key = (track: TrackId, lang: Lang) => `${track}.${lang}`

/** Loads BOTH languages of a track, so switching language afterwards is instant and never flashes a loader. */
export function loadTrack(track: TrackId): Promise<void> {
  const k = track
  const hit = pending.get(k)
  if (hit) return hit
  const run = Promise.all((['en', 'ar'] as Lang[]).map(async (lang) => {
    const load = loaders[`./content/${key(track, lang)}.json`]
    if (!load) throw new Error(`Missing Masar content for ${key(track, lang)}`)
    cache.set(key(track, lang), await load())
  })).then(() => undefined)
  pending.set(k, run)
  // A failed load must be retryable.
  run.catch(() => pending.delete(k))
  return run
}

export function getLessons(track: TrackId, lang: Lang): MasarLesson[] | null {
  return cache.get(key(track, lang)) ?? null
}
