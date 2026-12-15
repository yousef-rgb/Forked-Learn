/**
 * Grid engine shared by Logic Quest and Robot Run. Pure TypeScript: no DOM, no React, no timers, so it is unit-tested in Node.
 * A program is a small tree of commands. `runProgram` executes it against a level and returns EVERY step as a frame, so the
 * UI can animate exactly what the engine decided (the animation never re-implements the rules).
 */
export type Mode = 'quest' | 'robot'
export type Dir = 0 | 1 | 2 | 3 // north, east, south, west
export type Cond = 'clear' | 'wall' | 'item' | 'goal' | 'notgoal'
export type Cmd =
  | { t: 'F' } | { t: 'L' } | { t: 'R' } | { t: 'C' }
  | { t: 'REP'; n: number; body: Cmd[] }
  | { t: 'IF'; c: Cond; then: Cmd[]; else: Cmd[] }
  | { t: 'WHILE'; c: Cond; body: Cmd[] }
export type CmdKind = Cmd['t']
/** Position of a command in a program: [2, 'body', 0] = first command inside the third block. */
export type Path = (number | 'body' | 'then' | 'else')[]

export interface GridLevel {
  id: number
  title: string
  /** one-line objective */
  goal: string
  /** what is new in this level (shown as a short brief, collapsed after the first clear) */
  intro: string
  /** '#' wall  '.' floor  'S' start  'G' goal  '*' star (Logic Quest)  'c' crystal  'B' battery (Robot Run)  '~' lava */
  map: string[]
  dir: Dir
  allow: CmdKind[]
  conds: Cond[]
  /** maximum number of blocks (nested ones count), null = unlimited */
  slots: number | null
  /** Robot Run: starting energy; a move or a collect costs 1, turning is free */
  energy?: number
  batteryGain?: number
  /** blocks of the best known solution: 3 stars at or under par */
  par: number
  hints: string[]
  explain: string
}

export const MAX_ACTIONS = 300
export const MAX_TICKS = 4000
const DX = [0, 1, 0, -1]
const DY = [-1, 0, 1, 0]

export interface ParsedMap {
  w: number; h: number
  walls: Set<string>; lava: Set<string>; stars: Set<string>; crystals: Set<string>; batteries: Set<string>
  start: { x: number; y: number }; goal: { x: number; y: number }
}
export const key = (x: number, y: number) => `${x},${y}`

const cache = new WeakMap<string[], ParsedMap>()
export function parseMap(map: string[]): ParsedMap {
  const hit = cache.get(map)
  if (hit) return hit
  const h = map.length
  const w = map[0]?.length ?? 0
  const p: ParsedMap = { w, h, walls: new Set(), lava: new Set(), stars: new Set(), crystals: new Set(), batteries: new Set(), start: { x: -1, y: -1 }, goal: { x: -1, y: -1 } }
  let starts = 0, goals = 0
  map.forEach((row, y) => {
    if (row.length !== w) throw new Error(`map row ${y} has ${row.length} cells, expected ${w}`)
    for (let x = 0; x < w; x++) {
      const ch = row[x]
      if (ch === '#') p.walls.add(key(x, y))
      else if (ch === '~') p.lava.add(key(x, y))
      else if (ch === '*') p.stars.add(key(x, y))
      else if (ch === 'c') p.crystals.add(key(x, y))
      else if (ch === 'B') p.batteries.add(key(x, y))
      else if (ch === 'S') { p.start = { x, y }; starts++ }
      else if (ch === 'G') { p.goal = { x, y }; goals++ }
      else if (ch !== '.') throw new Error(`unknown map character "${ch}" at ${x},${y}`)
    }
  })
  if (starts !== 1 || goals !== 1) throw new Error('a map needs exactly one S and one G')
  cache.set(map, p)
  return p
}

export type FrameEvent = 'start' | 'move' | 'turn' | 'collect' | 'nothing' | 'recharge' | 'crash' | 'lava' | 'drained'
export interface Frame {
  x: number; y: number; dir: Dir
  collected: string[]; recharged: string[]
  energy: number | null
  /** primitive command that produced this frame (for highlighting in the editor) */
  path: Path | null
  event: FrameEvent
}
export type Outcome = 'win' | 'crash' | 'lava' | 'energy' | 'not-at-goal' | 'missing-items' | 'too-long' | 'empty' | 'over-slots' | 'invalid'
export interface RunResult {
  outcome: Outcome
  frames: Frame[]
  collected: number
  totalItems: number
  energyLeft: number | null
  blocks: number
  actions: number
  stars: 0 | 1 | 2 | 3
}

export const countBlocks = (p: Cmd[]): number => p.reduce((n, c) => n + 1 + (c.t === 'REP' || c.t === 'WHILE' ? countBlocks(c.body) : c.t === 'IF' ? countBlocks(c.then) + countBlocks(c.else) : 0), 0)

const COND_OK: Cond[] = ['clear', 'wall', 'item', 'goal', 'notgoal']
/** Structural + palette validation. Returns an error string or null. */
export function validateProgram(level: GridLevel, p: Cmd[]): string | null {
  const walk = (list: Cmd[], depth: number): string | null => {
    if (depth > 6) return 'nested too deeply'
    for (const c of list) {
      if (!level.allow.includes(c.t)) return `command ${c.t} is not available in this level`
      if (c.t === 'REP') { if (!Number.isInteger(c.n) || c.n < 1 || c.n > 99) return 'repeat count must be 1 to 99'; const e = walk(c.body, depth + 1); if (e) return e }
      else if (c.t === 'WHILE') { if (!COND_OK.includes(c.c) || !level.conds.includes(c.c)) return 'condition not available'; const e = walk(c.body, depth + 1); if (e) return e }
      else if (c.t === 'IF') { if (!COND_OK.includes(c.c) || !level.conds.includes(c.c)) return 'condition not available'; const e = walk(c.then, depth + 1) ?? walk(c.else, depth + 1); if (e) return e }
    }
    return null
  }
  return walk(p, 0)
}

export const starsFor = (blocks: number, par: number): 1 | 2 | 3 => (blocks <= par ? 3 : blocks <= Math.ceil(par * 1.5) ? 2 : 1)

export function runProgram(level: GridLevel, mode: Mode, program: Cmd[]): RunResult {
  const m = parseMap(level.map)
  const totalItems = mode === 'quest' ? m.stars.size : m.crystals.size
  const blocks = countBlocks(program)
  const energyOn = mode === 'robot'
  const st = {
    x: m.start.x, y: m.start.y, dir: level.dir as Dir,
    collected: new Set<string>(), recharged: new Set<string>(),
    energy: energyOn ? (level.energy ?? 0) : (null as number | null),
    actions: 0, ticks: 0, halt: null as Outcome | null,
  }
  const frames: Frame[] = []
  const push = (path: Path | null, event: FrameEvent) =>
    frames.push({ x: st.x, y: st.y, dir: st.dir, collected: [...st.collected], recharged: [...st.recharged], energy: st.energy, path, event })
  const result = (outcome: Outcome): RunResult => ({
    outcome, frames, collected: st.collected.size, totalItems, energyLeft: st.energy, blocks, actions: st.actions,
    stars: outcome === 'win' ? starsFor(blocks, level.par) : 0,
  })

  push(null, 'start')
  if (validateProgram(level, program)) return result('invalid')
  if (blocks === 0) return result('empty')
  if (level.slots !== null && blocks > level.slots) return result('over-slots')

  const ahead = () => ({ x: st.x + DX[st.dir], y: st.y + DY[st.dir] })
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < m.w && y < m.h && !m.walls.has(key(x, y))
  const itemHere = () => (mode === 'quest' ? m.stars : m.crystals).has(key(st.x, st.y)) && !st.collected.has(key(st.x, st.y))
  const test = (c: Cond) => {
    if (c === 'clear') { const a = ahead(); return open(a.x, a.y) }
    if (c === 'wall') { const a = ahead(); return !open(a.x, a.y) }
    if (c === 'item') return itemHere()
    const here = st.x === m.goal.x && st.y === m.goal.y
    return c === 'goal' ? here : !here
  }
  const tick = () => { if (++st.ticks > MAX_TICKS) { st.halt = 'too-long'; return false } return true }
  const act = (path: Path, event: FrameEvent) => {
    push(path, event)
    if (++st.actions > MAX_ACTIONS) { st.halt = 'too-long'; return false }
    return true
  }
  /** pays 1 energy; false (and a "drained" frame) when the robot has none left */
  const pay = (path: Path) => {
    if (st.energy === null) return true
    if (st.energy < 1) { push(path, 'drained'); st.halt = 'energy'; return false }
    st.energy -= 1
    return true
  }

  const exec = (list: Cmd[], base: Path): boolean => {
    for (let i = 0; i < list.length; i++) {
      if (!tick()) return false
      const c = list[i]
      const path: Path = [...base, i]
      if (c.t === 'L' || c.t === 'R') { st.dir = ((st.dir + (c.t === 'R' ? 1 : 3)) % 4) as Dir; if (!act(path, 'turn')) return false }
      else if (c.t === 'F') {
        if (!pay(path)) return false
        const a = ahead()
        if (!open(a.x, a.y)) { push(path, 'crash'); st.halt = 'crash'; return false }
        st.x = a.x; st.y = a.y
        let ev: FrameEvent = 'move'
        if (m.lava.has(key(a.x, a.y))) { push(path, 'lava'); st.halt = 'lava'; return false }
        if (mode === 'quest' && m.stars.has(key(a.x, a.y))) { st.collected.add(key(a.x, a.y)); ev = 'collect' }
        if (mode === 'robot' && m.batteries.has(key(a.x, a.y)) && !st.recharged.has(key(a.x, a.y))) { st.recharged.add(key(a.x, a.y)); st.energy = (st.energy ?? 0) + (level.batteryGain ?? 0); ev = 'recharge' }
        if (!act(path, ev)) return false
      } else if (c.t === 'C') {
        if (!pay(path)) return false
        let ev: FrameEvent = 'nothing'
        if (itemHere()) { st.collected.add(key(st.x, st.y)); ev = 'collect' }
        if (!act(path, ev)) return false
      } else if (c.t === 'REP') {
        for (let k = 0; k < c.n; k++) { if (!tick()) return false; if (!exec(c.body, [...path, 'body'])) return false }
      } else if (c.t === 'IF') {
        const yes = test(c.c)
        if (!exec(yes ? c.then : c.else, [...path, yes ? 'then' : 'else'])) return false
      } else if (c.t === 'WHILE') {
        while (test(c.c)) { if (!tick()) return false; if (!exec(c.body, [...path, 'body'])) return false }
      }
    }
    return true
  }

  exec(program, [])
  if (st.halt) return result(st.halt)
  if (st.x !== m.goal.x || st.y !== m.goal.y) return result('not-at-goal')
  if (st.collected.size < totalItems) return result('missing-items')
  return result('win')
}

/* ───────────── pure editing helpers used by the block editor ───────────── */
export type Zone = Path // a path that points at a list (root = [])

export const zoneList = (root: Cmd[], zone: Zone): Cmd[] | null => {
  let list = root
  for (let i = 0; i < zone.length; i += 2) {
    const c = list[zone[i] as number]
    const part = zone[i + 1] as 'body' | 'then' | 'else' | undefined
    if (!c || !part) return null
    if (part === 'body' && (c.t === 'REP' || c.t === 'WHILE')) list = c.body
    else if (part === 'then' && c.t === 'IF') list = c.then
    else if (part === 'else' && c.t === 'IF') list = c.else
    else return null
  }
  return list
}
const clone = (p: Cmd[]): Cmd[] => JSON.parse(JSON.stringify(p)) as Cmd[]

export function addCommand(p: Cmd[], zone: Zone, cmd: Cmd): Cmd[] {
  const next = clone(p)
  const list = zoneList(next, zone) ?? next
  list.push(cmd)
  return next
}
export function removeCommand(p: Cmd[], path: Path): Cmd[] {
  const next = clone(p)
  const list = zoneList(next, path.slice(0, -1))
  if (list) list.splice(path[path.length - 1] as number, 1)
  return next
}
export function patchCommand(p: Cmd[], path: Path, patch: { n?: number; c?: Cond }): Cmd[] {
  const next = clone(p)
  const list = zoneList(next, path.slice(0, -1))
  const c = list?.[path[path.length - 1] as number]
  if (c) {
    if (c.t === 'REP' && patch.n !== undefined) c.n = Math.max(1, Math.min(99, Math.round(patch.n)))
    if ((c.t === 'IF' || c.t === 'WHILE') && patch.c) c.c = patch.c
  }
  return next
}
export const makeCommand = (t: CmdKind, conds: Cond[]): Cmd =>
  t === 'REP' ? { t, n: 2, body: [] } : t === 'IF' ? { t, c: conds[0] ?? 'clear', then: [], else: [] } : t === 'WHILE' ? { t, c: conds[0] ?? 'clear', body: [] } : ({ t } as Cmd)

/** Restores a saved program from storage; anything malformed becomes an empty program instead of crashing the game. */
export function sanitizeProgram(raw: unknown, level: GridLevel): Cmd[] {
  const fix = (v: unknown, depth: number): Cmd[] => {
    if (!Array.isArray(v) || depth > 6) return []
    const out: Cmd[] = []
    for (const c of v.slice(0, 80)) {
      if (!c || typeof c !== 'object') continue
      const o = c as Record<string, unknown>
      const t = o.t
      if (t === 'F' || t === 'L' || t === 'R' || t === 'C') out.push({ t })
      else if (t === 'REP') out.push({ t, n: Math.max(1, Math.min(99, Math.round(Number(o.n)) || 1)), body: fix(o.body, depth + 1) })
      else if (t === 'WHILE') out.push({ t, c: COND_OK.includes(o.c as Cond) ? (o.c as Cond) : 'clear', body: fix(o.body, depth + 1) })
      else if (t === 'IF') out.push({ t, c: COND_OK.includes(o.c as Cond) ? (o.c as Cond) : 'clear', then: fix(o.then, depth + 1), else: fix(o.else, depth + 1) })
    }
    return out
  }
  const p = fix(raw, 0)
  return validateProgram(level, p) ? [] : p
}

/* ───────────── presentation helpers (still pure) ───────────── */
/** The frame shown before anything has run. */
export function initialFrame(level: GridLevel, mode: Mode): Frame {
  const m = parseMap(level.map)
  return { x: m.start.x, y: m.start.y, dir: level.dir, collected: [], recharged: [], energy: mode === 'robot' ? (level.energy ?? 0) : null, path: null, event: 'start' }
}
/** Rotation in degrees for every frame, accumulated so a turn from west to north animates a quarter turn, never three quarters back. */
export function frameAngles(frames: Frame[]): number[] {
  const out: number[] = []
  let angle = 0
  frames.forEach((f, i) => {
    if (i === 0) angle = f.dir * 90
    else { const d = (f.dir - frames[i - 1].dir + 4) % 4; angle += d === 3 ? -90 : d * 90 }
    out.push(angle)
  })
  return out
}
