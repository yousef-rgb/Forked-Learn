import type { Cmd, Cond, Mode } from './grid'

/**
 * Block program -> the same program as Python or JavaScript text. This is a read-only bridge for learning ("this is what your blocks look
 * like as code"). The grid games are still judged on what the BLOCKS do; the text is never executed against the grid.
 */
export type CodeLang = 'python' | 'javascript'

const PY_COND: Record<Cond, string> = { clear: 'ahead_is_clear()', wall: 'wall_ahead()', item: 'on_item()', goal: 'at_goal()', notgoal: 'at_goal()' }
const JS_COND: Record<Cond, string> = { clear: 'aheadIsClear()', wall: 'wallAhead()', item: 'onItem()', goal: 'atGoal()', notgoal: 'atGoal()' }
const PY_ACT = { F: 'forward()', L: 'turn_left()', R: 'turn_right()', C: 'collect()' }
const JS_ACT = { F: 'forward()', L: 'turnLeft()', R: 'turnRight()', C: 'collect()' }

export function programToCode(program: Cmd[], lang: CodeLang, mode: Mode): string {
  const who = mode === 'quest' ? 'hero' : 'robot'
  const py = lang === 'python'
  const out: string[] = []
  let depth = 0
  /** one place renders a condition, so IF and WHILE can never disagree ('notgoal' is the negation of at-goal) */
  const cond = (c: Cond) => `${c === 'notgoal' ? (py ? 'not ' : '!') : ''}${who}.${(py ? PY_COND : JS_COND)[c]}`
  const loopVar = () => ['i', 'j', 'k', 'm', 'n'][depth] ?? 'i'
  const line = (s: string) => out.push('  '.repeat(depth) + s)
  const block = (list: Cmd[], open: string, close: string | null) => {
    line(open); depth++
    if (list.length === 0) line(py ? 'pass' : '// nothing yet')
    else emit(list)
    depth--
    if (close) line(close)
  }
  const emit = (list: Cmd[]) => {
    for (const c of list) {
      if (c.t === 'F' || c.t === 'L' || c.t === 'R' || c.t === 'C') line(`${who}.${(py ? PY_ACT : JS_ACT)[c.t]}`)
      else if (c.t === 'REP') { const v = loopVar(); block(c.body, py ? `for _ in range(${c.n}):` : `for (let ${v} = 0; ${v} < ${c.n}; ${v}++) {`, py ? null : '}') }
      else if (c.t === 'WHILE') block(c.body, py ? `while ${cond(c.c)}:` : `while (${cond(c.c)}) {`, py ? null : '}')
      else {
        block(c.then, py ? `if ${cond(c.c)}:` : `if (${cond(c.c)}) {`, py || c.else.length ? null : '}') // with an else, the '} else {' line closes this block
        if (c.else.length) block(c.else, py ? 'else:' : '} else {', py ? null : '}')
      }
    }
  }
  emit(program)
  return out.join('\n')
}
