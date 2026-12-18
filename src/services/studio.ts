/** Pure helpers of the image studio: ready-made styles and Arabic text that the site draws itself. */

export type StyleId = 'photo' | 'anime' | 'logo' | 'poster'

export const STYLES: { id: StyleId; label: string; directive: string }[] = [
  { id: 'photo', label: 'Realistic', directive: 'photorealistic photograph, natural light, 85mm lens, true-to-life skin and materials, fine detail' },
  { id: 'anime', label: 'Anime', directive: 'anime illustration, clean line art, cel shading, expressive eyes, vivid harmonious colors, painted background' },
  { id: 'logo', label: 'Logo', directive: 'professional flat vector logo, simple bold shapes, limited palette, centered on a plain background, generous margins' },
  { id: 'poster', label: 'Poster', directive: 'modern poster design, strong focal subject, bold color blocks, clear hierarchy, clean empty area for a title' },
]

export const styleDirective = (id?: string) => STYLES.find((s) => s.id === id)?.directive

export interface Overlay {
  text: string
  font: 'heading' | 'body'
  color: string
  /** Second colour: when set, the letters fade from `color` to it. */
  color2?: string
  direction: 'vertical' | 'horizontal' | 'diagonal'
  /** Centre of the text block, 0 to 1 across (x) and down (y). */
  x: number
  y: number
  /** Font size, and the widest a line may be, as shares of the image width. */
  size: number
  width: number
  /** Behind the words: nothing, a full-width band, or a box around them. */
  bg: 'none' | 'band' | 'box'
  bgColor: string
  bgOpacity: number
  /** Outline thickness as a share of the font size (0 = none). */
  outline: number
  outlineColor: string
  shadow: boolean
  /** Degrees. */
  rotate: number
}

export const MAX_OVERLAY_TEXT = 200
export const newOverlay = (text = ''): Overlay => ({
  text: text.slice(0, MAX_OVERLAY_TEXT), font: 'heading', color: '#ffffff', direction: 'vertical', x: 0.5, y: 0.84, size: 0.08, width: 0.9,
  bg: 'band', bgColor: '#0a1020', bgOpacity: 0.55, outline: 0, outlineColor: '#0a1020', shadow: false, rotate: 0,
})

/** Ready-made looks. They change the style only, never the words or where they sit. */
export const TEXT_DESIGNS: { id: string; label: string; style: Partial<Overlay> }[] = [
  { id: 'classic', label: 'Classic', style: { color: '#ffffff', color2: undefined, bg: 'band', bgColor: '#0a1020', bgOpacity: 0.55, outline: 0, shadow: false } },
  { id: 'gold', label: 'Gold', style: { color: '#fff3b0', color2: '#e8a100', direction: 'vertical', bg: 'none', outline: 0.1, outlineColor: '#3b2500', shadow: true } },
  { id: 'neon', label: 'Neon', style: { color: '#7df9ff', color2: '#ff5fd2', direction: 'horizontal', bg: 'box', bgColor: '#0a0a1a', bgOpacity: 0.75, outline: 0, shadow: true } },
  { id: 'sticker', label: 'Sticker', style: { color: '#0b1020', color2: undefined, bg: 'box', bgColor: '#ffffff', bgOpacity: 1, outline: 0, shadow: true } },
  { id: 'outline', label: 'Outlined', style: { color: '#ffffff', color2: undefined, bg: 'none', outline: 0.16, outlineColor: '#0b1020', shadow: false } },
]

/** Reads a saved overlay back, ignoring anything malformed. */
export function readOverlay(v: unknown): Overlay | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  if (typeof o.text !== 'string' || !o.text.trim()) return undefined
  const d = newOverlay()
  const num = (x: unknown, lo: number, hi: number, def: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def)
  const hex = (x: unknown) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined)
  const pick = <T extends string>(x: unknown, all: readonly T[], def: T) => (all.includes(x as T) ? (x as T) : def)
  const color = hex(o.color) ?? d.color
  // The first version only had `band: boolean`, light behind dark letters.
  const legacy = typeof o.band === 'boolean'
  const darkText = luminance(color) <= 0.5
  return {
    text: o.text.slice(0, MAX_OVERLAY_TEXT), font: o.font === 'body' ? 'body' : 'heading', color, color2: hex(o.color2),
    direction: pick(o.direction, ['vertical', 'horizontal', 'diagonal'] as const, d.direction),
    x: num(o.x, 0, 1, d.x), y: num(o.y, 0, 1, d.y), size: num(o.size, 0.03, 0.25, d.size), width: num(o.width, 0.3, 1, d.width),
    bg: legacy ? (o.band ? 'band' : 'none') : pick(o.bg, ['none', 'band', 'box'] as const, d.bg),
    bgColor: hex(o.bgColor) ?? (legacy && darkText ? '#ffffff' : d.bgColor),
    bgOpacity: num(o.bgOpacity, 0, 1, legacy && darkText ? 0.72 : d.bgOpacity),
    outline: num(o.outline, 0, 0.3, legacy && !o.band ? 0.08 : d.outline),
    outlineColor: hex(o.outlineColor) ?? (legacy && darkText ? '#ffffff' : d.outlineColor),
    shadow: o.shadow === true, rotate: num(o.rotate, -45, 45, 0),
  }
}

export const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }

/* ───────────── Arabic words are written by the site, not by the image model ───────────── */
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
