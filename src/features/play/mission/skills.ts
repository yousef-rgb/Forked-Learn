/** The learning skills the Codeverse tracks. Mastery of each is derived from VERIFIED mission results only (progression/mastery.ts). */
export const SKILLS = ['logic', 'conditions', 'loops', 'functions', 'data', 'algorithms', 'python', 'javascript', 'debugging'] as const
export type SkillId = (typeof SKILLS)[number]
export const SKILL_LABEL: Record<SkillId, string> = {
  logic: 'Logic', conditions: 'Conditions', loops: 'Loops', functions: 'Functions', data: 'Data', algorithms: 'Algorithms', python: 'Python', javascript: 'JavaScript', debugging: 'Debugging',
}
export const isSkill = (v: unknown): v is SkillId => typeof v === 'string' && (SKILLS as readonly string[]).includes(v)
