import { memo, useMemo } from 'react'
import type { GameId } from '../config'

/**
 * Original pixel art. Each sprite is an 8×8 map of palette letters ('.' = transparent) drawn as crisp SVG rectangles, so the art is
 * resolution independent, themeable (tile colours are CSS variables, see play.css) and costs no image requests.
 */
interface Def { rows: string[]; pal: Record<string, string> }
const v = (name: string, fallback: string) => `var(${name}, ${fallback})`

export const SPRITES: Record<string, Def> = {
  floor: { rows: ['11111111', '11111111', '11121111', '11111111', '11111121', '11111111', '12111111', '11111111'], pal: { '1': v('--pl-floor', '#18233a'), '2': v('--pl-floor-dot', '#223255') } },
  wall: { rows: ['33333333', '11112111', '11112111', '33333333', '21111211', '21111211', '33333333', '33333333'], pal: { '1': v('--pl-wall', '#5b6b8c'), '2': v('--pl-wall-hi', '#7d8db0'), '3': v('--pl-wall-lo', '#2e3956') } },
  lava: { rows: ['rrorrorr', 'roooroor', 'orrooorr', 'rrrorrro', 'oorrorro', 'rorrrooo', 'rrooorrr', 'orrrorro'], pal: { r: '#db3a2f', o: '#f9ab00' } },
  hero: { rows: ['...yy...', '..hhhh..', '.hhhhhh.', '.sdssds.', '.ssssss.', '..bbbb..', '.bbbbbb.', '..d..d..'], pal: { y: '#f9ab00', h: '#015fff', s: '#f5c9a1', d: '#101418', b: '#1e8e3e' } },
  robot: { rows: ['...yy...', '.dggggd.', 'dgccccgd', 'dgwddwgd', 'dggggggd', '.dggggd.', '.d.dd.d.', '........'], pal: { y: '#f9ab00', d: '#101418', g: '#9fb0d6', c: '#35d0ff', w: '#ffffff' } },
  star: { rows: ['...yy...', '...yy...', 'yyyyyyyy', '.yyyyyy.', '..yyyy..', '.yyyyyy.', '.yy..yy.', 'yy....yy'], pal: { y: '#f9ab00' } },
  crystal: { rows: ['...cc...', '..cwcc..', '.cwcccc.', '.cwcccc.', '.cccccd.', '..cccd..', '...cd...', '........'], pal: { c: '#35d0ff', w: '#ffffff', d: '#0c6fb0' } },
  battery: { rows: ['..yyyy..', '.dddddd.', '.dggggd.', '.dgyygd.', '.dgyggd.', '.dggggd.', '.dddddd.', '........'], pal: { y: '#fbbc2c', d: '#101418', g: '#4cc779' } },
  flag: { rows: ['.rrrr...', '.rrrrr..', '.rrrr...', '.d......', '.d......', '.d......', '.d......', 'dddd....'], pal: { r: '#db3a2f', d: '#d5e3ff' } },
  dock: { rows: ['cccccccc', 'cddddddc', 'cdwwwwdc', 'cdwccwdc', 'cdwccwdc', 'cdwwwwdc', 'cddddddc', 'cccccccc'], pal: { c: '#35d0ff', d: '#0b1b33', w: '#8cb6ff' } },
  bug: { rows: ['.d....d.', '..dggd..', '.gggggg.', 'dgwggwgd', '.gggggg.', 'dgg..ggd', '.d....d.', '........'], pal: { d: '#101418', g: '#db3a2f', w: '#ffffff' } },
}

const merged = (def: Def) => {
  const out: { x: number; y: number; w: number; fill: string }[] = []
  def.rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.') { x++; continue }
      let w = 1
      while (x + w < row.length && row[x + w] === ch) w++
      out.push({ x, y, w, fill: def.pal[ch] ?? '#f0f' })
      x += w
    }
  })
  return out
}

/** Draws sprite `name` at (x, y) in user units, scaled so its 8 pixels fill `size` units. */
export const Sprite = memo(function Sprite({ name, x = 0, y = 0, size = 16 }: { name: keyof typeof SPRITES; x?: number; y?: number; size?: number }) {
  const rects = useMemo(() => merged(SPRITES[name]), [name])
  const k = size / 8
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} shapeRendering="crispEdges">
      {rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w + 0.02} height={1.02} style={{ fill: r.fill }} />)}
    </g>
  )
})

/** Cover artwork for the game cards: little scenes built from the same sprites the games use. */
export function GameCover({ game }: { game: GameId }) {
  const S = 16
  const tiles = (cols: number, rows: number) => Array.from({ length: cols * rows }, (_, i) => <Sprite key={i} name="floor" x={(i % cols) * S} y={Math.floor(i / cols) * S} size={S} />)
  if (game === 'logic-quest') {
    return (
      <svg viewBox="0 0 96 64" role="img" aria-label="" className="cover" preserveAspectRatio="xMidYMid slice">
        {tiles(6, 4)}
        {[0, 1, 2, 3, 4, 5].map((c) => <Sprite key={c} name="wall" x={c * S} y={0} size={S} />)}
        <Sprite name="lava" x={2 * S} y={2 * S} size={S} /><Sprite name="star" x={3 * S} y={S} size={S} />
        <Sprite name="flag" x={5 * S} y={3 * S} size={S} /><Sprite name="hero" x={S} y={S} size={S} /><Sprite name="star" x={4 * S} y={3 * S} size={S} />
      </svg>
    )
  }
  if (game === 'robot-run') {
    return (
      <svg viewBox="0 0 96 64" role="img" aria-label="" className="cover" preserveAspectRatio="xMidYMid slice">
        {tiles(6, 4)}
        {[1, 2, 4].map((c) => <Sprite key={c} name="wall" x={c * S} y={S} size={S} />)}
        <Sprite name="robot" x={0} y={2 * S} size={S} /><Sprite name="crystal" x={2 * S} y={2 * S} size={S} /><Sprite name="battery" x={3 * S} y={2 * S} size={S} />
        <Sprite name="crystal" x={4 * S} y={2 * S} size={S} /><Sprite name="dock" x={5 * S} y={2 * S} size={S} /><Sprite name="crystal" x={3 * S} y={0} size={S} />
      </svg>
    )
  }
  const bug = game === 'bug-hunter'
  const lines: [number, number, string][] = bug
    ? [[8, 10, '#8cb6ff'], [20, 22, '#9fb0d6'], [14, 34, '#db3a2f'], [22, 46, '#9fb0d6']]
    : [[8, 12, '#8cb6ff'], [26, 24, '#4cc779'], [14, 36, '#ffcf6b'], [30, 48, '#9fb0d6']]
  return (
    <svg viewBox="0 0 96 64" role="img" aria-label="" className="cover" preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="64" style={{ fill: 'var(--pl-term, #0b1220)' }} />
      <rect width="96" height="8" style={{ fill: 'var(--pl-term-bar, #1b2440)' }} />
      <rect x="4" y="3" width="3" height="3" fill="#db3a2f" /><rect x="10" y="3" width="3" height="3" fill="#f9ab00" /><rect x="16" y="3" width="3" height="3" fill="#4cc779" />
      {lines.map(([w, y, c], i) => <rect key={i} x="8" y={y + 6} width={w * 2 + 8} height="4" style={{ fill: c }} />)}
      {bug ? <Sprite name="bug" x={62} y={26} size={24} /> : (<><rect x="62" y="40" width="6" height="10" fill="#fff" className="blink" /><text x="64" y="30" fontSize="14" fontFamily="monospace" fill="#4cc779">&gt;_</text></>)}
    </svg>
  )
}
