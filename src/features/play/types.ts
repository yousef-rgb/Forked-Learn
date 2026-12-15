import type { GameId } from './config'

export type { GameId }
export interface LevelProgress { game: GameId; level: number; firstClearedAt: string; bestStars: number | null; attempts: number; perfect: boolean }
export interface LedgerEntry { key: string; xp: number; reason: string; at: string }
export interface ActivityEntry { game: GameId; level: number; at: string; xp: number; stars: number | null }
export interface PlaySummary {
  progress: LevelProgress[]
  achievements: { id: string; at: string }[]
  totalXp: number
  activity: ActivityEntry[]
  /** UTC day -> true for days with a cleared level; used for the Consistency achievement and the streak display */
  days: string[]
  dailiesDone: number
  dailyClaimedToday: boolean
}
export interface RewardLine { key: string; label: string; xp: number }
export interface SubmitResult {
  ok: boolean
  xpGained: number
  lines: RewardLine[]
  newAchievements: string[]
  firstClear: boolean
  dailyDone: boolean
  totalXp: number
}
export const EMPTY_SUMMARY: PlaySummary = { progress: [], achievements: [], totalXp: 0, activity: [], days: [], dailiesDone: 0, dailyClaimedToday: false }
