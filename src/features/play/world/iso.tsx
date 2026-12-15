import type { ReactNode } from 'react'

/** Isometric (2:1) drawing helpers for the world art. Ground coordinates (gx, gy) project to the screen; z lifts a point upwards. */
export const P = (gx: number, gy: number, z = 0): [number, number] => [gx - gy, (gx + gy) / 2 - z]
const pts = (list: [number, number][]) => list.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')

/** Mixes a #rrggbb colour with white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('')}`
}

interface BoxProps { gx: number; gy: number; w: number; d: number; h: number; z?: number; color: string; stroke?: string; className?: string; children?: ReactNode }
/** An isometric box standing on the ground rectangle [gx, gx+w] x [gy, gy+d], h tall, lifted by z. */
export function Box({ gx, gy, w, d, h, z = 0, color, stroke = 'rgba(0,0,0,0.35)', className, children }: BoxProps) {
  const A = P(gx, gy, z + h), B = P(gx + w, gy, z + h), C = P(gx + w, gy + d, z + h), D = P(gx, gy + d, z + h)
  const c = P(gx + w, gy + d, z), b = P(gx + w, gy, z), dd = P(gx, gy + d, z)
  return (
    <g className={className}>
      <polygon points={pts([D, C, c, dd])} fill={shade(color, -0.32)} stroke={stroke} strokeWidth="1" />
      <polygon points={pts([C, B, b, c])} fill={shade(color, -0.52)} stroke={stroke} strokeWidth="1" />
      <polygon points={pts([A, B, C, D])} fill={color} stroke={stroke} strokeWidth="1" />
      {children}
    </g>
  )
}

/** The ground diamond of an island: a top face with a visible rim and a tapering rock underneath. */
export function Slab({ s, top, rim, rock, tiles = 0, thick = 34 }: { s: number; top: string; rim: string; rock: string; tiles?: number; thick?: number }) {
  const A = P(-s, -s), B = P(s, -s), C = P(s, s), D = P(-s, s)
  const lines: ReactNode[] = []
  for (let i = 1; i < tiles; i++) {
    const t = -s + (2 * s * i) / tiles
    const a1 = P(t, -s), a2 = P(t, s), b1 = P(-s, t), b2 = P(s, t)
    lines.push(<line key={`a${i}`} x1={a1[0]} y1={a1[1]} x2={a2[0]} y2={a2[1]} stroke="rgba(140,182,255,0.13)" strokeWidth="1" />, <line key={`b${i}`} x1={b1[0]} y1={b1[1]} x2={b2[0]} y2={b2[1]} stroke="rgba(140,182,255,0.13)" strokeWidth="1" />)
  }
  const rockPts: [number, number][] = [[D[0], D[1] + thick], [C[0], C[1] + thick], [C[0] + s * 0.7, C[1] + thick + 1], [B[0] - 6, B[1] + thick + s * 0.45], [0, C[1] + thick + s * 0.95], [D[0] + 6, D[1] + thick + s * 0.45]]
  return (
    <g>
      <polygon points={pts([[D[0], D[1]], [C[0], C[1]], [B[0], B[1]], [B[0] - 4, B[1] + thick + s * 0.45], [0, C[1] + thick + s * 0.95], [D[0] + 4, D[1] + thick + s * 0.45]])} fill={rock} />
      <polygon points={pts([D, C, [C[0], C[1] + thick], [D[0], D[1] + thick]])} fill={shade(rim, -0.25)} />
      <polygon points={pts([C, B, [B[0], B[1] + thick], [C[0], C[1] + thick]])} fill={shade(rim, -0.5)} />
      <polygon points={pts(rockPts.slice(0, 2).concat([[0, C[1] + thick + s * 0.95]]))} fill={shade(rock, -0.15)} opacity="0.55" />
      <polygon points={pts([A, B, C, D])} fill={top} stroke={rim} strokeWidth="2" />
      {lines}
    </g>
  )
}
