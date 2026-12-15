/**
 * 2D camera for the world map. Pure maths (no DOM): the component applies the result to the SVG viewBox.
 * The camera looks at (cx, cy) in world units at `zoom` (1 = the whole world fits; 3 = three times closer). The visible rectangle always
 * keeps its aspect ratio equal to the viewport's, so nothing is ever stretched.
 */
export interface Camera { cx: number; cy: number; zoom: number }
export interface Size { w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
export const ZOOM_MIN = 1
export const ZOOM_MAX = 3

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The view size at zoom 1: the smallest rectangle with the viewport's aspect ratio that contains the whole world. */
export function baseView(world: Size, aspect: number): Size {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : world.w / world.h
  return a >= world.w / world.h ? { w: world.h * a, h: world.h } : { w: world.w, h: world.w / a }
}

export function viewRect(cam: Camera, world: Size, aspect: number): Rect {
  const b = baseView(world, aspect)
  const w = b.w / cam.zoom, h = b.h / cam.zoom
  return { x: cam.cx - w / 2, y: cam.cy - h / 2, w, h }
}

/** Keeps the zoom in range and the visible rectangle inside the world (centred on an axis where the view is larger than the world). */
export function clampCamera(cam: Camera, world: Size, aspect: number): Camera {
  const zoom = clamp(Number.isFinite(cam.zoom) ? cam.zoom : 1, ZOOM_MIN, ZOOM_MAX)
  const b = baseView(world, aspect)
  const w = b.w / zoom, h = b.h / zoom
  const fit = (c: number, view: number, total: number) => (view >= total ? total / 2 : clamp(Number.isFinite(c) ? c : total / 2, view / 2, total - view / 2))
  return { cx: fit(cam.cx, w, world.w), cy: fit(cam.cy, h, world.h), zoom }
}

export const panBy = (cam: Camera, dx: number, dy: number, world: Size, aspect: number) => clampCamera({ ...cam, cx: cam.cx + dx, cy: cam.cy + dy }, world, aspect)

/** Zooms by `factor` while the world point under `focus` stays under the same screen position. */
export function zoomAt(cam: Camera, factor: number, focus: { x: number; y: number }, world: Size, aspect: number): Camera {
  const zoom = clamp(cam.zoom * factor, ZOOM_MIN, ZOOM_MAX)
  const k = cam.zoom / zoom
  return clampCamera({ cx: focus.x - (focus.x - cam.cx) * k, cy: focus.y - (focus.y - cam.cy) * k, zoom }, world, aspect)
}

export const focusOn = (p: { x: number; y: number }, zoom: number, world: Size, aspect: number): Camera => clampCamera({ cx: p.x, cy: p.y, zoom }, world, aspect)
export const lerpCamera = (a: Camera, b: Camera, t: number): Camera => ({ cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, zoom: a.zoom + (b.zoom - a.zoom) * t })
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** True when the whole point (with a margin) is inside the visible rectangle. */
export const isVisible = (r: Rect, p: { x: number; y: number }, margin = 0) => p.x >= r.x + margin && p.x <= r.x + r.w - margin && p.y >= r.y + margin && p.y <= r.y + r.h - margin

export type KeyAction = { kind: 'pan'; dx: number; dy: number } | { kind: 'zoom'; factor: number } | { kind: 'reset' } | { kind: 'close' }
/** Keyboard mapping of the map (arrows pan by a fraction of the view, + / - zoom, 0 resets, Escape closes). */
export function keyAction(key: string, view: Rect): KeyAction | null {
  const step = 0.18
  switch (key) {
    case 'ArrowLeft': return { kind: 'pan', dx: -view.w * step, dy: 0 }
    case 'ArrowRight': return { kind: 'pan', dx: view.w * step, dy: 0 }
    case 'ArrowUp': return { kind: 'pan', dx: 0, dy: -view.h * step }
    case 'ArrowDown': return { kind: 'pan', dx: 0, dy: view.h * step }
    case '+': case '=': return { kind: 'zoom', factor: 1.35 }
    case '-': case '_': return { kind: 'zoom', factor: 1 / 1.35 }
    case '0': return { kind: 'reset' }
    case 'Escape': return { kind: 'close' }
    default: return null
  }
}
