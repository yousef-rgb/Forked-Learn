import { useEffect, useRef, useState } from 'react'
import { hitTest, loadDocFonts, renderDoc, type Placed } from '../../services/composeStudio'
import { clamp01, snap, type Doc, type Layer } from '../../services/studioDoc'
import { useI18n } from '../../i18n'

type Change = (fn: (d: Doc) => Doc, key?: string) => void
type Gesture =
  | { mode: 'drag'; id: string; dx: number; dy: number; key: string }
  | { mode: 'pinch'; id: string; distance: number; angle: number; size: number; rotate: number; key: string }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
let gestures = 0

/**
 * The design surface. Touch a layer and drag it, or tap an empty spot to send the selected layer there.
 * Two fingers resize and turn it. What is drawn here is what gets exported; only the dashed frame and
 * the centre guides are added on top while editing.
 */
export function StudioCanvas({ doc, selectedId, onSelect, onChange }: { doc: Doc; selectedId: string | null; onSelect: (id: string | null) => void; onChange: Change }) {
  const { t } = useI18n()
  const canvas = useRef<HTMLCanvasElement>(null)
  const placed = useRef<Placed[]>([])
  const docRef = useRef(doc)
  useEffect(() => { docRef.current = doc })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<Gesture | null>(null)
  const [guides, setGuides] = useState({ x: false, y: false })
  const [fonts, setFonts] = useState(0)

  const fontKey = doc.layers.map((l) => (l.kind === 'text' ? `${l.font}:${l.text}` : '')).join('|')
  useEffect(() => { let alive = true; void loadDocFonts(docRef.current.layers).then(() => { if (alive) setFonts((n) => n + 1) }); return () => { alive = false } }, [fontKey])

  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext('2d')
    if (!c || !ctx) return
    if (c.width !== doc.w || c.height !== doc.h) { c.width = doc.w; c.height = doc.h }
    placed.current = renderDoc(ctx, doc)
    const k = c.clientWidth ? doc.w / c.clientWidth : 1
    const sel = placed.current.find((p) => p.id === selectedId)
    ctx.save()
    if (sel) {
      ctx.translate(sel.cx, sel.cy); ctx.rotate((sel.rotate * Math.PI) / 180)
      const pad = 6 * k
      ctx.lineWidth = 3 * k; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.setLineDash([])
      ctx.strokeRect(-sel.w / 2 - pad, -sel.h / 2 - pad, sel.w + pad * 2, sel.h + pad * 2)
      ctx.lineWidth = 1.5 * k; ctx.strokeStyle = '#2563ff'; ctx.setLineDash([8 * k, 6 * k])
      ctx.strokeRect(-sel.w / 2 - pad, -sel.h / 2 - pad, sel.w + pad * 2, sel.h + pad * 2)
    }
    ctx.restore()
    if (guides.x || guides.y) {
      ctx.save(); ctx.strokeStyle = '#ff3b9a'; ctx.lineWidth = 1.5 * k; ctx.setLineDash([])
      ctx.beginPath()
      if (guides.x) { ctx.moveTo(doc.w / 2, 0); ctx.lineTo(doc.w / 2, doc.h) }
      if (guides.y) { ctx.moveTo(0, doc.h / 2); ctx.lineTo(doc.w, doc.h / 2) }
      ctx.stroke(); ctx.restore()
    }
  }, [doc, selectedId, guides, fonts])

  /** A pointer position in canvas pixels. */
  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * doc.w, y: ((e.clientY - r.top) / r.height) * doc.h, k: doc.w / r.width }
  }
  const layerOf = (id: string): Layer | undefined => docRef.current.layers.find((l) => l.id === id)
  const put = (id: string, x: number, y: number, key: string) => {
    const sx = snap(x), sy = snap(y)
    setGuides((g) => (g.x === sx.hit && g.y === sy.hit ? g : { x: sx.hit, y: sy.hit }))
    onChange((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, x: sx.v, y: sy.v } : l)) }), key)
  }

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const sel = selectedId ? layerOf(selectedId) : undefined
    if (pointers.current.size === 2 && sel) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = { mode: 'pinch', id: sel.id, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, angle: Math.atan2(b.y - a.y, b.x - a.x), size: sel.size, rotate: sel.rotate, key: `g${++gestures}` }
      return
    }
    const p = at(e)
    const hit = hitTest(placed.current, p.x, p.y, 10 * p.k)
    const key = `g${++gestures}`
    if (hit) {
      const l = layerOf(hit)!
      if (hit !== selectedId) onSelect(hit)
      gesture.current = { mode: 'drag', id: hit, dx: l.x - p.x / doc.w, dy: l.y - p.y / doc.h, key }
    } else if (sel) {
      // An empty spot: the selected layer goes there, and keeps following the finger or mouse.
      gesture.current = { mode: 'drag', id: sel.id, dx: 0, dy: 0, key }
      put(sel.id, clamp01(p.x / doc.w), clamp01(p.y / doc.h), key)
    } else gesture.current = null
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    if (g.mode === 'pinch') {
      if (pointers.current.size < 2) return
      const [a, b] = [...pointers.current.values()]
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / g.distance
      const turn = ((Math.atan2(b.y - a.y, b.x - a.x) - g.angle) * 180) / Math.PI
      onChange((d) => ({ ...d, layers: d.layers.map((l) => (l.id !== g.id ? l : { ...l, size: clamp(g.size * ratio, l.kind === 'text' ? 0.03 : 0.04, l.kind === 'text' ? 0.25 : 1), rotate: Math.round(((g.rotate + turn + 540) % 360) - 180) })) }), g.key)
      return
    }
    const p = at(e)
    put(g.id, clamp01(p.x / doc.w + g.dx), clamp01(p.y / doc.h + g.dy), g.key)
  }
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (!pointers.current.size) { gesture.current = null; setGuides({ x: false, y: false }) }
    else if (gesture.current?.mode === 'pinch') gesture.current = null
  }

  return (
    <canvas ref={canvas} className="sx__canvas" width={doc.w} height={doc.h} tabIndex={0} role="application"
      aria-label={t('Design canvas. Drag layers, or use the arrow keys.')}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
  )
}
