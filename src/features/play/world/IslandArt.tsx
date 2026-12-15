import { memo, type ReactNode } from 'react'
import type { RegionId } from '../mission/types'
import { Sprite } from '../components/Sprite'
import { Box, P, Slab, shade } from './iso'

/**
 * The art of the four regions, drawn as layered SVG in a 2.5D (isometric) style. Every scene is centred on (0, 0) and reacts to the
 * player's REAL progress (`cleared` = verified levels cleared in that region's game): more lights, restored buildings, powered machines.
 * The art never decides anything; it only shows what the progress summary says.
 */
const px = (gx: number, gy: number, z: number, size: number): [number, number] => { const p = P(gx, gy, z); return [p[0] - size / 2, p[1] - size] }

function Glow({ x, y, r, color, on, className }: { x: number; y: number; r: number; color: string; on: boolean; className?: string }) {
  return (
    <g className={on ? className : undefined} opacity={on ? 1 : 0.35}>
      <circle cx={x} cy={y} r={r * 2.2} fill={color} opacity={on ? 0.16 : 0} />
      <circle cx={x} cy={y} r={r} fill={on ? color : '#33415f'} stroke="rgba(0,0,0,.4)" strokeWidth="1" />
    </g>
  )
}

/** Windows on the two visible faces of a building (the faces are skewed by the 2:1 projection). */
function Windows({ gx, gy, w, d, h, z = 0, lit, tint, seed }: { gx: number; gy: number; w: number; d: number; h: number; z?: number; lit: boolean; tint: string; seed: number }) {
  const top = P(gx, gy + d, z + h), right = P(gx + w, gy + d, z + h)
  const rows = Math.max(1, Math.floor((h - 8) / 12))
  const win = (u: number, v: number, key: string, bright: boolean) => <rect key={key} x={u} y={v} width="5" height="6" fill={bright ? tint : '#26334f'} opacity={bright ? 0.95 : 0.7} />
  const left: ReactNode[] = [], rightFace: ReactNode[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < Math.floor((w - 4) / 9); c++) left.push(win(5 + c * 9, 6 + r * 12, `l${r}-${c}`, lit && ((r * 7 + c * 3 + seed) % 3 !== 0)))
    for (let c = 0; c < Math.floor((d - 4) / 9); c++) rightFace.push(win(5 + c * 9, 6 + r * 12, `r${r}-${c}`, lit && ((r * 5 + c * 4 + seed) % 3 !== 1)))
  }
  return (
    <>
      <g transform={`matrix(1 0.5 0 1 ${top[0]} ${top[1]})`}>{left}</g>
      <g transform={`matrix(1 -0.5 0 1 ${right[0]} ${right[1]})`}>{rightFace}</g>
    </>
  )
}

/* ───────────── REGION 01 · LOGIC ISLANDS: modular platforms, bridges, energy nodes, a gate ───────────── */
function LogicIslands({ cleared }: { cleared: number }) {
  const lit = Math.ceil(cleared / 2) // energy nodes that are on
  const plat = (gx: number, gy: number, w: number, z: number, color: string) => <Box key={`${gx}${gy}`} gx={gx} gy={gy} w={w} d={w} h={10} z={z} color={color} />
  const node = (gx: number, gy: number, z: number, i: number) => { const p = P(gx, gy, z + 12); return <Glow key={i} x={p[0]} y={p[1]} r={7} color="#35d0ff" on={i < lit} className="cv-pulse" /> }
  const hero = px(-72, -34, 10, 30), star = px(46, -74, 32, 28), flag = px(58, 56, 10, 30), lava = P(-22, 86, 0)
  return (
    <g>
      <Slab s={118} top="#17224a" rim="#2f5bd6" rock="#0a1230" tiles={6} />
      {/* bridges between the platforms */}
      <Box gx={-80} gy={-8} w={9} d={26} h={3} z={5} color="#6fa0ff" />
      <Box gx={-46} gy={-80} w={66} d={9} h={3} z={13} color="#6fa0ff" />
      <Box gx={-36} gy={46} w={66} d={9} h={3} z={5} color="#6fa0ff" />
      {plat(-102, -62, 56, 0, '#274a9c')}
      {plat(20, -102, 52, 22, '#2f5cc0')}
      {plat(-92, 18, 56, 4, '#2b55b0')}
      {plat(30, 26, 60, 0, '#3569d6')}
      {node(-82, -42, 10, 0)}{node(34, -86, 32, 1)}{node(-66, 36, 14, 2)}{node(70, 40, 10, 3)}
      <Sprite name="hero" x={hero[0]} y={hero[1]} size={30} />
      <Sprite name="star" x={star[0]} y={star[1]} size={28} />
      <Sprite name="flag" x={flag[0]} y={flag[1]} size={30} />
      <Sprite name="lava" x={lava[0] - 13} y={lava[1] - 13} size={26} />
      {/* the gate arch wakes up once four levels are cleared */}
      <Box gx={80} gy={-34} w={8} d={8} h={50} color="#3f6be0" />
      <Box gx={80} gy={-4} w={8} d={8} h={50} color="#3f6be0" />
      <Box gx={80} gy={-34} w={8} d={38} h={8} z={50} color={cleared >= 4 ? '#35d0ff' : '#3b4a72'} className={cleared >= 4 ? 'cv-pulse' : undefined} />
    </g>
  )
}

/* ───────────── REGION 02 · PYTHON FRONTIER: a research station in orbit ───────────── */
function PythonFrontier({ cleared }: { cleared: number }) {
  const ports = 8
  const ring = (i: number) => { const a = (i / ports) * Math.PI * 2; return [Math.cos(a) * 118, Math.sin(a) * 38 - 24] as const }
  return (
    <g transform="scale(1.22) translate(0 14)">
      <Slab s={78} top="#1d1b45" rim="#6d4bd6" rock="#0b0a26" tiles={4} thick={20} />
      {/* solar arrays */}
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(${side * 165} -62)`}>
          <polygon points="-34,-10 34,-30 34,6 -34,26" fill="#143a8a" stroke="#6fa0ff" strokeWidth="1.5" />
          {[-17, 0, 17].map((x) => <line key={x} x1={x} y1={-18 + x * 0.1} x2={x} y2={16 + x * 0.1} stroke="#6fa0ff" strokeWidth="1" opacity=".6" />)}
          <line x1={side * -34} y1="8" x2={side * -66} y2="18" stroke="#9fb0d6" strokeWidth="3" />
        </g>
      ))}
      {/* reactor core */}
      <g className="cv-pulse">
        <circle cx="0" cy="-34" r="70" fill="#8b5cf6" opacity={cleared > 0 ? 0.16 : 0.05} />
        <circle cx="0" cy="-34" r="42" fill="#35d0ff" opacity={cleared > 0 ? 0.14 : 0.04} />
      </g>
      <rect x="-30" y="-74" width="60" height="64" fill="#2b2f6e" stroke="#8cb6ff" strokeWidth="2" />
      <ellipse cx="0" cy="-10" rx="30" ry="10" fill="#1d2250" stroke="#8cb6ff" strokeWidth="2" />
      <ellipse cx="0" cy="-74" rx="30" ry="10" fill={cleared > 0 ? '#35d0ff' : '#3a4670'} stroke="#8cb6ff" strokeWidth="2" />
      {[-16, -2, 12].map((x, i) => <rect key={x} x={x - 3} y={-58 + i * 4} width="6" height="22" fill={cleared > i * 2 ? '#a78bfa' : '#363f6b'} />)}
      {/* ring module with lit ports */}
      <ellipse cx="0" cy="-24" rx="118" ry="38" fill="none" stroke="#6fa0ff" strokeWidth="5" opacity=".9" />
      <ellipse cx="0" cy="-24" rx="118" ry="38" fill="none" stroke="#0b1230" strokeWidth="1.5" strokeDasharray="3 9" />
      {Array.from({ length: ports }, (_, i) => { const [x, y] = ring(i); return <rect key={i} x={x - 5} y={y - 4} width="10" height="8" fill={i < cleared ? '#ffcf6b' : '#26334f'} stroke="#0b1230" strokeWidth="1" className={i < cleared ? 'cv-twinkle' : undefined} /> })}
      {/* antenna dish */}
      <line x1="62" y1="-6" x2="62" y2="-96" stroke="#9fb0d6" strokeWidth="3" />
      <path d="M 38 -108 Q 62 -84 86 -108" fill="none" stroke="#c7d6ff" strokeWidth="4" />
      <circle cx="62" cy="-100" r="3.5" fill="#db3a2f" className="cv-blink" />
      <Sprite name="robot" x={-92} y={-28} size={20} />
    </g>
  )
}

/* ───────────── REGION 03 · DEBUG CITY: a skyline that is repaired one building at a time ───────────── */
const CITY: { gx: number; gy: number; w: number; d: number; h: number }[] = [
  { gx: -100, gy: -62, w: 36, d: 34, h: 62 }, { gx: -52, gy: -66, w: 30, d: 30, h: 96 }, { gx: -10, gy: -62, w: 40, d: 34, h: 54 }, { gx: 40, gy: -66, w: 30, d: 32, h: 120 },
  { gx: -96, gy: -4, w: 34, d: 36, h: 80 }, { gx: -40, gy: 2, w: 38, d: 34, h: 44 }, { gx: 24, gy: -6, w: 36, d: 36, h: 70 }, { gx: 70, gy: 2, w: 30, d: 30, h: 52 },
]
function DebugCity({ cleared }: { cleared: number }) {
  return (
    <g>
      <Slab s={118} top="#12233f" rim="#35d0ff" rock="#08122a" tiles={8} />
      {[-10, 38, 70].map((t) => { const a = P(t, -118), b = P(t, 118); return <line key={t} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#35d0ff" strokeWidth="1.5" strokeDasharray="2 10" opacity=".35" /> })}
      {CITY.map((b, i) => {
        const fixed = i < cleared
        const color = fixed ? ['#2e5fd0', '#3a6fe0', '#2a53b8'][i % 3] : '#6a2733'
        return (
          <g key={i}>
            {!fixed && <g className="cv-flicker" opacity=".55" transform="translate(4 -1)"><Box {...b} color="#ff5c4d" stroke="none" /></g>}
            <Box {...b} color={color} />
            <Windows {...b} lit={fixed} tint={fixed ? '#ffe08a' : '#ff8f84'} seed={i} />
          </g>
        )
      })}
      {/* antennas: green when the city is mostly repaired */}
      {[{ gx: 52, gy: -56 }, { gx: -44, gy: -58 }].map((a, i) => { const t = P(a.gx + 12, a.gy + 12, i ? 106 : 132); return <g key={i}><line x1={t[0]} y1={t[1]} x2={t[0]} y2={t[1] - 28} stroke="#9fb0d6" strokeWidth="2" /><circle cx={t[0]} cy={t[1] - 30} r="3.5" fill={cleared >= 6 ? '#4cc779' : '#db3a2f'} className="cv-blink" /></g> })}
      <Sprite name="bug" x={P(-6, 78, 0)[0] - 15} y={P(-6, 78, 0)[1] - 30} size={30} />
    </g>
  )
}

/* ───────────── REGION 04 · ROBOT NEXUS: a factory with a conveyor, a robot arm and an energy tower ───────────── */
function RobotNexus({ cleared }: { cleared: number }) {
  const on = cleared > 0
  const a = P(-100, 22, 8), b = P(92, 22, 8)
  const arm = P(10, -30, 26)
  const smoke = P(-22, -79, 92)
  return (
    <g>
      <Slab s={118} top="#1b2438" rim="#f9ab00" rock="#0d1424" tiles={6} />
      <Box gx={-96} gy={-96} w={86} d={72} h={50} color="#3a4a6e" />
      <Windows gx={-96} gy={-96} w={86} d={72} h={50} lit={on} tint="#ffcf6b" seed={3} />
      <Box gx={-36} gy={-92} w={12} d={12} h={88} color="#4a5a82" />
      {[0, 1, 2].map((i) => <circle key={i} cx={smoke[0] + i * 6} cy={smoke[1] - 10 - i * 18} r={7 + i * 3} fill="#9fb0d6" opacity={on ? 0.28 - i * 0.07 : 0} className="cv-smoke" style={{ animationDelay: `${i * 0.9}s` }} />)}
      {/* conveyor */}
      <Box gx={-100} gy={10} w={196} d={24} h={6} color="#2b3552" />
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#f9ab00" strokeWidth="3" strokeDasharray="8 10" className={on ? 'cv-flow' : undefined} opacity={on ? 0.95 : 0.35} />
      <Sprite name="crystal" x={P(-62, 14, 6)[0] - 9} y={P(-62, 14, 6)[1] - 17} size={18} />
      <Sprite name="crystal" x={P(0, 14, 6)[0] - 9} y={P(0, 14, 6)[1] - 17} size={18} />
      <Sprite name="robot" x={P(52, 14, 6)[0] - 12} y={P(52, 14, 6)[1] - 22} size={24} />
      {/* robot arm */}
      <Box gx={0} gy={-40} w={20} d={20} h={26} color="#566488" />
      <g transform={`translate(${arm[0] + 6} ${arm[1]})`}>
        <g className={on ? 'cv-arm' : undefined}>
          <line x1="0" y1="0" x2="32" y2="-38" stroke="#f9ab00" strokeWidth="7" strokeLinecap="round" />
          <line x1="32" y1="-38" x2="62" y2="-6" stroke="#ffcf6b" strokeWidth="6" strokeLinecap="round" />
          <circle cx="0" cy="0" r="6" fill="#101418" /><circle cx="62" cy="-6" r="5" fill="#35d0ff" />
        </g>
      </g>
      {/* the charging dock and a press in the foreground */}
      <Box gx={-70} gy={62} w={52} d={36} h={5} color="#2f3b5e" />
      <Sprite name="dock" x={P(-52, 70, 5)[0] - 15} y={P(-52, 70, 5)[1] - 22} size={30} />
      <Box gx={30} gy={58} w={46} d={34} h={22} color="#4b3a6e" />
      <Windows gx={30} gy={58} w={46} d={34} h={22} lit={on} tint="#35d0ff" seed={5} />
      {/* energy tower: one cell per two cleared levels */}
      {[0, 1, 2, 3].map((i) => <Box key={i} gx={58} gy={-86} w={20} d={20} h={10} z={i * 12} color={i < Math.ceil(cleared / 2) ? '#3fbf6a' : '#2a3350'} />)}
      <Sprite name="battery" x={P(68, -76, 54)[0] - 10} y={P(68, -76, 54)[1] - 18} size={20} />
    </g>
  )
}

export const IslandArt = memo(function IslandArt({ id, cleared }: { id: RegionId; cleared: number }) {
  return id === 'logic-islands' ? <LogicIslands cleared={cleared} /> : id === 'python-frontier' ? <PythonFrontier cleared={cleared} /> : id === 'debug-city' ? <DebugCity cleared={cleared} /> : <RobotNexus cleared={cleared} />
})

/** Small floating structures for the optional landmarks. */
export const LandmarkArt = memo(function LandmarkArt({ id, open }: { id: string; open: boolean }) {
  const c = open ? '#35d0ff' : '#4a5578'
  if (id === 'byte-factory') {
    return (
      <g>
        <Slab s={34} top="#2a1630" rim="#db3a2f" rock="#120a1a" thick={14} />
        <Box gx={-14} gy={-14} w={28} d={28} h={22} color="#8a2a3a" />
        <circle cx="0" cy="-30" r="9" fill="#ff5c4d" stroke="#fff" strokeWidth="2" className="cv-pulse" />
      </g>
    )
  }
  return (
    <g>
      <Slab s={26} top="#16204a" rim={c} rock="#0a1230" thick={12} />
      <Box gx={-7} gy={-7} w={14} d={14} h={id === 'beacon-spire' ? 40 : 22} color={open ? '#2f5cc0' : '#2a3350'} />
      <circle cx="0" cy={id === 'beacon-spire' ? -48 : -30} r="5" fill={c} className={open ? 'cv-pulse' : undefined} />
      {!open && <path d="M -7 -12 v-6 a7 7 0 0 1 14 0 v6 z" fill="#c3cad8" transform="translate(0 -6)" />}
    </g>
  )
})

export const accentOf = (id: RegionId) => ({ 'logic-islands': '#4f8dff', 'python-frontier': '#a78bfa', 'debug-city': '#35d0ff', 'robot-nexus': '#f9ab00' }[id])
export { shade }
