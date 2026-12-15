import { LEVELS_PER_GAME, type GameId } from '../config'
import { STATION_API, STATION_MISSIONS } from '../gameplay/station'
import { LQ_LEVELS } from '../games/logic-quest/levels'
import { RR_LEVELS } from '../games/robot-run/levels'
import { CB_LEVELS } from '../games/code-breaker/levels'
import { BH_LEVELS } from '../games/bug-hunter/levels'
import type { SkillId } from './skills'
import { REGION_OF_GAME, type MissionConfig } from './types'

/**
 * One normalised MissionConfig per mission, DERIVED from the level data that already drives the games (the original files stay the
 * source of truth; nothing here changes a level id, a solution or a reward). The skill tags are the only hand-written part: they say
 * what each level genuinely exercises, and mastery (progression/mastery.ts) is computed from them.
 */
const LQ_SKILLS: SkillId[][] = [['logic'], ['logic'], ['logic', 'algorithms'], ['logic', 'algorithms'], ['loops'], ['loops', 'algorithms'], ['conditions', 'loops'], ['conditions', 'loops', 'algorithms']]
const RR_SKILLS: SkillId[][] = [['logic'], ['logic'], ['logic', 'algorithms'], ['algorithms'], ['algorithms'], ['algorithms'], ['loops', 'algorithms'], ['loops', 'conditions', 'algorithms']]
const CB_SKILLS: SkillId[][] = [['python'], ['python', 'data'], ['python', 'conditions'], ['python', 'conditions'], ['python', 'loops'], ['python', 'loops', 'algorithms'], ['python', 'data'], ['python', 'functions', 'conditions']]
export const BH_BY_TOPIC: Record<string, SkillId[]> = { 'Syntax Error': [], 'Incorrect Variable': [], 'Missing Operator': [], 'Incorrect Condition': ['conditions'], 'Loop Error': ['loops'], 'Logic Error': ['algorithms'] }

/** Relative difficulty inside a game: later levels are harder (1 to 5). */
const difficulty = (n: number): MissionConfig['difficulty'] => Math.min(5, Math.max(1, Math.ceil((n * 5) / LEVELS_PER_GAME))) as MissionConfig['difficulty']
const CMD_LABEL: Record<string, string> = { F: 'Move forward', L: 'Turn left', R: 'Turn right', C: 'Collect', REP: 'Repeat', IF: 'If / else', WHILE: 'While' }

function gridMissions(game: 'logic-quest' | 'robot-run'): MissionConfig[] {
  const levels = game === 'logic-quest' ? LQ_LEVELS : RR_LEVELS
  const skills = game === 'logic-quest' ? LQ_SKILLS : RR_SKILLS
  const prefix = game === 'logic-quest' ? 'lq' : 'rr'
  return levels.map((lv, i) => ({
    id: `${prefix}-${lv.id}`, kind: 'level', game, region: REGION_OF_GAME[game], level: lv.id, title: lv.title, description: lv.goal, narrative: lv.intro,
    difficulty: difficulty(lv.id), objectives: [lv.explain], skills: skills[i], mediums: ['blocks'], scene: 'grid',
    commands: lv.allow.map((c) => CMD_LABEL[c] ?? c),
    validation: { kind: 'grid-run', cases: 1, hiddenCases: 0, rules: [...(lv.slots !== null ? [`At most ${lv.slots} blocks`] : []), ...(game === 'robot-run' ? [`Energy: ${lv.energy ?? 0}`] : [])] },
    hints: lv.hints, optional: [`Finish with ${lv.par} blocks or fewer for 3 stars`], reward: { xp: true, verifiedMastery: true },
  }))
}

function codeMissions(game: 'code-breaker' | 'bug-hunter'): MissionConfig[] {
  const levels = game === 'code-breaker' ? CB_LEVELS : BH_LEVELS
  const prefix = game === 'code-breaker' ? 'cb' : 'bh'
  return levels.map((lv, i) => {
    const skills: SkillId[] = game === 'code-breaker' ? CB_SKILLS[i] : ['debugging', lv.language, ...(BH_BY_TOPIC[lv.topic] ?? [])]
    return {
      id: `${prefix}-${lv.id}`, kind: 'level', game, region: REGION_OF_GAME[game], level: lv.id, title: lv.title, description: lv.task, narrative: lv.story,
      difficulty: difficulty(lv.id), objectives: [lv.explain], skills: [...new Set(skills)], mediums: [lv.language], scene: 'terminal',
      commands: lv.language === 'python' ? ['print()', 'input()'] : ['console.log()', 'input()'],
      validation: { kind: 'test-cases', cases: lv.cases.length, hiddenCases: lv.cases.filter((c) => c.hidden).length, rules: (lv.requires ?? []).map((r) => r.message) },
      hints: lv.hints, optional: ['Clear it with no mistakes and no hints'], reward: { xp: true, verifiedMastery: true },
    }
  })
}

const fieldMissions = (): MissionConfig[] => STATION_MISSIONS.map((m) => ({
  id: `so-${m.id}`, kind: 'field', game: 'code-breaker', region: 'python-frontier', level: null, title: m.title, description: m.task, narrative: m.story,
  difficulty: Math.min(5, m.no) as MissionConfig['difficulty'], objectives: [m.explain], skills: [...new Set(m.skills)] as SkillId[], mediums: ['python', 'javascript'], scene: 'station',
  commands: STATION_API.map((a) => a.py), validation: { kind: 'world-objectives', cases: 3, hiddenCases: 2, rules: (m.requires ?? []).map((r) => r.message) },
  hints: m.hints, optional: ['Solve it in both Python and JavaScript'], reward: { xp: false, verifiedMastery: false },
}))

export const MISSIONS: MissionConfig[] = [...gridMissions('logic-quest'), ...codeMissions('code-breaker'), ...codeMissions('bug-hunter'), ...gridMissions('robot-run'), ...fieldMissions()]
export const LEVEL_MISSIONS = MISSIONS.filter((m) => m.kind === 'level')
export const FIELD_MISSIONS = MISSIONS.filter((m) => m.kind === 'field')
export const missionsOfGame = (g: GameId) => LEVEL_MISSIONS.filter((m) => m.game === g).sort((a, b) => (a.level ?? 0) - (b.level ?? 0))
export const missionFor = (g: GameId, level: number) => LEVEL_MISSIONS.find((m) => m.game === g && m.level === level)

/** The bug categories of Bug Hunter (the hypothesis picker offers exactly these). */
export const BUG_CATEGORIES = Object.keys(BH_BY_TOPIC)
