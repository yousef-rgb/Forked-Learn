import { drawOverlay, loadOverlayFont } from './composeImage'
import { cssFilter, type Adjust, type Doc, type Layer, type StickerLayer } from './studioDoc'
import { drawWatermark } from './watermark'

/** Where a layer ended up on the canvas, in canvas pixels. Used to tell which layer a finger or the mouse is on. */
export interface Placed { id: string; cx: number; cy: number; w: number; h: number; rotate: number }

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'

/** The size of a sticker's box for a given longest side. */
function stickerBox(s: StickerLayer, u: number): { w: number; h: number } {
  if (s.shape === 'rect') return { w: u, h: u * 0.5 }
  if (s.shape === 'bubble') return { w: u, h: u * 0.75 }
  return { w: u, h: u }
}

function shapePath(ctx: CanvasRenderingContext2D, shape: StickerLayer['shape'], u: number) {
  const { w, h } = stickerBox({ shape } as StickerLayer, u)
  ctx.beginPath()
  switch (shape) {
    case 'rect': { const r = h * 0.22; if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, r); else ctx.rect(-w / 2, -h / 2, w, h); break }
    case 'circle': ctx.arc(0, 0, u / 2, 0, Math.PI * 2); break
    case 'star': case 'burst': {
      const points = shape === 'star' ? 5 : 14, outer = u / 2, inner = outer * (shape === 'star' ? 0.42 : 0.78)
      for (let i = 0; i < points * 2; i++) {
        const r = i % 2 ? inner : outer, a = (Math.PI * i) / points - Math.PI / 2
        if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      ctx.closePath(); break
    }
    case 'heart':
      ctx.moveTo(0, u * 0.42)
      ctx.bezierCurveTo(-u * 0.62, -u * 0.02, -u * 0.4, -u * 0.5, 0, -u * 0.16)
      ctx.bezierCurveTo(u * 0.4, -u * 0.5, u * 0.62, -u * 0.02, 0, u * 0.42)
      ctx.closePath(); break
    case 'arrow': {
      const p = [[-0.5, -0.14], [0.08, -0.14], [0.08, -0.34], [0.5, 0], [0.08, 0.34], [0.08, 0.14], [-0.5, 0.14]]
      p.forEach(([x, y], i) => (i ? ctx.lineTo(x * u, y * u) : ctx.moveTo(x * u, y * u)))
      ctx.closePath(); break
    }
    case 'bubble': {
      const bodyH = h * 0.8, top = -h / 2, r = bodyH * 0.25
      if (ctx.roundRect) ctx.roundRect(-w / 2, top, w, bodyH, r); else ctx.rect(-w / 2, top, w, bodyH)
      ctx.moveTo(-w * 0.28, top + bodyH - 1); ctx.lineTo(-w * 0.38, h / 2); ctx.lineTo(-w * 0.1, top + bodyH - 1); ctx.closePath(); break
    }
    default: break
  }
}

function drawSticker(ctx: CanvasRenderingContext2D, s: StickerLayer, W: number, H: number): Placed {
  const u = Math.max(12, s.size * W), cx = s.x * W, cy = s.y * H
  const { w, h } = stickerBox(s, u)
  ctx.save()
  ctx.translate(cx, cy); ctx.rotate((s.rotate * Math.PI) / 180)
  ctx.globalAlpha *= s.opacity
  if (s.shadow) { ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = u * 0.08; ctx.shadowOffsetY = u * 0.03 }
  if (s.shape === 'emoji') {
    ctx.font = `${Math.round(u * 0.82)}px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(s.glyph, 0, u * 0.04)
  } else {
    shapePath(ctx, s.shape, u)
    ctx.fillStyle = s.color; ctx.fill()
    if (s.outline > 0) { ctx.shadowColor = 'transparent'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1, u * s.outline); ctx.strokeStyle = s.outlineColor; ctx.stroke() }
  }
  ctx.restore()
  return { id: s.id, cx, cy, w, h, rotate: s.rotate }
}

/** The picture "covers" the canvas (its edges are cropped, never stretched), after the person's turns, flips and colour changes. */
function drawBase(ctx: CanvasRenderingContext2D, img: ImageBitmap, W: number, H: number, a?: Adjust) {
  const turns = a?.turns ?? 0
  const iw = turns % 2 ? img.height : img.width, ih = turns % 2 ? img.width : img.height
  const k = Math.max(W / iw, H / ih)
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate((turns * Math.PI) / 2)
  ctx.scale(a?.flipH ? -1 : 1, a?.flipV ? -1 : 1)
  // Filters run on the picture only: the layers on top are drawn later, untouched. (Browsers without canvas filters simply skip the colour part.)
  if (a && 'filter' in ctx) ctx.filter = cssFilter(a, W)
  ctx.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k)
  ctx.restore()
  if (!a) return
  if (a.fade) { ctx.save(); ctx.globalAlpha = (a.fade / 100) * 0.5; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); ctx.restore() }
  if (a.vignette) {
    ctx.save()
    const r = Math.hypot(W, H) / 2
    const g = ctx.createRadialGradient(W / 2, H / 2, r * 0.35, W / 2, H / 2, r)
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(a.vignette / 100) * 0.85})`)
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore()
  }
}

/** Draws the background, the picture and every layer. Returns where each layer landed. */
export function renderDoc(ctx: CanvasRenderingContext2D, doc: Doc): Placed[] {
  const { w: W, h: H } = doc
  ctx.save()
  if (doc.bg.color2) {
    const d = doc.bg.direction
    const g = d === 'horizontal' ? ctx.createLinearGradient(0, 0, W, 0) : d === 'vertical' ? ctx.createLinearGradient(0, 0, 0, H) : ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, doc.bg.color); g.addColorStop(1, doc.bg.color2); ctx.fillStyle = g
  } else ctx.fillStyle = doc.bg.color
  ctx.fillRect(0, 0, W, H)
  if (doc.base) drawBase(ctx, doc.base, W, H, doc.adjust)
  ctx.restore()
  const placed: Placed[] = []
  for (const l of doc.layers) {
    ctx.save()
    if (l.kind === 'sticker') placed.push(drawSticker(ctx, l, W, H))
    else {
      ctx.globalAlpha = l.opacity
      const box = drawOverlay(ctx, W, H, l)
      if (box) placed.push({ id: l.id, ...box, rotate: l.rotate })
    }
    ctx.restore()
  }
  return placed
}

/** The topmost layer under a point (canvas pixels). `reach` adds a margin so small things stay easy to grab. */
export function hitTest(placed: Placed[], x: number, y: number, reach = 0): string | null {
  for (let i = placed.length - 1; i >= 0; i--) {
    const p = placed[i], a = (-p.rotate * Math.PI) / 180
    const dx = x - p.cx, dy = y - p.cy
    const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a)
    if (Math.abs(lx) <= p.w / 2 + reach && Math.abs(ly) <= p.h / 2 + reach) return p.id
  }
  return null
}

export const loadDocFonts = (layers: Layer[]) =>
  Promise.all(layers.filter((l) => l.kind === 'text').map((l) => loadOverlayFont(l as never)))

/** The finished picture as a PNG. `watermark` stamps the Forked logo in the corner (downloads and shares, unless the person switched it off); previews are made without it. */
export type ExportFormat = 'png' | 'jpeg' | 'webp'
export const EXPORT_EXT: Record<ExportFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }
export interface ExportOpts { watermark?: boolean; format?: ExportFormat; /** 0.4..1, for jpeg and webp. */ quality?: number; /** 1 or 2: pixels per canvas pixel. */ scale?: 1 | 2 }
export async function exportDoc(doc: Doc, opts: ExportOpts = {}): Promise<Blob> {
  const scale = opts.scale === 2 ? 2 : 1
  const format = opts.format ?? 'png'
  const canvas = document.createElement('canvas')
  canvas.width = doc.w * scale; canvas.height = doc.h * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  await loadDocFonts(doc.layers)
  ctx.scale(scale, scale)
  renderDoc(ctx, doc)
  if (opts.watermark) drawWatermark(ctx, doc.w, doc.h)
  const q = Math.min(1, Math.max(0.4, opts.quality ?? 0.92))
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${format}`, format === 'png' ? undefined : q))
  // A browser that cannot encode the format answers with a PNG: that is still a valid picture, but the caller must name it right.
  if (!blob) throw new Error('Image encoding failed.')
  return blob
}
