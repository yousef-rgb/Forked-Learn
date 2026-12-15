import { LEVELS_PER_GAME, TOTAL_LEVELS, GAME_ORDER, type GameId } from '../config'
import { clearedLevels, nextLevel } from '../engine/progress'
import { dailyChallenge } from '../engine/daily'
import type { PlaySummary } from '../types'
import { GAME_OF_REGION, REGION_IDS, type RegionId } from '../mission/types'

/** World map coordinate space (the SVG viewBox of the whole Codeverse). */
export const WORLD = { w: 1600, h: 1000 } as const

export type RegionState = 'locked' | 'available' | 'in-progress' | 'completed' | 'mastered'
/** Display names of the states (pass through t()). */
export const STATE_TEXT: Record<RegionState, string> = { locked: 'Locked', available: 'Available', 'in-progress': 'In progress', completed: 'Completed', mastered: 'Mastered' }
export interface Gate { game: GameId; levels: number }
export interface RegionDef {
  id: RegionId
  game: GameId
  name: string
  tagline: string
  x: number; y: number
  /** Unlock requirement. null for all four primary regions: the server and the routes give level 1 of every game to every player (and the
   *  Daily Challenge can land in any game), so a hard lock here would contradict the backend. The state machine below still supports it. */
  gate: Gate | null
  /** the region it is best played after (guidance shown to the player; never enforced) */
  after: RegionId | null
}

export const REGIONS: Record<RegionId, RegionDef> = {
  'logic-islands': { id: 'logic-islands', game: 'logic-quest', name: 'Logic Islands', tagline: 'Think like a programmer before you write a line of code.', x: 330, y: 520, gate: null, after: null },
  'python-frontier': { id: 'python-frontier', game: 'code-breaker', name: 'Python Frontier', tagline: 'Restore a research station with real Python.', x: 800, y: 235, gate: null, after: 'logic-islands' },
  'debug-city': { id: 'debug-city', game: 'bug-hunter', name: 'Debug City', tagline: 'Investigate malfunctioning systems and repair them.', x: 1270, y: 470, gate: null, after: 'python-frontier' },
  'robot-nexus': { id: 'robot-nexus', game: 'robot-run', name: 'Robot Nexus', tagline: 'Automate a factory: routes, energy and efficient programs.', x: 790, y: 760, gate: null, after: 'logic-islands' },
}
export const REGION_LIST: RegionDef[] = REGION_IDS.map((id) => REGIONS[id])

export const gameCleared = (s: PlaySummary, g: GameId) => clearedLevels(s, g).size

/** A level counts as mastered when the verified result is the best possible: 3 stars (block games) or no mistakes and no hints (code games). */
export function masteredLevels(s: PlaySummary, g: GameId): number {
  const grid = g === 'logic-quest' || g === 'robot-run'
  return s.progress.filter((p) => p.game === g && (grid ? p.bestStars === 3 : p.perfect)).length
}

export function regionState(s: PlaySummary, def: RegionDef): RegionState {
  const cleared = gameCleared(s, def.game)
  if (cleared === 0 && def.gate && gameCleared(s, def.gate.game) < def.gate.levels) return 'locked'
  if (cleared === 0) return 'available'
  if (cleared < LEVELS_PER_GAME) return 'in-progress'
  return masteredLevels(s, def.game) >= LEVELS_PER_GAME ? 'mastered' : 'completed'
}

export interface RegionProgress { cleared: number; total: number; pct: number; mastered: number; next: number; state: RegionState }
export function regionProgress(s: PlaySummary, def: RegionDef): RegionProgress {
  const cleared = gameCleared(s, def.game)
  return { cleared, total: LEVELS_PER_GAME, pct: Math.round((cleared / LEVELS_PER_GAME) * 100), mastered: masteredLevels(s, def.game), next: nextLevel(s, def.game), state: regionState(s, def) }
}

export const worldCompletion = (s: PlaySummary) => Math.round((GAME_ORDER.reduce((n, g) => n + gameCleared(s, g), 0) / TOTAL_LEVELS) * 100)

/** The region the player should go to next: the first game, in map order, that is not finished (where the Continue button leads). */
export function currentRegion(s: PlaySummary): RegionId {
  return REGION_LIST.find((r) => gameCleared(s, r.game) < LEVELS_PER_GAME)?.id ?? 'logic-islands'
}
/** Region of today's Daily Challenge, for the map's beacon. */
export const dailyRegion = (day?: string): { region: RegionId; level: number } => { const d = dailyChallenge(day); return { region: REGION_IDS.find((r) => GAME_OF_REGION[r] === d.game) ?? 'logic-islands', level: d.level } }

/* ───────────── optional locations ───────────── */
export interface Landmark {
  id: string
  region: RegionId | null
  name: string
  blurb: string
  x: number; y: number
  gate: Gate | null
  /** where "Visit" leads (null: the landmark only holds a shard) */
  route: string | null
  shard: string | null
}
export const LANDMARKS: Landmark[] = [
  { id: 'beacon-spire', region: 'logic-islands', name: 'Beacon Spire', blurb: 'A lookout above the Logic Islands. Its beacon only wakes once you have the hang of sequences.', x: 215, y: 330, gate: { game: 'logic-quest', levels: 3 }, route: null, shard: 'shard-spire' },
  { id: 'station-ops', region: 'python-frontier', name: 'Station Ops', blurb: 'Field missions: your Python or JavaScript runs real station systems. Optional practice, no XP.', x: 1110, y: 150, gate: { game: 'code-breaker', levels: 2 }, route: '/app/play/field', shard: 'shard-ops' },
  { id: 'patch-archive', region: 'debug-city', name: 'Patch Archive', blurb: 'A vault of old fixes in the city. Its door opens for anyone who has squashed a few bugs.', x: 1500, y: 215, gate: { game: 'bug-hunter', levels: 3 }, route: null, shard: 'shard-archive' },
  { id: 'overclock-foundry', region: 'robot-nexus', name: 'Overclock Foundry', blurb: 'A forge at the edge of the Nexus. It only fires up for robots that have mastered their routes.', x: 1085, y: 905, gate: { game: 'robot-run', levels: 3 }, route: null, shard: 'shard-foundry' },
  { id: 'byte-factory', region: null, name: 'Byte Factory', blurb: 'The bonus area: an idle game. Always open. It never earns learning XP or mastery.', x: 1420, y: 850, gate: null, route: '/app/play/arcade/byte-factory', shard: null },
]
export const landmarkUnlocked = (s: PlaySummary, l: Landmark) => !l.gate || gameCleared(s, l.gate.game) >= l.gate.levels
export const gateProgress = (s: PlaySummary, g: Gate) => ({ value: Math.min(g.levels, gameCleared(s, g.game)), goal: g.levels })
export const regionOfLandmark = (l: Landmark) => (l.region ? REGIONS[l.region] : null)

/* ───────────── collectibles ───────────── */
export interface Shard { id: string; x: number; y: number; name: string; landmark: string | null }
export const SHARDS: Shard[] = [
  { id: 'shard-spire', x: 215, y: 308, name: 'Spire shard', landmark: 'beacon-spire' },
  { id: 'shard-ops', x: 1110, y: 128, name: 'Ops shard', landmark: 'station-ops' },
  { id: 'shard-archive', x: 1500, y: 193, name: 'Archive shard', landmark: 'patch-archive' },
  { id: 'shard-foundry', x: 1085, y: 883, name: 'Foundry shard', landmark: 'overclock-foundry' },
  { id: 'shard-drift', x: 130, y: 700, name: 'Drift shard', landmark: null },
  { id: 'shard-comet', x: 610, y: 90, name: 'Comet shard', landmark: null },
  { id: 'shard-glitch', x: 1535, y: 620, name: 'Glitch shard', landmark: null },
  { id: 'shard-spark', x: 560, y: 930, name: 'Spark shard', landmark: null },
]
export const shardVisible = (s: PlaySummary, sh: Shard) => { const l = LANDMARKS.find((x) => x.id === sh.landmark); return !l || landmarkUnlocked(s, l) }

export interface Beacon { id: string; name: string; need: number; color: string }
export const BEACONS: Beacon[] = [
  { id: 'default', name: 'Sky blue', need: 0, color: '#8cb6ff' },
  { id: 'cyan', name: 'Cyan trail', need: 2, color: '#35d0ff' },
  { id: 'violet', name: 'Violet trail', need: 4, color: '#a78bfa' },
  { id: 'gold', name: 'Gold trail', need: 6, color: '#ffcf6b' },
  { id: 'aurora', name: 'Aurora', need: 8, color: '#6ef0c2' },
]
export const unlockedBeacons = (shards: number) => BEACONS.filter((b) => shards >= b.need)
export const beaconById = (id: string, shards: number) => { const b = BEACONS.find((x) => x.id === id); return b && shards >= b.need ? b : BEACONS[0] }

/** What is persisted on this device for the world (never sent to the server). Anything malformed is dropped. */
export interface WorldLocal { shards: string[]; beacon: string; practice: string[]; view: { region: RegionId | null; cx: number; cy: number; zoom: number } | null }
export const EMPTY_LOCAL: WorldLocal = { shards: [], beacon: 'default', practice: [], view: null }
export function parseLocal(raw: unknown): WorldLocal {
  if (!raw || typeof raw !== 'object') return EMPTY_LOCAL
  const o = raw as Record<string, unknown>
  const known = new Set(SHARDS.map((x) => x.id))
  const list = (v: unknown, ok: (x: string) => boolean) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ok(x)))].slice(0, 64) : [])
  const v = o.view as Record<string, unknown> | null | undefined
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d)
  return {
    shards: list(o.shards, (x) => known.has(x)),
    beacon: typeof o.beacon === 'string' && BEACONS.some((b) => b.id === o.beacon) ? o.beacon : 'default',
    practice: list(o.practice, (x) => /^[a-z0-9-]{3,40}$/.test(x)),
    view: v && typeof v === 'object' ? { region: REGION_IDS.includes(v.region as RegionId) ? (v.region as RegionId) : null, cx: num(v.cx, 0, WORLD.w, WORLD.w / 2), cy: num(v.cy, 0, WORLD.h, WORLD.h / 2), zoom: num(v.zoom, 1, 3, 1) } : null,
  }
}
