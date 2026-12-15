import { SKILLS, type SkillId } from '../mission/skills'
import { LEVEL_MISSIONS } from '../mission/catalog'
import type { MissionConfig } from '../mission/types'
import type { PlaySummary, LevelProgress } from '../types'

/**
 * Skill mastery, computed ONLY from verified results: the cleared-level rows the server keeps in play_game_progress (best stars for
 * block games, "no mistakes and no hints" for code games). Never from clicks, time on screen, raw XP, Byte Factory or practice missions.
 * Each cleared mission earns a quality between 0.6 and 1 for every skill it exercises; a skill's mastery is what was earned divided by
 * what every mission could have earned for that skill.
 */
export const quality = (m: MissionConfig, p: LevelProgress): number => {
  if (m.scene === 'grid') return p.bestStars === 3 ? 1 : p.bestStars === 2 ? 0.8 : 0.6
  return p.perfect ? 1 : 0.7
}
export type Tier = 0 | 1 | 2 | 3 | 4
export const TIER_NAME = ['Untrained', 'Novice', 'Apprentice', 'Skilled', 'Expert'] as const
export interface SkillMastery { skill: SkillId; earned: number; possible: number; pct: number; tier: Tier; cleared: number; total: number }

export const tierOf = (pct: number): Tier => (pct <= 0 ? 0 : pct < 35 ? 1 : pct < 65 ? 2 : pct < 90 ? 3 : 4)

export function computeMastery(summary: PlaySummary, missions: MissionConfig[] = LEVEL_MISSIONS): SkillMastery[] {
  const done = new Map(summary.progress.map((p) => [`${p.game}:${p.level}`, p]))
  return SKILLS.map((skill) => {
    let earned = 0, possible = 0, cleared = 0, total = 0
    for (const m of missions) {
      if (!m.skills.includes(skill)) continue
      total++; possible += 1
      const p = done.get(`${m.game}:${m.level}`)
      if (p) { cleared++; earned += quality(m, p) }
    }
    const pct = possible ? Math.round((earned / possible) * 100) : 0
    return { skill, earned, possible, pct, tier: tierOf(pct), cleared, total }
  })
}
