/** Pure helpers of the image studio: ready-made styles and Arabic text that the site draws itself. */

export type StyleId = 'photo' | 'anime' | 'logo' | 'poster'

export const STYLES: { id: StyleId; label: string; directive: string }[] = [
  { id: 'photo', label: 'Realistic', directive: 'photorealistic photograph, natural light, 85mm lens, true-to-life skin and materials, fine detail' },
  { id: 'anime', label: 'Anime', directive: 'anime illustration, clean line art, cel shading, expressive eyes, vivid harmonious colors, painted background' },
  { id: 'logo', label: 'Logo', directive: 'professional flat vector logo, simple bold shapes, limited palette, centered on a plain background, generous margins' },
  { id: 'poster', label: 'Poster', directive: 'modern poster design, strong focal subject, bold color blocks, clear hierarchy, clean empty area for a title' },
]

export const styleDirective = (id?: string) => STYLES.find((s) => s.id === id)?.directive

/* ───────────── Arabic words are written by the site, not by the image model ───────────── */
export interface Overlay {
  text: string
  font: 'heading' | 'body'
  color: string
  /** Vertical centre of the text block, 0 (top) to 1 (bottom). */
  y: number
  /** Font size as a share of the image width. */
  size: number
  /** Dark or light band behind the words. */
  band: boolean
}

export const MAX_OVERLAY_TEXT = 200
export const newOverlay = (text = ''): Overlay => ({ text: text.slice(0, MAX_OVERLAY_TEXT), font: 'heading', color: '#ffffff', y: 0.84, size: 0.08, band: true })

/** Reads a saved overlay back, ignoring anything malformed. */
export function readOverlay(v: unknown): Overlay | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Partial<Record<keyof Overlay, unknown>>
  if (typeof o.text !== 'string' || !o.text.trim()) return undefined
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d)
  const d = newOverlay()
  return {
    text: o.text.slice(0, MAX_OVERLAY_TEXT), font: o.font === 'body' ? 'body' : 'heading',
    color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : d.color,
    y: num(o.y, 0.05, 0.95, d.y), size: num(o.size, 0.03, 0.2, d.size), band: o.band !== false,
  }
}

const ARABIC = /[\u0600-\u06FF]/
const WRITE = '(?:و\\s*)?(?:اكتب|إكتب|أكتب|اكتبلي|مكتوب|مكتوبة|بعنوان|عنوانها|write|add(?:ing)? the text|with the text|saying|titled)'
const WHERE = '(?:\\s*(?:لي|ليا))?(?:\\s*(?:عليها|عليه|فيها|فيه|على الصورة|في الصورة|عليها كلمة|كلمة|جملة|on it))?\\s*:?\\s*'
const QUOTED = new RegExp(`(?:${WRITE}${WHERE})?["“«]([^"”»]{1,120})["”»]`, 'i')
const UNQUOTED = new RegExp(`(?<=^|\\s)(?:و\\s*)?(?:اكتب|إكتب|أكتب|اكتبلي)(?:\\s*(?:لي|ليا))?\\s*(?:عليها|عليه|فيها|على الصورة)\\s*:?\\s+([^"“«]{2,80})$`)
const NO_TEXT = 'The picture itself contains no text, letters or numbers; keep a clean uncluttered area near the bottom for a title.'

/**
 * Takes the Arabic words that must appear in the picture out of the request.
 * `rest` is what is left to draw ('' when the user only asked for writing), `overlay` the words the site writes.
 */
export function splitArabicText(request: string): { rest: string; prompt: string; overlay?: string } {
  const text = request.trim()
  const m = QUOTED.exec(text) ?? UNQUOTED.exec(text)
  if (!m || !ARABIC.test(m[1])) return { rest: text, prompt: text }
  const rest = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/^[\s،,.:-]+|[\s،,.:-]+$/g, '').replace(/(?<=\s|^)و$/, '').trim()
  return { rest, prompt: `${rest}\n${NO_TEXT}`.trim(), overlay: m[1].trim() }
}
