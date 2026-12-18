/** Draws the user's words over a picture with the site's own Arabic fonts, in the browser. */
import { useEffect, useState } from 'react'
import type { Overlay } from './studio'

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && ctx.measureText(next).width > max) { lines.push(line); line = word } else line = next
    }
    lines.push(line)
  }
  return lines
}

const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` }

/** Where the words ended up, in image pixels (used to tell a drag of the text from a tap elsewhere). */
export interface TextBox { cx: number; cy: number; w: number; h: number }

const fontOf = (o: Overlay, px: number) => {
  const family = getComputedStyle(document.documentElement).getPropertyValue(o.font === 'heading' ? '--font-ar-heading' : '--font-ar-body').trim() || 'sans-serif'
  return `700 ${px}px ${family}`
}

export const loadOverlayFont = (o: Overlay) => document.fonts.load(fontOf(o, 40), o.text || 'أ').catch(() => undefined)

/** Draws the words onto a canvas that already holds the picture. The editor and the downloaded file both use this. */
export function drawOverlay(ctx: CanvasRenderingContext2D, W: number, H: number, o: Overlay): TextBox | null {
  const text = o.text.trim()
  if (!text) return null
  const px = Math.max(8, Math.round(W * o.size))
  ctx.save()
  ctx.font = fontOf(o, px)
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'

  const lines = wrap(ctx, text, W * o.width)
  const lh = px * 1.5
  const w = Math.min(W, Math.max(...lines.map((l) => ctx.measureText(l).width)) + px * 0.8)
  const h = lines.length * lh + px * 0.4
  // The block stays inside the picture wherever it is dragged.
  const inside = (v: number, half: number, max: number) => (half * 2 >= max ? max / 2 : Math.min(max - half, Math.max(half, v)))
  const cx = inside(o.x * W, w / 2, W)
  const cy = inside(o.y * H, h / 2, H)
  ctx.translate(cx, cy)
  ctx.rotate((o.rotate * Math.PI) / 180)

  if (o.bg !== 'none' && o.bgOpacity > 0) {
    ctx.fillStyle = rgba(o.bgColor, o.bgOpacity)
    if (o.bg === 'band') ctx.fillRect(-W - cx, -h / 2, W * 3, h)
    else { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, px * 0.35); else ctx.rect(-w / 2, -h / 2, w, h); ctx.fill() }
  }

  let fill: string | CanvasGradient = o.color
  if (o.color2) {
    const [x0, y0, x1, y1] = o.direction === 'horizontal' ? [w / 2, 0, -w / 2, 0] : o.direction === 'diagonal' ? [-w / 2, -h / 2, w / 2, h / 2] : [0, -h / 2, 0, h / 2]
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0.1, o.color); g.addColorStop(0.9, o.color2)
    fill = g
  }
  const shade = () => { if (o.shadow) { ctx.shadowColor = o.color2 && o.bg === 'box' ? rgba(o.color2, 0.9) : 'rgba(0,0,0,0.6)'; ctx.shadowBlur = px * 0.25; ctx.shadowOffsetY = px * 0.07 } }
  lines.forEach((line, i) => {
    const y = -(lines.length * lh) / 2 + lh * (i + 0.5)
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0
    if (o.outline > 0) {
      ctx.strokeStyle = o.outlineColor; ctx.lineWidth = Math.max(2, px * o.outline * 2)
      shade(); ctx.strokeText(line, 0, y)
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0
    } else shade()
    ctx.fillStyle = fill
    ctx.fillText(line, 0, y)
  })
  ctx.restore()
  return { cx, cy, w, h }
}

export async function composeImage(source: Blob, o: Overlay): Promise<Blob> {
  const bmp = await createImageBitmap(source)
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width; canvas.height = bmp.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  await loadOverlayFont(o)
  drawOverlay(ctx, canvas.width, canvas.height, o)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))), 'image/png'))
}

/** The picture as the user sees it: the stored image, plus the words if there are any. */
export async function finalBlob(url: string, overlay?: Overlay): Promise<Blob> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`)
  const blob = await res.blob()
  return overlay?.text.trim() ? composeImage(blob, overlay) : blob
}

export function useComposed(url: string | undefined, overlay: Overlay | undefined): string | undefined {
  const [out, setOut] = useState<{ key: string; url: string }>()
  const key = url && overlay?.text.trim() ? `${url}|${JSON.stringify(overlay)}` : ''
  useEffect(() => {
    if (!key || !url) return
    let alive = true, made = ''
    void finalBlob(url, overlay).then((b) => { if (alive) { made = URL.createObjectURL(b); setOut({ key, url: made }) } }).catch((e) => console.warn('[Forked] could not draw the text:', e))
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  // While a new version is being drawn the previous picture stays on screen.
  return key ? out?.url ?? url : url
}
