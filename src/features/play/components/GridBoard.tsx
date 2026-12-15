import { useMemo } from 'react'
import { key, parseMap, type Frame, type GridLevel, type Mode } from '../engine/grid'
import { Sprite } from './Sprite'

const S = 16

/** Draws one frame of a grid level. It never decides anything: position, direction and pickups all come from the engine's frame. */
export function GridBoard({ level, mode, frame, angle, tick, label, ghost }: { level: GridLevel; mode: Mode; frame: Frame; angle: number; tick: number; label: string; /** predicted route (cells) drawn as a dotted line */ ghost?: { x: number; y: number }[] | null }) {
  const m = useMemo(() => parseMap(level.map), [level.map])
  const base = useMemo(() => (
    <>
      {Array.from({ length: m.w * m.h }, (_, i) => {
        const x = i % m.w, y = Math.floor(i / m.w), k = key(x, y)
        return <Sprite key={i} name={m.walls.has(k) ? 'wall' : m.lava.has(k) ? 'lava' : 'floor'} x={x * S} y={y * S} size={S} />
      })}
      <Sprite name={mode === 'quest' ? 'flag' : 'dock'} x={m.goal.x * S} y={m.goal.y * S} size={S} />
    </>
  ), [m, mode])
  const collected = new Set(frame.collected)
  const recharged = new Set(frame.recharged)
  const items = [...(mode === 'quest' ? m.stars : m.crystals)].filter((k) => !collected.has(k))
  const batteries = mode === 'robot' ? [...m.batteries].filter((k) => !recharged.has(k)) : []
  const at = (k: string) => k.split(',').map(Number) as [number, number]
  const flash = frame.event === 'collect' || frame.event === 'recharge'

  return (
    <svg className={`pl-board pl-board--${frame.event}`} viewBox={`0 0 ${m.w * S} ${m.h * S}`} style={{ maxWidth: Math.min(m.w * 64, 640), aspectRatio: `${m.w} / ${m.h}` }} role="img" aria-label={label} shapeRendering="crispEdges">
      {base}
      {items.map((k) => { const [x, y] = at(k); return <Sprite key={k} name={mode === 'quest' ? 'star' : 'crystal'} x={x * S} y={y * S} size={S} /> })}
      {batteries.map((k) => { const [x, y] = at(k); return <Sprite key={k} name="battery" x={x * S} y={y * S} size={S} /> })}
      {ghost && ghost.length > 1 && <polyline className="pl-ghost" points={ghost.map((p) => `${p.x * S + S / 2},${p.y * S + S / 2}`).join(' ')} />}
      {flash && <rect key={tick} className="pl-pop" x={frame.x * S} y={frame.y * S} width={S} height={S} />}
      <g className="pl-actor" style={{ transform: `translate(${frame.x * S}px, ${frame.y * S}px)` }}>
        <g className="pl-actor__turn" style={{ transform: `rotate(${angle}deg)` }}>
          <rect width={S} height={S} fill="transparent" />
          <Sprite name={mode === 'quest' ? 'hero' : 'robot'} size={S} />
        </g>
      </g>
    </svg>
  )
}
