import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Full-screen celebration: pixel fireworks (rockets that climb, explode and fall) plus confetti cannons.
 * Everything is drawn on one canvas with time-based physics, so it runs at the same speed on 60 Hz and 144 Hz screens, and it is
 * skipped completely when the person asked for reduced motion.
 */
export type CelebrationKind = 'course' | 'certificate'

const PALETTE = ['#015fff', '#8cb6ff', '#db3a2f', '#f9ab00', '#1e8e3e', '#00e0f0', '#ff2bd6', '#ffffff']

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; gravity: number; drag: number; twinkle: boolean }
interface Rocket { x: number; y: number; vx: number; vy: number; targetY: number; color: string; trail: number }
interface Chip { x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; vr: number; color: string; sway: number; swayV: number; life: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

function play(canvas: HTMLCanvasElement, kind: CelebrationKind, onDone: () => void): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) { onDone(); return () => undefined }
  let W = 0, H = 0, dpr = 1
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = window.innerWidth; H = window.innerHeight
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`
  }
  resize()
  window.addEventListener('resize', resize)

  const sparks: Spark[] = []
  const rockets: Rocket[] = []
  const chips: Chip[] = []
  const big = kind === 'certificate'
  const duration = big ? 7.5 : 5.2          // seconds during which new fireworks are launched
  let elapsed = 0, nextRocket = 0.15, last = performance.now(), raf = 0, cannons = 0

  const launch = (x = rand(W * 0.12, W * 0.88)) => {
    const targetY = rand(H * 0.14, H * 0.46)
    const t = rand(0.85, 1.25)
    rockets.push({ x, y: H + 8, vx: rand(-40, 40), vy: -((H + 8 - targetY) / t), targetY, color: pick(PALETTE), trail: 0 })
  }

  const burst = (x: number, y: number, color: string) => {
    const n = big ? 78 : 58
    const ring = Math.random() < 0.4
    const second = pick(PALETTE)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.04, 0.04)
      const sp = ring ? rand(210, 235) : rand(60, 300)
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(1.0, 1.7), size: rand(4, 8), color: i % 3 === 0 ? second : color, gravity: 190, drag: 1.7, twinkle: Math.random() < 0.35 })
    }
    for (let i = 0; i < 10; i++) sparks.push({ x, y, vx: rand(-40, 40), vy: rand(-40, 40), life: 0, max: rand(0.25, 0.45), size: rand(10, 16), color: '#ffffff', gravity: 0, drag: 6, twinkle: false })
  }

  const cannon = (side: 'l' | 'r') => {
    const x = side === 'l' ? -10 : W + 10
    const base = side === 'l' ? -Math.PI / 3.2 : -Math.PI + Math.PI / 3.2
    for (let i = 0; i < (big ? 70 : 46); i++) {
      const a = base + rand(-0.5, 0.5)
      const sp = rand(520, 1050)
      chips.push({ x, y: H + 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, w: rand(7, 13), h: rand(4, 8), rot: rand(0, 6.28), vr: rand(-9, 9), color: pick(PALETTE), sway: rand(0, 6.28), swayV: rand(2, 5), life: 0 })
    }
  }

  const rain = () => {
    for (let i = 0; i < 4; i++) chips.push({ x: rand(0, W), y: -12, vx: rand(-30, 30), vy: rand(60, 140), w: rand(7, 12), h: rand(4, 8), rot: rand(0, 6.28), vr: rand(-6, 6), color: pick(PALETTE), sway: rand(0, 6.28), swayV: rand(2, 4), life: 0 })
  }

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    elapsed += dt

    if (elapsed < duration) {
      nextRocket -= dt
      while (nextRocket <= 0) { launch(); if (big && Math.random() < 0.4) launch(); nextRocket += rand(0.22, 0.5) }
      if (elapsed > 0.1 && cannons === 0) { cannon('l'); cannon('r'); cannons = 1 }
      if (big && elapsed > 2.4 && cannons === 1) { cannon('l'); cannon('r'); cannons = 2 }
      if (elapsed > 0.8 && elapsed < duration - 1.2) rain()
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]
      r.x += r.vx * dt; r.y += r.vy * dt; r.vy += 160 * dt
      r.trail += dt
      if (r.trail > 0.012) { r.trail = 0; sparks.push({ x: r.x, y: r.y, vx: rand(-14, 14), vy: rand(10, 40), life: 0, max: rand(0.35, 0.6), size: rand(3, 5), color: r.color, gravity: 40, drag: 2, twinkle: false }) }
      ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(r.x) - 3, Math.round(r.y) - 3, 6, 6)
      if (r.vy >= -30 || r.y <= r.targetY) { burst(r.x, r.y, r.color); rockets.splice(i, 1) }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      s.life += dt
      if (s.life >= s.max) { sparks.splice(i, 1); continue }
      const k = Math.exp(-s.drag * dt)
      s.vx *= k; s.vy = s.vy * k + s.gravity * dt
      s.x += s.vx * dt; s.y += s.vy * dt
      const a = 1 - s.life / s.max
      if (s.twinkle && Math.floor(s.life * 22) % 2 === 0) continue
      ctx.globalAlpha = Math.min(1, a * 1.6)
      ctx.fillStyle = s.color
      const z = Math.max(2, Math.round(s.size * (0.55 + 0.45 * a)))
      ctx.fillRect(Math.round(s.x - z / 2), Math.round(s.y - z / 2), z, z) // square "pixels", like the rest of the site
    }
    ctx.globalAlpha = 1

    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i]
      c.life += dt
      c.vx *= Math.exp(-1.4 * dt); c.vy = c.vy * Math.exp(-1.6 * dt) + 230 * dt
      c.sway += c.swayV * dt
      c.x += (c.vx + Math.sin(c.sway) * 38) * dt; c.y += c.vy * dt; c.rot += c.vr * dt
      if (c.y > H + 30 || c.life > 9) { chips.splice(i, 1); continue }
      ctx.save()
      ctx.translate(c.x, c.y); ctx.rotate(c.rot)
      ctx.scale(1, Math.cos(c.sway * 1.7)) // fluttering
      ctx.fillStyle = c.color
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h)
      ctx.restore()
    }

    if (elapsed >= duration && rockets.length === 0 && sparks.length === 0 && chips.length === 0) { cleanup(); onDone(); return }
    raf = requestAnimationFrame(frame)
  }

  const cleanup = () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); ctx.clearRect(0, 0, canvas.width, canvas.height) }
  raf = requestAnimationFrame(frame)
  return cleanup
}

interface Ctx { celebrate: (kind?: CelebrationKind) => void }
const CelebrationCtx = createContext<Ctx>({ celebrate: () => undefined })
export const useCelebration = () => useContext(CelebrationCtx)

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState<{ id: number; kind: CelebrationKind } | null>(null)
  const idRef = useRef(0)
  const celebrate = useCallback((kind: CelebrationKind = 'course') => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('no-motion')
    if (reduce) return
    setRun({ id: ++idRef.current, kind })
  }, [])
  const value = useMemo(() => ({ celebrate }), [celebrate])
  return (
    <CelebrationCtx.Provider value={value}>
      {children}
      {run && <Stage key={run.id} kind={run.kind} onDone={() => setRun((r) => (r && r.id === run.id ? null : r))} />}
    </CelebrationCtx.Provider>
  )
}

function Stage({ kind, onDone }: { kind: CelebrationKind; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => { const c = ref.current; return c ? play(c, kind, () => done.current()) : undefined }, [kind])
  return createPortal(<canvas ref={ref} className="celebration" aria-hidden="true" />, document.body)
}
