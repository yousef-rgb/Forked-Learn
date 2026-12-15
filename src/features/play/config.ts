/**
 * Play Area configuration. Everything tunable lives here (client display) and in the `play_config` seed of
 * supabase/migrations/20261121_play_area.sql (server, authoritative). scripts/test-play.mjs fails if the two drift apart.
 */
export type GameId = 'logic-quest' | 'code-breaker' | 'bug-hunter' | 'robot-run'
export const GAME_ORDER: readonly GameId[] = ['logic-quest', 'code-breaker', 'bug-hunter', 'robot-run']
export const LEVELS_PER_GAME = 8
export const TOTAL_LEVELS = GAME_ORDER.length * LEVELS_PER_GAME

/** XP economy. The server pays these amounts; the client never sends an amount. */
export const XP = { level: 50, noMistakes: 20, firstTry: 15, fullGame: 150, daily: 75, perf: 10 } as const
/** Minimum seconds between opening a level and a result being accepted (stops scripted instant submissions). */
export const MIN_SECONDS = 3

/** Daily challenge: slot = (days since epoch * STEP) mod SLOTS, UTC. STEP is coprime with SLOTS, so every level comes up once per cycle. */
export const DAILY = { epoch: '2026-01-01', step: 13, slots: TOTAL_LEVELS } as const

/** Player level curve: reaching level n needs STEP * n(n-1)/2 XP in total (100, 300, 600, 1000 …). */
export const LEVEL_STEP = 100
export const MAX_PLAYER_LEVEL = 30
export const TITLES = ['Rookie', 'Scout', 'Coder', 'Debugger', 'Hacker', 'Architect', 'Wizard', 'Legend'] as const

export const xpForLevel = (n: number) => (LEVEL_STEP * n * (n - 1)) / 2

export function playerLevel(xp: number) {
  let level = 1
  while (level < MAX_PLAYER_LEVEL && xp >= xpForLevel(level + 1)) level++
  const from = xpForLevel(level)
  const to = level < MAX_PLAYER_LEVEL ? xpForLevel(level + 1) : from
  return {
    level, title: TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 2))],
    into: xp - from, need: to - from, toNext: Math.max(0, to - xp),
    pct: to > from ? Math.min(100, Math.round(((xp - from) / (to - from)) * 100)) : 100,
  }
}

export interface PlayStats {
  /** completed levels per game */
  done: Record<GameId, number>
  total: number
  perfect: number
  /** distinct UTC days with at least one cleared level */
  days: number
  dailies: number
}

export interface AchievementDef {
  id: string
  title: string
  description: string
  icon: string
  /** progress toward the goal, shown on locked achievements */
  progress: (s: PlayStats) => { value: number; goal: number }
}

const fullGame = (g: GameId) => (s: PlayStats) => ({ value: s.done[g], goal: LEVELS_PER_GAME })

/** Ids must match the check constraint in the migration (the test enforces it). */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first-mission', title: 'First Mission', description: 'Clear any level in the Play Area.', icon: 'flag', progress: (s) => ({ value: Math.min(1, s.total), goal: 1 }) },
  { id: 'logic-master', title: 'Logic Master', description: 'Clear all 8 levels of Logic Quest.', icon: 'brain', progress: fullGame('logic-quest') },
  { id: 'code-warrior', title: 'Code Warrior', description: 'Clear all 8 missions of Code Breaker.', icon: 'code', progress: fullGame('code-breaker') },
  { id: 'bug-slayer', title: 'Bug Slayer', description: 'Fix all 8 programs in Bug Hunter.', icon: 'checklist', progress: fullGame('bug-hunter') },
  { id: 'robot-commander', title: 'Robot Commander', description: 'Clear all 8 levels of Robot Run.', icon: 'rocket', progress: fullGame('robot-run') },
  { id: 'consistency', title: 'Consistency', description: 'Clear levels on 3 different days.', icon: 'calendar', progress: (s) => ({ value: Math.min(3, s.days), goal: 3 }) },
  { id: 'flawless', title: 'Flawless', description: 'Clear 5 levels with no mistakes and no hints.', icon: 'star', progress: (s) => ({ value: Math.min(5, s.perfect), goal: 5 }) },
  { id: 'daily-driver', title: 'Daily Driver', description: 'Finish a Daily Challenge.', icon: 'flame', progress: (s) => ({ value: Math.min(1, s.dailies), goal: 1 }) },
]
