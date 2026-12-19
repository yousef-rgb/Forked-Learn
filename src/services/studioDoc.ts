import { MAX_OVERLAY_TEXT, newOverlay, readOverlay, type Overlay } from './studio'

/**
 * The document behind the Image Studio page: a canvas size, a background (colour, gradient or a picture)
 * and a stack of layers, bottom first. Positions and sizes are shares of the canvas so changing the canvas
 * size never breaks a layout. Nothing here touches the DOM, so it can be tested on its own.
 */

export type ShapeKind = 'rect' | 'circle' | 'star' | 'heart' | 'arrow' | 'burst' | 'bubble'

export interface TextLayer extends Overlay { kind: 'text'; id: string; opacity: number }
export interface StickerLayer {
  kind: 'sticker'; id: string
  /** 'emoji' draws `glyph`; anything else is a shape filled with `color`. */
  shape: 'emoji' | ShapeKind
  glyph: string
  color: string
  x: number; y: number
  /** Share of the canvas width (the longest side of the sticker). */
  size: number
  rotate: number
  opacity: number
  outline: number
  outlineColor: string
  shadow: boolean
}
export type Layer = TextLayer | StickerLayer

export interface Background { color: string; color2?: string; direction: 'vertical' | 'horizontal' | 'diagonal' }
/** How the background picture is treated before the layers go on top. All values are neutral at their defaults. */
export interface Adjust {
  /** Percent, 100 = unchanged. */
  brightness: number; contrast: number; saturate: number
  /** Degrees, -180..180. */
  hue: number
  /** 0..100 */
  sepia: number; gray: number; vignette: number; fade: number
  /** Blur in px at 1000px canvas width (scaled with the canvas). 0..24 */
  blur: number
  flipH: boolean; flipV: boolean
  /** Quarter turns clockwise, 0..3. */
  turns: 0 | 1 | 2 | 3
}
export const NEUTRAL: Adjust = { brightness: 100, contrast: 100, saturate: 100, hue: 0, sepia: 0, gray: 0, vignette: 0, fade: 0, blur: 0, flipH: false, flipV: false, turns: 0 }
export const isAdjusted = (a?: Adjust) => !!a && (Object.keys(NEUTRAL) as (keyof Adjust)[]).some((k) => a[k] !== NEUTRAL[k])
/** One-tap looks. They set the colour side only; flips and turns are left as the person has them. */
export const LOOKS: { id: string; label: string; adjust: Partial<Adjust> }[] = [
  { id: 'vivid', label: 'Vivid', adjust: { saturate: 140, contrast: 110, brightness: 103 } },
  { id: 'warm', label: 'Warm', adjust: { sepia: 22, saturate: 118, hue: -8, brightness: 104 } },
  { id: 'cool', label: 'Cool', adjust: { hue: 12, saturate: 108, contrast: 104, brightness: 98 } },
  { id: 'bw', label: 'Black & white', adjust: { gray: 100, contrast: 118 } },
  { id: 'vintage', label: 'Vintage', adjust: { sepia: 45, contrast: 92, saturate: 85, fade: 22, vignette: 35 } },
  { id: 'fade', label: 'Soft fade', adjust: { fade: 30, contrast: 90, brightness: 106, saturate: 92 } },
  { id: 'drama', label: 'Dramatic', adjust: { contrast: 140, saturate: 90, brightness: 92, vignette: 55 } },
  { id: 'dream', label: 'Dreamy', adjust: { blur: 2, brightness: 110, saturate: 115, fade: 14 } },
]
/** The CSS filter string for the colour part (blur is scaled to the canvas by the caller). */
export function cssFilter(a: Adjust, canvasW: number): string {
  const f: string[] = []
  if (a.brightness !== 100) f.push(`brightness(${a.brightness}%)`)
  if (a.contrast !== 100) f.push(`contrast(${a.contrast}%)`)
  if (a.saturate !== 100) f.push(`saturate(${a.saturate}%)`)
  if (a.hue) f.push(`hue-rotate(${a.hue}deg)`)
  if (a.sepia) f.push(`sepia(${a.sepia}%)`)
  if (a.gray) f.push(`grayscale(${a.gray}%)`)
  if (a.blur) f.push(`blur(${(a.blur * canvasW / 1000).toFixed(2)}px)`)
  return f.join(' ') || 'none'
}
export interface Doc {
  w: number; h: number
  bg: Background
  /** Colour, blur, flip and turn of the picture. Absent = untouched. */
  adjust?: Adjust
  /** A picture behind the layers, cropped to fill the canvas. */
  base?: ImageBitmap
  layers: Layer[]
}

export const SIZES: { id: string; label: string; w: number; h: number }[] = [
  { id: 'square', label: 'Square post', w: 1080, h: 1080 },
  { id: 'portrait', label: 'Portrait post', w: 1080, h: 1350 },
  { id: 'story', label: 'Story or Reel', w: 1080, h: 1920 },
  { id: 'youtube', label: 'YouTube thumbnail', w: 1280, h: 720 },
  { id: 'banner', label: 'Wide banner', w: 1500, h: 500 },
  { id: 'a4', label: 'A4 poster', w: 1240, h: 1754 },
  { id: 'landscape', label: 'Landscape post', w: 1080, h: 566 },
  { id: 'facebook', label: 'Facebook cover', w: 1640, h: 624 },
  { id: 'linkedin', label: 'LinkedIn banner', w: 1584, h: 396 },
  { id: 'xheader', label: 'X header', w: 1500, h: 500 },
  { id: 'pin', label: 'Pinterest pin', w: 1000, h: 1500 },
  { id: 'logo', label: 'Logo or avatar', w: 800, h: 800 },
  { id: 'wide', label: 'Presentation 16:9', w: 1920, h: 1080 },
]
export const MAX_SIDE = 1920
export const MAX_LAYERS = 40

export const SHAPES: ShapeKind[] = ['rect', 'circle', 'star', 'heart', 'arrow', 'burst', 'bubble']
export const EMOJI = ['⭐', '🔥', '❤️', '👍', '🎉', '✨', '💡', '🚀', '🏆', '📌', '✅', '❌', '⚡', '🎯', '💬', '😍', '😂', '🙌', '🎓', '📚', '💻', '🌟', '🎁', '👑']

let counter = 0
export const layerId = () => `l${(++counter).toString(36)}${Date.now().toString(36)}`

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const clamp01 = (v: number) => clamp(v, 0, 1)

export const newDoc = (w = 1080, h = 1080): Doc => ({ w, h, bg: { color: '#2563ff', color2: '#ffd23f', direction: 'diagonal' }, layers: [] })

/** Fits a picture into the largest canvas that keeps its shape and stays within MAX_SIDE. */
export function sizeFor(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h))
  return { w: Math.max(64, Math.round(w * k)), h: Math.max(64, Math.round(h * k)) }
}

export const newText = (text: string, patch: Partial<TextLayer> = {}): TextLayer => ({ ...newOverlay(text), kind: 'text', id: layerId(), opacity: 1, ...patch })
const SHAPE_COLOR: Record<ShapeKind, string> = { rect: '#ffffff', circle: '#2563ff', star: '#ffd23f', heart: '#e5484d', arrow: '#1fa971', burst: '#e5484d', bubble: '#ffffff' }
export const newSticker = (shape: StickerLayer['shape'], patch: Partial<StickerLayer> = {}): StickerLayer => ({
  kind: 'sticker', id: layerId(), shape, glyph: '⭐', color: shape === 'emoji' ? '#ffd23f' : SHAPE_COLOR[shape], x: 0.5, y: 0.5, size: shape === 'emoji' ? 0.16 : 0.22, rotate: 0, opacity: 1,
  outline: 0, outlineColor: '#0b1020', shadow: false, ...patch,
})

/** Words from the chat editor, becoming a layer. */
export const layerFromOverlay = (o: Overlay): TextLayer => ({ ...o, kind: 'text', id: layerId(), opacity: 1 })

export function addLayer(d: Doc, l: Layer): Doc {
  if (d.layers.length >= MAX_LAYERS) return d
  return { ...d, layers: [...d.layers, l] }
}
export function updateLayer(d: Doc, id: string, patch: Partial<Layer>): Doc {
  return { ...d, layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)) }
}
export const removeLayer = (d: Doc, id: string): Doc => ({ ...d, layers: d.layers.filter((l) => l.id !== id) })

export function duplicateLayer(d: Doc, id: string): { doc: Doc; id?: string } {
  const i = d.layers.findIndex((l) => l.id === id)
  if (i < 0 || d.layers.length >= MAX_LAYERS) return { doc: d }
  const src = d.layers[i]
  const copy = { ...src, id: layerId(), x: clamp01(src.x + 0.04), y: clamp01(src.y + 0.04) } as Layer
  const layers = [...d.layers]; layers.splice(i + 1, 0, copy)
  return { doc: { ...d, layers }, id: copy.id }
}

/** Moves a layer one step (or to either end) in the stack; later layers are drawn on top. */
export function moveLayer(d: Doc, id: string, to: 'up' | 'down' | 'top' | 'bottom'): Doc {
  const i = d.layers.findIndex((l) => l.id === id)
  if (i < 0) return d
  const j = to === 'up' ? i + 1 : to === 'down' ? i - 1 : to === 'top' ? d.layers.length - 1 : 0
  if (j < 0 || j >= d.layers.length || j === i) return d
  const layers = [...d.layers]; const [l] = layers.splice(i, 1); layers.splice(j, 0, l)
  return { ...d, layers }
}

/** Snaps to the middle of the canvas when close, so things line up without effort. */
export function snap(v: number, tolerance = 0.015): { v: number; hit: boolean } {
  return Math.abs(v - 0.5) <= tolerance ? { v: 0.5, hit: true } : { v, hit: false }
}

/* ───────────── Ready-made layouts: where words sit, never what they say ───────────── */
export interface LayoutText { title: string; subtitle: string }
export const LAYOUTS: { id: string; label: string; make: (s: LayoutText) => Layer[] }[] = [
  { id: 'title', label: 'Big title', make: (s) => [
    newText(s.title, { y: 0.42, size: 0.11, width: 0.86, bg: 'none', outline: 0.12, shadow: true }),
    newText(s.subtitle, { y: 0.62, size: 0.05, width: 0.8, font: 'body', bg: 'none', outline: 0.1, shadow: true }),
  ] },
  { id: 'banner', label: 'Bottom banner', make: (s) => [
    newText(s.title, { y: 0.86, size: 0.075, width: 0.9, bg: 'band', bgOpacity: 0.7 }),
    newText(s.subtitle, { y: 0.1, size: 0.045, width: 0.8, font: 'body', bg: 'box', bgOpacity: 0.6 }),
  ] },
  { id: 'sale', label: 'Offer', make: (s) => [
    newSticker('burst', { x: 0.78, y: 0.2, size: 0.3, color: '#e5484d', outline: 0.03, outlineColor: '#ffffff', shadow: true, rotate: 12 }),
    newText(s.subtitle, { x: 0.78, y: 0.2, size: 0.05, width: 0.26, font: 'heading', bg: 'none', rotate: 12 }),
    newText(s.title, { y: 0.7, size: 0.1, width: 0.86, color: '#fff3b0', color2: '#e8a100', bg: 'none', outline: 0.12, outlineColor: '#3b2500', shadow: true }),
  ] },
  { id: 'quote', label: 'Quote', make: (s) => [
    newText(s.title, { y: 0.45, size: 0.07, width: 0.8, bg: 'box', bgOpacity: 0.65, shadow: true }),
    newText(s.subtitle, { y: 0.7, size: 0.04, width: 0.7, font: 'body', bg: 'none', outline: 0.1, shadow: true }),
  ] },
]

/* ───────────── Saving: the document as plain JSON, and reading it back safely ───────────── */
/** What is stored in the database. The background picture is a separate file in Storage, so `base` is not part of it. */
export interface SavedDoc { v: 1; w: number; h: number; bg: Background; layers: Layer[]; adjust?: Adjust }
export const docToJson = (d: Doc): SavedDoc => ({ v: 1, w: d.w, h: d.h, bg: d.bg, layers: d.layers, ...(isAdjusted(d.adjust) ? { adjust: d.adjust } : {}) })

/** Reads a saved document back, ignoring anything malformed (the row is the person's own, but never trust the shape). */
export function docFromJson(v: unknown): Doc | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  const num = (x: unknown, lo: number, hi: number, def: number) => (typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : def)
  const hex = (x: unknown) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined)
  const dirs = ['vertical', 'horizontal', 'diagonal'] as const
  const b = (o.bg && typeof o.bg === 'object' ? o.bg : {}) as Record<string, unknown>
  const base = newDoc()
  const bg: Background = { color: hex(b.color) ?? base.bg.color, color2: hex(b.color2), direction: dirs.includes(b.direction as never) ? (b.direction as Background['direction']) : 'diagonal' }
  const seen = new Set<string>()
  const idOf = (x: unknown) => { const id = typeof x === 'string' && /^[\w-]{1,40}$/.test(x) && !seen.has(x) ? x : layerId(); seen.add(id); return id }
  const layers: Layer[] = []
  for (const raw of Array.isArray(o.layers) ? o.layers.slice(0, MAX_LAYERS) : []) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (r.kind === 'text') {
      const words = typeof r.text === 'string' ? r.text.slice(0, MAX_OVERLAY_TEXT) : ''
      // An empty text layer (a layout waiting for its words) is a valid layer; readOverlay only accepts words, so it is read with a stand-in.
      const ov = readOverlay({ ...r, text: words.trim() ? words : '\u200b' })
      if (ov) layers.push({ ...ov, text: words, kind: 'text', id: idOf(r.id), opacity: num(r.opacity, 0.1, 1, 1) })
    } else if (r.kind === 'sticker') {
      const shape = r.shape === 'emoji' || SHAPES.includes(r.shape as ShapeKind) ? (r.shape as StickerLayer['shape']) : undefined
      if (!shape) continue
      const d = newSticker(shape)
      layers.push({
        kind: 'sticker', id: idOf(r.id), shape, glyph: typeof r.glyph === 'string' && r.glyph ? r.glyph.slice(0, 8) : d.glyph, color: hex(r.color) ?? d.color,
        x: num(r.x, 0, 1, d.x), y: num(r.y, 0, 1, d.y), size: num(r.size, 0.02, 1, d.size), rotate: num(r.rotate, -180, 180, 0), opacity: num(r.opacity, 0.1, 1, 1),
        outline: num(r.outline, 0, 0.3, 0), outlineColor: hex(r.outlineColor) ?? d.outlineColor, shadow: r.shadow === true,
      })
    }
  }
  let adjust: Adjust | undefined
  if (o.adjust && typeof o.adjust === 'object') {
    const a = o.adjust as Record<string, unknown>
    const turns = [0, 1, 2, 3].includes(a.turns as number) ? (a.turns as Adjust['turns']) : 0
    const next: Adjust = {
      brightness: num(a.brightness, 40, 200, 100), contrast: num(a.contrast, 40, 200, 100), saturate: num(a.saturate, 0, 250, 100), hue: num(a.hue, -180, 180, 0),
      sepia: num(a.sepia, 0, 100, 0), gray: num(a.gray, 0, 100, 0), vignette: num(a.vignette, 0, 100, 0), fade: num(a.fade, 0, 100, 0), blur: num(a.blur, 0, 24, 0),
      flipH: a.flipH === true, flipV: a.flipV === true, turns,
    }
    if (isAdjusted(next)) adjust = next
  }
  return { w: Math.round(num(o.w, 64, MAX_SIDE, base.w)), h: Math.round(num(o.h, 64, MAX_SIDE, base.h)), bg, layers, ...(adjust ? { adjust } : {}) }
}

/** A name for a design that has none: its first words. */
export function autoTitle(layers: Layer[], fallback: string): string {
  for (const l of layers) if (l.kind === 'text') { const t = l.text.trim().replace(/\s+/g, ' '); if (t) return t.slice(0, 80) }
  return fallback
}
/** Whether there is anything worth saving: a picture, a sticker or some words. An untouched layout is not. */
export const hasContent = (d: Doc): boolean => !!d.base || d.layers.some((l) => l.kind === 'sticker' || !!l.text.trim())

/* ───────────── Undo and redo ───────────── */
export interface History<T> { past: T[]; present: T; future: T[]; key?: string; at: number }
export const HISTORY_LIMIT = 60
const MERGE_MS = 1500

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], at: 0 })

/**
 * Records a change. Changes with the same `key` made in quick succession (one drag, one slider movement)
 * are one step, so Undo takes back the whole gesture and not a single pixel of it.
 */
export function record<T>(h: History<T>, next: T, key?: string, now = Date.now()): History<T> {
  if (next === h.present) return h
  if (key && key === h.key && now - h.at < MERGE_MS) return { ...h, present: next, at: now }
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [], key, at: now }
}
export const canUndo = <T>(h: History<T>) => h.past.length > 0
export const canRedo = <T>(h: History<T>) => h.future.length > 0
export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], at: 0 }
}
export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), at: 0 }
}
