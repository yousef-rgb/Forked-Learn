import { ACHIEVEMENTS, GAME_ORDER, LEVELS_PER_GAME, type GameId, type PlayStats } from '../config'
import type { PlaySummary } from '../types'
import { dailyChallenge, utcDay } from './daily'

/** Everything the dashboards show is derived from one server summary: no separate, client-owned counters. */
export function deriveStats(s: PlaySummary): PlayStats {
  const done = Object.fromEntries(GAME_ORDER.map((g) => [g, 0])) as Record<GameId, number>
  let perfect = 0
  for (const p of s.progress) { if (p.level >= 1 && p.level <= LEVELS_PER_GAME) done[p.game]++; if (p.perfect) perfect++ }
  return { done, total: s.progress.length, perfect, days: s.days.length, dailies: s.dailiesDone }
}

export const clearedLevels = (s: PlaySummary, game: GameId) => new Set(s.progress.filter((p) => p.game === game).map((p) => p.level))
export const gamePct = (s: PlaySummary, game: GameId) => Math.round((clearedLevels(s, game).size / LEVELS_PER_GAME) * 100)

/** First level not yet cleared (the one the "Continue" button opens); the last level once the game is complete. */
export function nextLevel(s: PlaySummary, game: GameId): number {
  const done = clearedLevels(s, game)
  for (let l = 1; l <= LEVELS_PER_GAME; l++) if (!done.has(l)) return l
  return LEVELS_PER_GAME
}

/** Missions unlock in order. Today's Daily Challenge level is always playable, so a new player is never locked out of it. */
export function isUnlocked(s: PlaySummary, game: GameId, level: number, today: string = utcDay()): boolean {
  if (level < 1 || level > LEVELS_PER_GAME) return false
  if (level === 1) return true
  if (clearedLevels(s, game).has(level - 1) || clearedLevels(s, game).has(level)) return true
  const d = dailyChallenge(today)
  return d.game === game && d.level === level
}

export function achievementState(s: PlaySummary) {
  const stats = deriveStats(s)
  const unlocked = new Map(s.achievements.map((a) => [a.id, a.at]))
  return ACHIEVEMENTS.map((def) => ({ def, at: unlocked.get(def.id) ?? null, ...def.progress(stats) }))
}

/** Consecutive UTC days (ending today or yesterday) with at least one cleared level. */
export function playStreak(days: string[], today: string = utcDay()): number {
  const set = new Set(days)
  const shift = (key: string, n: number) => new Date(Date.parse(key + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
  let cur = set.has(today) ? today : shift(today, -1)
  let n = 0
  while (set.has(cur)) { n++; cur = shift(cur, -1) }
  return n
}
