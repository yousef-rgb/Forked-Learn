import { GAME_ORDER, LEVELS_PER_GAME } from '../config'
import { isSkill } from './skills'
import { GAME_OF_REGION, REGION_IDS, REGION_OF_GAME } from './types'

/**
 * Runtime validation of a mission description. Returns a list of problems (empty = valid). Hand-written so the project needs no schema
 * library; used by the catalog tests and available to any future content loader (mission data must never be trusted just because it is typed).
 */
export function validateMission(m: unknown): string[] {
  const bad: string[] = []
  if (!m || typeof m !== 'object') return ['mission is not an object']
  const o = m as Record<string, unknown>
  const str = (k: string, min = 1) => { if (typeof o[k] !== 'string' || (o[k] as string).trim().length < min) bad.push(`${k}: needs text`) }
  const strList = (v: unknown, k: string, min: number) => { if (!Array.isArray(v) || v.length < min || v.some((x) => typeof x !== 'string' || !x.trim())) bad.push(`${k}: needs at least ${min} non-empty text item(s)`) }
  str('id'); str('title'); str('description', 8); str('narrative', 8)
  if (typeof o.id === 'string' && !/^[a-z]{2,3}-[a-z0-9-]{1,40}$/.test(o.id)) bad.push('id: expected a form like lq-1 or so-reactor-restart')
  if (o.kind !== 'level' && o.kind !== 'field') bad.push('kind: level or field')
  if (!GAME_ORDER.includes(o.game as never)) bad.push('game: unknown game')
  if (!REGION_IDS.includes(o.region as never)) bad.push('region: unknown region')
  else if (GAME_ORDER.includes(o.game as never) && REGION_OF_GAME[o.game as keyof typeof REGION_OF_GAME] !== o.region) bad.push('region: does not belong to this game')
  else if (GAME_OF_REGION[o.region as keyof typeof GAME_OF_REGION] !== o.game) bad.push('region/game mismatch')
  if (o.kind === 'level') { if (!Number.isInteger(o.level) || (o.level as number) < 1 || (o.level as number) > LEVELS_PER_GAME) bad.push(`level: 1 to ${LEVELS_PER_GAME} for a level mission`) }
  else if (o.level !== null) bad.push('level: field missions have no level number')
  if (![1, 2, 3, 4, 5].includes(o.difficulty as number)) bad.push('difficulty: 1 to 5')
  strList(o.objectives, 'objectives', 1); strList(o.commands, 'commands', 1); strList(o.hints, 'hints', 3); strList(o.optional, 'optional', 0)
  if (!Array.isArray(o.skills) || o.skills.length < 1 || !o.skills.every(isSkill) || new Set(o.skills).size !== o.skills.length) bad.push('skills: 1 or more distinct known skills')
  if (!Array.isArray(o.mediums) || o.mediums.length < 1 || !o.mediums.every((x) => x === 'blocks' || x === 'python' || x === 'javascript')) bad.push('mediums: blocks, python and/or javascript')
  if (!['grid', 'terminal', 'station'].includes(o.scene as string)) bad.push('scene: grid, terminal or station')
  const v = o.validation as Record<string, unknown> | undefined
  if (!v || typeof v !== 'object') bad.push('validation: missing')
  else {
    if (!['grid-run', 'test-cases', 'world-objectives'].includes(v.kind as string)) bad.push('validation.kind')
    if (!Number.isInteger(v.cases) || (v.cases as number) < 1) bad.push('validation.cases: at least 1')
    if (!Number.isInteger(v.hiddenCases) || (v.hiddenCases as number) < 0 || (v.hiddenCases as number) > (v.cases as number)) bad.push('validation.hiddenCases: 0 to cases')
    strList(v.rules, 'validation.rules', 0)
  }
  const r = o.reward as Record<string, unknown> | undefined
  if (!r || typeof r.xp !== 'boolean' || typeof r.verifiedMastery !== 'boolean') bad.push('reward: needs xp and verifiedMastery flags')
  else if (o.kind === 'field' && (r.xp || r.verifiedMastery)) bad.push('reward: practice missions pay no XP and feed no verified mastery')
  else if (o.kind === 'level' && !(r.xp && r.verifiedMastery)) bad.push('reward: level missions are server-rewarded and feed mastery')
  return bad
}
