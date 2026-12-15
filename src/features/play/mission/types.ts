import type { GameId } from '../config'
import type { SkillId } from './skills'

export type RegionId = 'logic-islands' | 'python-frontier' | 'debug-city' | 'robot-nexus'
export const REGION_IDS: readonly RegionId[] = ['logic-islands', 'python-frontier', 'debug-city', 'robot-nexus']
export const REGION_OF_GAME: Record<GameId, RegionId> = { 'logic-quest': 'logic-islands', 'code-breaker': 'python-frontier', 'bug-hunter': 'debug-city', 'robot-run': 'robot-nexus' }
export const GAME_OF_REGION: Record<RegionId, GameId> = { 'logic-islands': 'logic-quest', 'python-frontier': 'code-breaker', 'debug-city': 'bug-hunter', 'robot-nexus': 'robot-run' }

/** How the player solves the mission. */
export type Medium = 'blocks' | 'python' | 'javascript'
/** How the mission is judged (what "solved" means), independent of how the answer was written. */
export type ValidationKind = 'grid-run' | 'test-cases' | 'world-objectives'

/**
 * The normalised description of one mission. The original level data (games/<game>/levels.ts, gameplay/station.ts) stays the source of
 * truth for gameplay; this model is derived from it (mission/catalog.ts) and validated at runtime (mission/validate.ts), so the world map,
 * mastery and mission previews all read one strongly typed shape.
 *  - kind 'level'  = one of the 32 server-rewarded levels. id/game/level are the existing contract and never change.
 *  - kind 'field'  = optional practice (Station Ops). It pays no XP and is stored on this device only.
 */
export interface MissionConfig {
  id: string
  kind: 'level' | 'field'
  game: GameId
  region: RegionId
  /** 1..8 for kind 'level', null for field missions */
  level: number | null
  title: string
  /** one line: what to achieve */
  description: string
  narrative: string
  /** 1 (gentle) .. 5 (hardest) */
  difficulty: 1 | 2 | 3 | 4 | 5
  /** what the player should understand after the mission */
  objectives: string[]
  skills: SkillId[]
  mediums: Medium[]
  scene: 'grid' | 'terminal' | 'station'
  /** the commands / API the player may use */
  commands: string[]
  validation: { kind: ValidationKind; cases: number; hiddenCases: number; rules: string[] }
  hints: string[]
  /** optional challenges beyond the required objective */
  optional: string[]
  reward: { xp: boolean; verifiedMastery: boolean }
}
