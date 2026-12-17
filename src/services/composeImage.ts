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

const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }

export async function composeImage(source: Blob, o: Overlay): Promise<Blob> {
  const bmp = await createImageBitmap(source)
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width; canvas.height = bmp.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  ctx.drawImage(bmp, 0, 0)
  bmp.close()

  const rtl = /[\u0600-\u06FF]/.test(o.text)
  const family = getComputedStyle(document.documentElement).getPropertyValue(o.font === 'heading' ? '--font-ar-heading' : '--font-ar-body').trim() || 'sans-serif'
  const px = Math.round(canvas.width * o.size)
  const font = `700 ${px}px ${family}`
  await document.fonts.load(font, o.text).catch(() => undefined)
  ctx.font = font
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const lines = wrap(ctx, o.text.trim(), canvas.width * 0.9)
  const lh = px * 1.5
  const height = lines.length * lh
  const top = Math.min(canvas.height - height, Math.max(0, canvas.height * o.y - height / 2))
  const dark = luminance(o.color) > 0.5
  if (o.band) {
    ctx.fillStyle = dark ? 'rgba(10,16,32,0.55)' : 'rgba(255,255,255,0.72)'
    ctx.fillRect(0, top - px * 0.2, canvas.width, height + px * 0.4)
  }
  ctx.fillStyle = o.color
  ctx.strokeStyle = dark ? 'rgba(10,16,32,0.85)' : 'rgba(255,255,255,0.85)'
  ctx.lineWidth = Math.max(2, px * 0.08)
  ctx.lineJoin = 'round'
  lines.forEach((line, i) => {
    const y = top + lh * (i + 0.5)
    if (!o.band) ctx.strokeText(line, canvas.width / 2, y)
    ctx.fillText(line, canvas.width / 2, y)
  })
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
