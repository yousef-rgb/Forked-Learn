import { drawOverlay, loadOverlayFont } from './composeImage'
import type { Doc, Layer, StickerLayer } from './studioDoc'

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
  if (doc.base) {
    // "Cover": fill the canvas, cropping the picture's edges rather than stretching it.
    const k = Math.max(W / doc.base.width, H / doc.base.height)
    const dw = doc.base.width * k, dh = doc.base.height * k
    ctx.drawImage(doc.base, (W - dw) / 2, (H - dh) / 2, dw, dh)
  }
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

const encode = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))), type, quality))

/** The finished picture. `maxSide` scales it down (for thumbnails); JPEG is used when asked, PNG otherwise. */
export async function exportDoc(doc: Doc, opts: { maxSide?: number; type?: 'image/png' | 'image/jpeg'; quality?: number } = {}): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = doc.w; canvas.height = doc.h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  await loadDocFonts(doc.layers)
  renderDoc(ctx, doc)
  const type = opts.type ?? 'image/png'
  if (!opts.maxSide || Math.max(doc.w, doc.h) <= opts.maxSide) return encode(canvas, type, opts.quality)
  const k = opts.maxSide / Math.max(doc.w, doc.h)
  const small = document.createElement('canvas')
  small.width = Math.round(doc.w * k); small.height = Math.round(doc.h * k)
  small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height)
  return encode(small, type, opts.quality)
}

/** A picture to keep as a design's background file (JPEG, at most 2048 on the long side). */
export async function pictureBlob(bmp: ImageBitmap): Promise<Blob> {
  const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return encode(c, 'image/jpeg', 0.92)
}
