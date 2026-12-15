import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'
import { LocateFixed, Maximize, Minus, Plus } from 'lucide-react'
import '../../../styles/codeverse.css'
import { WorldScene, type SceneProps, type Selection } from './WorldScene'
import { clampCamera, easeInOut, focusOn, isVisible, keyAction, lerpCamera, panBy, viewRect, zoomAt, ZOOM_MAX, ZOOM_MIN, type Camera } from './camera'
import { LANDMARKS, REGIONS, WORLD } from './regions'

export interface View { cx: number; cy: number; zoom: number }
interface Props extends Omit<SceneProps, 'layers' | 'svgRef'> {
  initialView: View | null
  onView: (v: View) => void
  /** short status message shown over the map (e.g. "Shard collected") */
  note: string | null
  toolbar?: ReactNode
}
const HOME: Camera = { cx: WORLD.w / 2, cy: WORLD.h / 2, zoom: 1 }
const posOf = (s: NonNullable<Selection>) => (s.kind === 'region' ? REGIONS[s.id] : LANDMARKS.find((l) => l.id === s.id)!)

/**
 * The interactive world map: a 2D camera over the 2.5D scene. Mouse and touch drag pan, wheel (with Ctrl/Cmd) and two-finger pinch zoom,
 * the keyboard pans and zooms, and selecting a place flies the camera there. The camera is applied straight to the SVG (viewBox + parallax
 * transforms), so dragging never re-renders React. All listeners and animation frames are cleaned up on unmount, and the camera jumps
 * instead of animating when the player prefers reduced motion.
 */
export function WorldMap({ initialView, onView, note, toolbar, ...scene }: Props) {
  const { t, selected } = scene
  const reduce = useReducedMotion()
  const host = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const far = useRef<SVGGElement>(null)
  const mid = useRef<SVGGElement>(null)
  const aspect = useRef(1.6)
  const cam = useRef<Camera>(initialView ? clampCamera(initialView, WORLD, 1.6) : HOME)
  const raf = useRef(0)
  const ptrs = useRef(new Map<number, { x: number; y: number; sx: number; sy: number }>())
  const gesture = useRef({ moved: false, lastDist: 0 })
  const [zoom, setZoom] = useState(() => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, initialView?.zoom ?? 1)))
  const [dragging, setDragging] = useState(false)
  const layers = useMemo(() => ({ far, mid }), [])

  const apply = useCallback((c: Camera) => {
    const k = clampCamera(c, WORLD, aspect.current)
    cam.current = k
    const r = viewRect(k, WORLD, aspect.current)
    svg.current?.setAttribute('viewBox', `${r.x.toFixed(2)} ${r.y.toFixed(2)} ${r.w.toFixed(2)} ${r.h.toFixed(2)}`)
    const dx = k.cx - WORLD.w / 2, dy = k.cy - WORLD.h / 2 // far layers move less than the world: parallax
    far.current?.setAttribute('transform', `translate(${(dx * 0.82).toFixed(1)} ${(dy * 0.82).toFixed(1)})`)
    mid.current?.setAttribute('transform', `translate(${(dx * 0.5).toFixed(1)} ${(dy * 0.5).toFixed(1)})`)
    setZoom((z) => (Math.abs(z - k.zoom) > 0.01 ? k.zoom : z))
  }, [])

  const flyTo = useCallback((target: Camera, ms = 650) => {
    cancelAnimationFrame(raf.current)
    const to = clampCamera(target, WORLD, aspect.current)
    if (reduce || ms <= 0) { apply(to); return }
    const from = cam.current, t0 = performance.now()
    const step = (now: number) => { const p = Math.min(1, (now - t0) / ms); apply(lerpCamera(from, to, easeInOut(p))); if (p < 1) raf.current = requestAnimationFrame(step) }
    raf.current = requestAnimationFrame(step)
  }, [apply, reduce])

  // measure the viewport; the view always keeps its aspect ratio
  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) { aspect.current = r.width / r.height; apply(cam.current) } }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [apply])

  // follow the selection (skipped on the first render: the restored camera is already where it should be)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    flyTo(selected ? focusOn(posOf(selected), selected.kind === 'region' ? 1.9 : 2.6, WORLD, aspect.current) : HOME)
  }, [selected, flyTo])

  // remember where the camera was; stop animating when leaving
  useEffect(() => () => { cancelAnimationFrame(raf.current); onView({ cx: cam.current.cx, cy: cam.current.cy, zoom: cam.current.zoom }) }, [onView])

  const toWorld = (cx: number, cy: number) => {
    const b = host.current!.getBoundingClientRect(), r = viewRect(cam.current, WORLD, aspect.current)
    return { x: r.x + ((cx - b.left) / b.width) * r.w, y: r.y + ((cy - b.top) / b.height) * r.h }
  }

  // Ctrl/Cmd + wheel (and trackpad pinch) zooms; a plain wheel still scrolls the page
  useEffect(() => {
    const el = host.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      cancelAnimationFrame(raf.current)
      apply(zoomAt(cam.current, Math.exp(-e.deltaY * 0.0025), toWorld(e.clientX, e.clientY), WORLD, aspect.current))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [apply])

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    cancelAnimationFrame(raf.current)
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY })
    gesture.current.moved = false
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; gesture.current.lastDist = Math.hypot(a.x - b.x, a.y - b.y) }
  }
  const onPointerMove = (e: PointerEvent) => {
    const p = ptrs.current.get(e.pointerId)
    if (!p) return
    const prev = { x: p.x, y: p.y }
    p.x = e.clientX; p.y = e.clientY
    if (ptrs.current.size === 1) {
      if (!gesture.current.moved) {
        if (Math.hypot(p.x - p.sx, p.y - p.sy) < 6) return // a click, not a drag
        gesture.current.moved = true
        host.current?.setPointerCapture(e.pointerId)
        setDragging(true)
      }
      const scale = viewRect(cam.current, WORLD, aspect.current).w / (host.current?.clientWidth || 1)
      apply(panBy(cam.current, -(p.x - prev.x) * scale, -(p.y - prev.y) * scale, WORLD, aspect.current))
    } else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      if (gesture.current.lastDist > 0 && dist > 0) apply(zoomAt(cam.current, dist / gesture.current.lastDist, toWorld((a.x + b.x) / 2, (a.y + b.y) / 2), WORLD, aspect.current))
      gesture.current.lastDist = dist
      gesture.current.moved = true
    }
  }
  const onPointerEnd = (e: PointerEvent) => {
    ptrs.current.delete(e.pointerId)
    if (ptrs.current.size === 0) setDragging(false)
    if (ptrs.current.size === 1) gesture.current.lastDist = 0
  }
  // a drag must not "click" the island it ended on
  const onClickCapture = (e: React.MouseEvent) => { if (gesture.current.moved) { e.stopPropagation(); e.preventDefault(); gesture.current.moved = false } }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const a = keyAction(e.key, viewRect(cam.current, WORLD, aspect.current))
    if (!a) return
    if (a.kind === 'close') { if (scene.selected) { e.preventDefault(); scene.onSelect(null) } else flyTo(HOME, 400); return }
    e.preventDefault()
    cancelAnimationFrame(raf.current)
    if (a.kind === 'pan') apply(panBy(cam.current, a.dx, a.dy, WORLD, aspect.current))
    else if (a.kind === 'zoom') apply(zoomAt(cam.current, a.factor, { x: cam.current.cx, y: cam.current.cy }, WORLD, aspect.current))
    else flyTo(HOME, 400)
  }
  // tabbing to a place that is off-screen brings it into view
  const onFocus = (e: FocusEvent) => {
    const el = (e.target as Element).closest?.('[data-x]')
    if (!el || !(e.target as Element).matches?.(':focus-visible')) return
    const p = { x: Number(el.getAttribute('data-x')), y: Number(el.getAttribute('data-y')) }
    if (!isVisible(viewRect(cam.current, WORLD, aspect.current), p, 110)) flyTo(focusOn(p, Math.max(cam.current.zoom, 1.5), WORLD, aspect.current), 450)
  }

  const step = (f: number) => { cancelAnimationFrame(raf.current); apply(zoomAt(cam.current, f, { x: cam.current.cx, y: cam.current.cy }, WORLD, aspect.current)) }
  const me = () => scene.onSelect({ kind: 'region', id: scene.playerRegion })

  return (
    <div className="cv-stage">
      <div ref={host} className={`cv-host${dragging ? ' is-drag' : ''}`} tabIndex={0} role="group" aria-roledescription={t('interactive map')} aria-label={t('World map. Use the arrow keys to move and plus and minus to zoom. Tab visits the places.')}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onClickCapture={onClickCapture} onKeyDown={onKeyDown} onFocus={onFocus}>
        <WorldScene {...scene} svgRef={svg} layers={layers} />
      </div>
      <div className="cv-vignette" aria-hidden="true" />
      <div className="cv-hud">
        <div className="cv-hud__group">{toolbar}</div>
        <div className="cv-hud__group" role="toolbar" aria-label={t('Map controls')}>
          <button type="button" className="cv-btn" onClick={() => step(1.35)} disabled={zoom >= ZOOM_MAX - 0.01} aria-label={t('Zoom in')} title={t('Zoom in')}><Plus size={18} /></button>
          <button type="button" className="cv-btn" onClick={() => step(1 / 1.35)} disabled={zoom <= ZOOM_MIN + 0.01} aria-label={t('Zoom out')} title={t('Zoom out')}><Minus size={18} /></button>
          <button type="button" className="cv-btn" onClick={() => { scene.onSelect(null); flyTo(HOME, 500) }} aria-label={t('Show the whole world')} title={t('Show the whole world')}><Maximize size={18} /></button>
          <button type="button" className="cv-btn" onClick={me} aria-label={t('Go to my region')} title={t('Go to my region')}><LocateFixed size={18} /></button>
        </div>
      </div>
      <p className="cv-hint" aria-hidden="true">{t('Drag to move · Ctrl + scroll or pinch to zoom · Arrow keys to move · Tab to visit places')}</p>
      {note && <div className="cv-note" role="status">{note}</div>}
    </div>
  )
}
