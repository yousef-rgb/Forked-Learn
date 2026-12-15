import { memo, useMemo, type CSSProperties, type KeyboardEvent, type Ref } from 'react'
import type { PlaySummary } from '../types'
import type { RegionId } from '../mission/types'
import { IslandArt, LandmarkArt, accentOf } from './IslandArt'
import { LANDMARKS, REGION_LIST, STATE_TEXT, SHARDS, WORLD, gateProgress, landmarkUnlocked, regionProgress, shardVisible, worldCompletion, type Beacon, type RegionState } from './regions'
import { GAMES } from '../games/registry'

export type Selection = { kind: 'region'; id: RegionId } | { kind: 'landmark'; id: string } | null
type T = (key: string, vars?: Record<string, string | number>) => string

export interface SceneProps {
  summary: PlaySummary
  selected: Selection
  collected: ReadonlySet<string>
  beacon: Beacon
  playerRegion: RegionId
  daily: { region: RegionId; level: number }
  t: T
  onSelect: (s: Selection) => void
  onCollect: (shardId: string) => void
  /** refs the camera moves for the parallax effect */
  layers?: { far: Ref<SVGGElement>; mid: Ref<SVGGElement> }
  svgRef?: Ref<SVGSVGElement>
}


/** Deterministic star field (no Math.random: the map looks the same on every visit and in every test). */
function stars() {
  let a = 20261123
  const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 }
  return Array.from({ length: 110 }, (_, i) => ({ x: -700 + r() * 3000, y: -450 + r() * 1900, s: 0.8 + r() * 2.1, tw: i % 4 === 0, d: r() * 4 }))
}
const STARS = stars()
const DEBRIS = Array.from({ length: 9 }, (_, i) => ({ x: -300 + ((i * 397) % 2100), y: -150 + ((i * 251) % 1250), s: 10 + (i % 3) * 6, d: i * 0.7 }))

const activate = (fn: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() } }

const Backdrop = memo(function Backdrop({ far, mid }: { far?: Ref<SVGGElement>; mid?: Ref<SVGGElement> }) {
  return (
    <>
      <defs>
        <linearGradient id="cv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060a18" /><stop offset="0.55" stopColor="#0b1430" /><stop offset="1" stopColor="#0e1c44" /></linearGradient>
        <radialGradient id="cv-neb1"><stop offset="0" stopColor="#6d4bd6" stopOpacity="0.38" /><stop offset="1" stopColor="#6d4bd6" stopOpacity="0" /></radialGradient>
        <radialGradient id="cv-neb2"><stop offset="0" stopColor="#015fff" stopOpacity="0.34" /><stop offset="1" stopColor="#015fff" stopOpacity="0" /></radialGradient>
        <radialGradient id="cv-core"><stop offset="0" stopColor="#35d0ff" stopOpacity="0.5" /><stop offset="1" stopColor="#35d0ff" stopOpacity="0" /></radialGradient>
        <pattern id="cv-grid" width="80" height="40" patternUnits="userSpaceOnUse"><path d="M 0 0 L 40 20 L 80 0 M 0 40 L 40 20 L 80 40" fill="none" stroke="#8cb6ff" strokeOpacity="0.07" strokeWidth="1" /></pattern>
      </defs>
      <rect x="-1000" y="-700" width="3600" height="2400" fill="url(#cv-sky)" />
      <g ref={far}>
        <circle cx="300" cy="150" r="520" fill="url(#cv-neb1)" /><circle cx="1500" cy="800" r="560" fill="url(#cv-neb2)" /><circle cx="900" cy="-60" r="360" fill="url(#cv-neb2)" opacity=".7" />
        {STARS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.s} fill="#dbe6ff" opacity={0.35 + (i % 5) * 0.1} className={s.tw ? 'cv-twinkle' : undefined} style={s.tw ? { animationDelay: `${s.d}s` } : undefined} />)}
      </g>
      <g ref={mid}>
        <rect x="-600" y="260" width="2800" height="900" fill="url(#cv-grid)" />
        {DEBRIS.map((d, i) => <g key={i} className="cv-drift" style={{ animationDelay: `${d.d}s` }}><polygon points={`${d.x},${d.y} ${d.x + d.s},${d.y + d.s / 2} ${d.x},${d.y + d.s} ${d.x - d.s},${d.y + d.s / 2}`} fill="#1d2d5c" stroke="#35d0ff" strokeOpacity=".35" /></g>)}
      </g>
    </>
  )
})

const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => `M ${a.x} ${a.y + 20} Q ${(a.x + b.x) / 2} ${(a.y + b.y) / 2 + 60} ${b.x} ${b.y + 20}`

export const WorldScene = memo(function WorldScene(p: SceneProps) {
  const { summary, selected, t } = p
  const regions = useMemo(() => REGION_LIST.map((def) => ({ def, prog: regionProgress(summary, def) })), [summary])
  const pct = worldCompletion(summary)
  const core = { x: 800, y: 520 }
  const ring = 2 * Math.PI * 52

  const regionLabel = (name: string, state: RegionState, done: number) => t('{name}, {state}, {done} of {total} levels cleared', { name: t(name), state: t(STATE_TEXT[state]), done, total: 8 })

  return (
    <svg ref={p.svgRef} className="cv-svg" viewBox={`0 0 ${WORLD.w} ${WORLD.h}`} role="group" aria-label={t('The Codeverse world map')} preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
      <Backdrop far={p.layers?.far} mid={p.layers?.mid} />

      {/* roads between the regions; they light up where the player has been */}
      <g fill="none" strokeLinecap="round">
        {regions.map(({ def }, i) => {
          const next = regions[(i + 1) % regions.length]
          const live = regionProgress(summary, def).cleared > 0 || next.prog.cleared > 0
          return <path key={def.id} d={curve(def, next.def)} stroke={live ? '#35d0ff' : '#2a3a66'} strokeWidth={live ? 5 : 3} strokeDasharray="14 16" opacity={live ? 0.85 : 0.6} className={live ? 'cv-flow' : undefined} />
        })}
        {regions.map(({ def }) => <path key={`s${def.id}`} d={`M ${core.x} ${core.y} L ${def.x} ${def.y + 30}`} stroke="#4f8dff" strokeOpacity=".28" strokeWidth="2" strokeDasharray="3 12" />)}
      </g>

      {/* the Core: total verified completion of the world */}
      <g role="img" aria-label={t('World {pct}% complete', { pct })} transform={`translate(${core.x} ${core.y})`}>
        <circle r="120" fill="url(#cv-core)" className="cv-pulse" />
        <ellipse rx="74" ry="37" cy="14" fill="#0a1230" stroke="#35d0ff" strokeOpacity=".6" strokeWidth="2" />
        <circle r="52" fill="#0b1636" stroke="#1f2f66" strokeWidth="9" />
        <circle r="52" fill="none" stroke={pct >= 100 ? '#ffcf6b' : '#35d0ff'} strokeWidth="9" strokeDasharray={`${(ring * pct) / 100} ${ring}`} transform="rotate(-90)" strokeLinecap="butt" />
        <text className="cv-core__pct" textAnchor="middle" dy="8">{pct}%</text>
        <text className="cv-core__name" textAnchor="middle" y="84">{t('Codeverse Core')}</text>
      </g>

      {/* optional landmarks */}
      {LANDMARKS.map((l) => {
        const open = landmarkUnlocked(summary, l)
        const sel = selected?.kind === 'landmark' && selected.id === l.id
        const gp = l.gate ? gateProgress(summary, l.gate) : null
        return (
          <g key={l.id} className={`cv-landmark ${open ? 'is-open' : 'is-locked'} ${sel ? 'is-selected' : ''}`} transform={`translate(${l.x} ${l.y})`} role="button" tabIndex={0} aria-pressed={sel} data-x={l.x} data-y={l.y}
            aria-label={open ? t('{name}, optional location', { name: t(l.name) }) : t('{name}, locked. Clear {n} levels of {game} to unlock it.', { name: t(l.name), n: l.gate?.levels ?? 0, game: t(GAMES[l.gate?.game ?? 'logic-quest'].title) })}
            onClick={() => p.onSelect({ kind: 'landmark', id: l.id })} onKeyDown={activate(() => p.onSelect({ kind: 'landmark', id: l.id }))}>
            <polygon className="cv-hit" fill="none" pointerEvents="all" points="-70,0 0,-48 70,0 0,48" />
            <g className="cv-bob"><LandmarkArt id={l.id} open={open} /></g>
            <polygon className="cv-ring" points="-62,16 0,-15 62,16 0,47" fill="none" />
            <text className="cv-label cv-label--small" textAnchor="middle" y="66">{t(l.name)}{gp && !open ? ` ${gp.value}/${gp.goal}` : ''}</text>
          </g>
        )
      })}

      {/* the four regions */}
      {regions.map(({ def, prog }, ri) => {
        const sel = selected?.kind === 'region' && selected.id === def.id
        const accent = accentOf(def.id)
        const isDaily = p.daily.region === def.id
        return (
          <g key={def.id} className={`cv-island is-${prog.state} ${sel ? 'is-selected' : ''}`} transform={`translate(${def.x} ${def.y})`} style={{ '--accent': accent } as CSSProperties}
            role="button" tabIndex={0} aria-pressed={sel} data-x={def.x} data-y={def.y} aria-label={regionLabel(def.name, prog.state, prog.cleared)}
            onClick={() => p.onSelect({ kind: 'region', id: def.id })} onKeyDown={activate(() => p.onSelect({ kind: 'region', id: def.id }))}>
            <g transform="scale(0.8)">
            <polygon className="cv-hit" fill="none" pointerEvents="all" points="-290,40 0,-150 290,40 0,230" />
            <ellipse className="cv-shadow" cx="0" cy="210" rx="210" ry="34" fill="#000" opacity=".35" />
            <g className="cv-bob" style={{ animationDelay: `${ri * 1.3}s` }}><g className="cv-art"><IslandArt id={def.id} cleared={prog.cleared} /></g></g>
            <polygon className="cv-ring" points="-262,34 0,-132 262,34 0,200" fill="none" stroke={accent} />

            {/* plate: name + one pixel per level */}
            <g transform="translate(0 232)">
              <rect className="cv-plate" x="-124" y="-36" width="248" height="62" fill="#0c1532" stroke="#d5e3ff" strokeWidth="3" />
              <text className="cv-label" textAnchor="middle" y="-8">{t(def.name)}</text>
              {Array.from({ length: 8 }, (_, i) => <rect key={i} className={i < prog.cleared ? 'cv-pip is-on' : 'cv-pip'} x={-52 + i * 14} y="4" width="10" height="10" />)}
            </g>
            {prog.state === 'locked' && <path className="cv-badge" transform="translate(150 -120) scale(2.2)" d="M -7 2 v-6 a7 7 0 0 1 14 0 v6 h2 v12 h-18 v-12 z" />}
            {(prog.state === 'completed' || prog.state === 'mastered') && (
              <g transform="translate(168 -110)" className="cv-badge-star"><circle r="24" fill={prog.state === 'mastered' ? '#ffcf6b' : '#4cc779'} stroke="#101418" strokeWidth="3" />
                {prog.state === 'mastered' ? <path d="M -13 8 L -15 -8 L -6 0 L 0 -12 L 6 0 L 15 -8 L 13 8 Z" fill="#101418" /> : <path d="M -10 1 L -3 8 L 11 -7" fill="none" stroke="#101418" strokeWidth="5" />}</g>
            )}
            {isDaily && (
              <g transform="translate(-170 -118)" className="cv-daily"><rect x="-46" y="-16" width="92" height="30" fill="#f9ab00" stroke="#101418" strokeWidth="3" /><text className="cv-label cv-label--dark" textAnchor="middle" y="5">{t('DAILY')}</text></g>
            )}
            {p.playerRegion === def.id && (
              <g transform="translate(0 -150)" className="cv-player" role="img" aria-label={t('You are here')}>
                <ellipse cx="0" cy="34" rx="18" ry="6" fill="#000" opacity=".35" />
                <g className="cv-hover"><polygon className={p.beacon.id === 'aurora' ? 'cv-aurora' : undefined} points="0,-34 16,-12 0,10 -16,-12" fill={p.beacon.color} stroke="#fff" strokeWidth="3" /><polygon points="0,-34 16,-12 0,-12" fill="#fff" opacity=".35" /></g>
              </g>
            )}
            </g>
          </g>
        )
      })}

      {/* discoverable shards */}
      {SHARDS.filter((s) => shardVisible(summary, s) && !p.collected.has(s.id)).map((s) => (
        <g key={s.id} className="cv-shard" transform={`translate(${s.x} ${s.y})`} role="button" tabIndex={0} data-x={s.x} data-y={s.y} aria-label={t('Collect {name}', { name: t(s.name) })}
          onClick={() => p.onCollect(s.id)} onKeyDown={activate(() => p.onCollect(s.id))}>
          <circle className="cv-hit" fill="none" pointerEvents="all" r="34" />
          <g className="cv-hover"><polygon points="0,-16 10,0 0,16 -10,0" fill="#9ff3ff" stroke="#fff" strokeWidth="2" /><polygon points="0,-16 10,0 0,0" fill="#fff" opacity=".5" /></g>
          <circle className="cv-ring" r="22" fill="none" />
        </g>
      ))}
      <title>{t('The Codeverse world map')}</title>
    </svg>
  )
})

