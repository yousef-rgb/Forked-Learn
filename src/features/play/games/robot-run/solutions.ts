import type { Cmd } from '../../engine/grid'
/** Reference solutions. TEST-ONLY: never import this from app code. */
const F: Cmd = { t: 'F' }, L: Cmd = { t: 'L' }, R: Cmd = { t: 'R' }, C: Cmd = { t: 'C' }
export const RR_SOLUTIONS: Cmd[][] = [
  [F, F, F, F, F],
  [F, F, F, R, F, F],
  [F, F, C, F, F],
  [F, R, F, F, L, F, F, C, L, F, F, R, F],
  [F, R, F, R, R, F, R, F, C, F, F, C, F, F],
  [F, F, C, F, F, R, F, F, C, F, F, R, F, F, C, F, F],
  [{ t: 'REP', n: 4, body: [F, C, R, F, C, L] }],
  [{ t: 'WHILE', c: 'notgoal', body: [{ t: 'IF', c: 'item', then: [C], else: [] }, F] }],
]
