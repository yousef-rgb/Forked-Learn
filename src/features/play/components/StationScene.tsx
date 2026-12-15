import type { ReactElement } from 'react'
import '../../../styles/codeverse.css'
import type { Scene, Snapshot, StationFrame } from '../gameplay/station'
import { OVERHEAT } from '../gameplay/station'

type T = (key: string, vars?: Record<string, string | number>) => string
const INK = '#c3cfe8'
const mono = { fontFamily: 'monospace', fontSize: 14, fill: INK } as const

/**
 * Draws one frame of the station simulation. It only DISPLAYS what `simulate` produced (which cells are on, which burned, which doors
 * breached, what was sent or ordered); it never decides an outcome, so what the player sees is exactly what was judged.
 */
export function StationScene({ scene, snap, frame, t }: { scene: Scene; snap: Snapshot; frame: StationFrame; t: T }) {
  const hot = (id: number) => frame.target === id && frame.effect !== 'message'
  let body: ReactElement
  if (scene === 'reactor') {
    const n = snap.cells.length, gap = Math.min(76, 600 / n)
    body = (
      <g>
        <rect x="14" y="150" width="612" height="10" fill="#1a2650" /><rect x="14" y="248" width="612" height="8" fill="#1a2650" />
        {snap.cells.map((c, i) => {
          const x = 320 - (n * gap) / 2 + i * gap + (gap - 46) / 2
          const on = frame.on.includes(c.id), burned = frame.burned.includes(c.id)
          return (
            <g key={c.id} transform={`translate(${x} 70)`}>
              {on && <circle cx="23" cy="82" r="44" fill="#35d0ff" opacity=".18" className="cv-pulse" />}
              <rect width="46" height="140" fill={burned ? '#2b1216' : on ? '#12627a' : '#232e54'} stroke={hot(c.id) ? '#fff' : burned ? '#ff5c4d' : on ? '#35d0ff' : '#3a4a7e'} strokeWidth={hot(c.id) ? 4 : 3} />
              <rect x="9" y="22" width="28" height="92" fill={burned ? '#120709' : on ? '#35d0ff' : '#101831'} opacity={on ? 0.9 : 1} />
              {burned && <path d="M 8 30 L 38 108 M 38 30 L 8 108" stroke="#ff5c4d" strokeWidth="4" />}
              <text x="23" y="-8" textAnchor="middle" style={mono}>#{c.id}</text>
              <text x="23" y="160" textAnchor="middle" style={{ ...mono, fill: c.temp >= OVERHEAT ? '#ff8f84' : INK }}>{c.temp}°</text>
              <rect x="0" y="168" width="46" height="5" fill={c.temp >= OVERHEAT ? '#ff5c4d' : '#4cc779'} />
            </g>
          )
        })}
        <text x="20" y="34" style={{ ...mono, fontSize: 15 }}>{t('Reactor')}: {frame.on.length} / {n} {t('online')}{frame.burned.length ? ` · ${frame.burned.length} ${t('burned out')}` : ''}</text>
      </g>
    )
  } else if (scene === 'airlock') {
    const n = snap.doors.length, w = 112
    body = (
      <g>
        {snap.doors.map((d, i) => {
          const x = 320 - (n * w) / 2 + i * w + 8
          const open = frame.open.includes(d.id), breach = frame.breached.includes(d.id)
          const shift = open ? 12 : 0
          return (
            <g key={d.id} transform={`translate(${x} 60)`}>
              <rect width="92" height="170" fill={breach ? '#4a1018' : '#101831'} stroke={hot(d.id) ? '#fff' : breach ? '#ff5c4d' : open ? '#4cc779' : '#3a4a7e'} strokeWidth={hot(d.id) ? 5 : 3} />
              <rect x={4 - shift} y="4" width="42" height="162" fill="#2a3a78" className="cv-lamp" /><rect x={46 + shift} y="4" width="42" height="162" fill="#2a3a78" className="cv-lamp" />
              {breach && <path d="M 4 4 L 88 166 M 88 4 L 4 166" stroke="#ff5c4d" strokeWidth="5" className="cv-blink" />}
              <text x="46" y="-12" textAnchor="middle" style={mono}>#{d.id}</text>
              <text x="46" y="196" textAnchor="middle" style={mono}>{t('in')} {d.inside}</text>
              <text x="46" y="216" textAnchor="middle" style={mono}>{t('out')} {d.outside}</text>
              <text x="46" y="238" textAnchor="middle" style={{ ...mono, fill: breach ? '#ff8f84' : open ? '#7de39a' : INK, fontWeight: 700 }}>{breach ? t('BREACH') : open ? t('OPEN') : t('closed')}</text>
            </g>
          )
        })}
      </g>
    )
  } else if (scene === 'sensors') {
    const rd = snap.readings, bw = Math.min(46, (400 - rd.length * 8) / Math.max(1, rd.length)) // bars always end before the comms panel (x = 458)
    body = (
      <g>
        <line x1="20" y1="250" x2="440" y2="250" stroke="#3a4a7e" strokeWidth="3" />
        {rd.map((v, i) => <g key={i}><rect x={30 + i * (bw + 8)} y={250 - v * 2} width={bw} height={v * 2} fill="#4f8dff" stroke="#8cb6ff" strokeWidth="2" /><text x={30 + i * (bw + 8) + bw / 2} y={242 - v * 2} textAnchor="middle" style={mono}>{v}</text></g>)}
        <rect x="458" y="30" width="170" height="240" fill="#101831" stroke="#35d0ff" strokeWidth="3" />
        <text x="468" y="54" style={{ ...mono, fill: '#35d0ff' }}>{t('Comms to control')}</text>
        {frame.messages.length === 0 && <text x="468" y="84" style={{ ...mono, fill: '#5f6b8c' }}>{t('(no messages sent)')}</text>}
        {frame.messages.slice(-7).map((m, i) => <text key={i} x="468" y={84 + i * 26} style={{ ...mono, fill: '#7de39a' }}>&gt; {m}</text>)}
      </g>
    )
  } else {
    const items = Object.keys(snap.minimum)
    body = (
      <g>
        {items.map((item, i) => {
          const have = snap.stock[item] ?? 0, need = snap.minimum[item], added = frame.restocked[item] ?? 0
          const y = 46 + i * 46, k = 9
          return (
            <g key={item} transform={`translate(20 ${y})`}>
              <text y="16" style={mono}>{item}</text>
              <rect x="110" y="0" width={Math.max(2, have * k)} height="24" fill={have >= need ? '#4f8dff' : '#d9822b'} stroke="#101418" strokeWidth="2" />
              {added > 0 && <rect x={110 + have * k} y="0" width={added * k} height="24" fill="#4cc779" stroke="#101418" strokeWidth="2" className="cv-lamp" />}
              <line x1={110 + need * k} y1="-6" x2={110 + need * k} y2="30" stroke="#ffcf6b" strokeWidth="3" strokeDasharray="4 3" />
              <text x={110 + Math.max(have + added, need) * k + 12} y="17" style={mono}>{have}{added ? ` +${added}` : ''} / {need}</text>
            </g>
          )
        })}
        <text x="20" y="28" style={{ ...mono, fill: '#ffcf6b' }}>{t('Dashed line = the minimum to keep')}</text>
      </g>
    )
  }
  return (
    <svg className="cv-scene" viewBox="0 0 640 300" role="img" aria-label={t('Station view, step {n}', { n: frame.n })}>
      <rect width="640" height="300" fill="#0b1220" />
      <rect x="4" y="4" width="632" height="292" fill="none" stroke="#26335c" strokeWidth="3" />
      {body}
    </svg>
  )
}
