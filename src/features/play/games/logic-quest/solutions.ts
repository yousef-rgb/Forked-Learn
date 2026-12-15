import type { Cmd } from '../../engine/grid'
/** Reference solutions. TEST-ONLY: never import this from app code (it would ship the answers in the bundle). */
const F: Cmd = { t: 'F' }, L: Cmd = { t: 'L' }, R: Cmd = { t: 'R' }
const rep = (n: number, ...body: Cmd[]): Cmd => ({ t: 'REP', n, body })
export const LQ_SOLUTIONS: Cmd[][] = [
  [F, F, F, F],
  [F, F, F, F, R, F, F],
  [F, F, F, F, R, F, F, R, F, R, R, F, F],
  [F, R, F, F, L, F, F, F, F],
  [rep(4, F, F)],
  [rep(3, F, F, F, R), F, F],
  [{ t: 'WHILE', c: 'clear', body: [F] }, R, { t: 'WHILE', c: 'clear', body: [F] }],
  [{ t: 'WHILE', c: 'notgoal', body: [{ t: 'IF', c: 'clear', then: [F], else: [R] }] }],
]
