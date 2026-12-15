import { useCallback, useEffect, useRef } from 'react'
import { Copy, Download, FastForward, RotateCcw } from 'lucide-react'
import { useToast } from '../store/toast'
import type { TurtleOp } from './runner'
import { useI18n } from '../i18n'

interface Cur { x: number; y: number; h: number; v: boolean; c: string; f: string; s: string; k: number }
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v: unknown, d: string) => (typeof v === 'string' && v ? v : d)

/** Outline of the turtle shapes, drawn pointing "up" like Python's own turtle, then rotated by heading − 90°. */
function drawShape(ctx: CanvasRenderingContext2D, s: Cur) {
  ctx.save()
  ctx.translate(s.x, s.y); ctx.rotate(((s.h - 90) * Math.PI) / 180); ctx.scale(s.k, s.k)
  ctx.lineWidth = 1; ctx.strokeStyle = s.c; ctx.fillStyle = s.f; ctx.lineJoin = 'round'
  const poly = (pts: number[][]) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke() }
  switch (s.s) {
    case 'arrow': poly([[-10, 0], [10, 0], [0, 10]]); break
    case 'triangle': poly([[10, -5.77], [0, 11.55], [-10, -5.77]]); break
    case 'square': poly([[10, -10], [10, 10], [-10, 10], [-10, -10]]); break
    case 'circle': ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); break
    case 'turtle':
      for (const [x, y] of [[-7, 7], [7, 7], [-7, -7], [7, -7]]) { ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke() }
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, 14, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); break
    default: poly([[0, 0], [-5, -9], [0, -7], [5, -9]])
  }
  ctx.restore()
}

/** Replays the drawing commands recorded by the Python turtle module, step by step, on two stacked canvases. */
export function TurtleCanvas({ w, h, ops, truncated }: { w: number; h: number; ops: TurtleOp[]; truncated: boolean }) {
  const { t } = useI18n()
  const { toast } = useToast()
  const box = useRef<HTMLDivElement>(null)
  const art = useRef<HTMLCanvasElement>(null)
  const top = useRef<HTMLCanvasElement>(null)
  const raf = useRef(0)
  const state = useRef({ i: 0, bg: 'white', cur: new Map<number, Cur>() })
  const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)

  const setup = useCallback((c: CanvasRenderingContext2D) => { c.setTransform(dpr, 0, 0, -dpr, (w * dpr) / 2, (h * dpr) / 2); c.lineCap = 'round'; c.lineJoin = 'round' }, [dpr, w, h])
  const clear = (c: CanvasRenderingContext2D) => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.restore() }

  const cursors = useCallback(() => {
    const c = top.current?.getContext('2d'); if (!c) return
    clear(c); setup(c)
    for (const s of state.current.cur.values()) if (s.v) drawShape(c, s)
  }, [setup])

  const apply = useCallback((op: TurtleOp) => {
    const a = art.current?.getContext('2d'); if (!a) return
    const st = state.current
    const touch = () => { st.cur.set(num(op.i), { x: num(op.x), y: num(op.y), h: num(op.h), v: op.v !== false, c: str(op.c, 'black'), f: str(op.f, 'black'), s: str(op.s, 'classic'), k: num(op.k, 1) }) }
    switch (op.t) {
      case 'bg': st.bg = str(op.c, 'white'); if (box.current) box.current.style.background = st.bg; break
      case 'cl': clear(a); setup(a); break
      case 'u': touch(); break
      case 'l':
        a.beginPath(); a.moveTo(num(op.a), num(op.b)); a.lineTo(num(op.x), num(op.y)); a.strokeStyle = str(op.c, 'black'); a.lineWidth = Math.max(0.5, num(op.w, 1)); a.stroke(); touch(); break
      case 'f': {
        const p = (op.p as number[][]) ?? []; if (p.length < 3) break
        a.beginPath(); p.forEach(([x, y], k) => (k ? a.lineTo(x, y) : a.moveTo(x, y))); a.closePath(); a.fillStyle = str(op.c, 'black'); a.fill(); break
      }
      case 'd': a.beginPath(); a.arc(num(op.x), num(op.y), Math.max(0.5, num(op.r, 2)), 0, Math.PI * 2); a.fillStyle = str(op.c, 'black'); a.fill(); break
      case 'st': drawShape(a, { x: num(op.x), y: num(op.y), h: num(op.h), v: true, c: str(op.c, 'black'), f: str(op.f, 'black'), s: str(op.s, 'classic'), k: num(op.k, 1) }); break
      case 'w': {
        const f = (op.f as [string, number, string]) ?? ['Arial', 8, 'normal']
        a.save(); a.scale(1, -1) // text must not be mirrored by the flipped y axis
        a.font = `${f[2] === 'bold' || f[2] === 'bold italic' ? 'bold ' : ''}${f[2] === 'italic' || f[2] === 'bold italic' ? 'italic ' : ''}${Math.max(6, f[1]) * 1.33}px ${f[0] || 'Arial'}, sans-serif`
        a.fillStyle = str(op.c, 'black'); a.textAlign = op.a === 'center' ? 'center' : op.a === 'right' ? 'right' : 'left'; a.textBaseline = 'alphabetic'
        a.fillText(String(op.s ?? ''), num(op.x), -num(op.y)); a.restore(); break
      }
    }
  }, [setup])

  const reset = useCallback(() => {
    cancelAnimationFrame(raf.current)
    const a = art.current?.getContext('2d'); if (!a) return
    clear(a); setup(a)
    state.current = { i: 0, bg: 'white', cur: new Map() }
    if (box.current) box.current.style.background = 'white'
    cursors()
  }, [cursors, setup])

  const finish = useCallback(() => {
    cancelAnimationFrame(raf.current)
    const st = state.current
    while (st.i < ops.length) apply(ops[st.i++])
    cursors()
  }, [apply, cursors, ops])

  const play = useCallback(() => {
    reset()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || ops.length > 40000) { finish(); return }
    const total = Math.min(ops.length * 22, 5000) || 1
    const rate = ops.length / total
    const t0 = performance.now()
    const tick = (now: number) => {
      const st = state.current
      const upto = Math.min(ops.length, Math.floor((now - t0) * rate) + 1)
      while (st.i < upto) apply(ops[st.i++])
      cursors()
      if (st.i < ops.length) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }, [apply, cursors, finish, ops, reset])

  useEffect(() => { play(); return () => cancelAnimationFrame(raf.current) }, [play])

  const copyImg = () => {
    const out = document.createElement('canvas'); out.width = w * dpr; out.height = h * dpr
    const c = out.getContext('2d'); if (!c || !art.current) return
    c.fillStyle = state.current.bg; c.fillRect(0, 0, out.width, out.height); c.drawImage(art.current, 0, 0)
    out.toBlob((b) => {
      if (!b) return
      navigator.clipboard.write([new ClipboardItem({ 'image/png': b })])
        .then(() => toast({ kind: 'success', title: t('Image copied') }))
        .catch(() => toast({ kind: 'error', title: t('Could not copy') }))
    }, 'image/png')
  }

  const download = () => {
    const out = document.createElement('canvas'); out.width = w * dpr; out.height = h * dpr
    const c = out.getContext('2d'); if (!c || !art.current) return
    c.fillStyle = state.current.bg; c.fillRect(0, 0, out.width, out.height); c.drawImage(art.current, 0, 0)
    const a = document.createElement('a'); a.href = out.toDataURL('image/png'); a.download = 'turtle.png'; document.body.appendChild(a); a.click(); a.remove()
  }

  return (
    <figure className="gfx__fig">
      <div className="gfx__stage" ref={box} style={{ aspectRatio: `${w} / ${h}` }}>
        <canvas ref={art} width={w * dpr} height={h * dpr} className="gfx__cv" role="img" aria-label={t('Turtle drawing')} />
        <canvas ref={top} width={w * dpr} height={h * dpr} className="gfx__cv" aria-hidden="true" />
      </div>
      <figcaption className="gfx__tools">
        <button type="button" className="icon-btn lab__ib" onClick={play} aria-label={t('Replay')} title={t('Replay')}><RotateCcw size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={finish} aria-label={t('Skip animation')} title={t('Skip animation')}><FastForward size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={copyImg} aria-label={t('Copy image')} title={t('Copy image')}><Copy size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={download} aria-label={t('Download PNG')} title={t('Download PNG')}><Download size={16} /></button>
        {truncated && <span className="muted gfx__note">{t('Very long drawing: only the first part is shown.')}</span>}
      </figcaption>
    </figure>
  )
}
