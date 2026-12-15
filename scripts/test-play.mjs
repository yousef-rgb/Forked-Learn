// Tests for the Play Area's pure logic (no browser, no extra dependencies). Run with:  npm run test:play   (Node 22+)
//   • grid engine: movement, collisions, energy, loops, conditions, step limits, editing helpers
//   • every Logic Quest / Robot Run level is solvable by its reference solution and NOT by trivial programs
//   • every Code Breaker / Bug Hunter level: reference solutions pass real Python 3 / Node, broken starters fail
//   • XP/level/daily/achievement configuration stays in step with the SQL migration
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import module from 'node:module'
import vm from 'node:vm'
import { spawnSync } from 'node:child_process'

const root = path.resolve('src/features/play')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'forked-play-'))
/** Copies every non-React .ts file, strips the types and adds .mjs to relative imports so Node can load them. */
function build(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name)
    if (e.isDirectory()) { build(rel); continue }
    if (!e.name.endsWith('.ts') || e.name.endsWith('.worker.ts') || e.name === 'runner.ts') continue // runner.ts + workers need a browser
    const code = module.stripTypeScriptTypes(fs.readFileSync(path.join(root, rel), 'utf8')).replace(/from '(\.[^']+)'/g, "from '$1.mjs'")
    const dest = path.join(out, rel.replace(/\.ts$/, '.mjs'))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, code)
  }
}
for (const d of ['.', 'engine', 'games', 'runtime']) {
  if (d === '.') { for (const f of fs.readdirSync(root).filter((n) => n.endsWith('.ts'))) { const code = module.stripTypeScriptTypes(fs.readFileSync(path.join(root, f), 'utf8')).replace(/from '(\.[^']+)'/g, "from '$1.mjs'"); fs.writeFileSync(path.join(out, f.replace(/\.ts$/, '.mjs')), code) } }
  else build(d)
}
const load = (p) => import(path.join(out, p))
const grid = await load('engine/grid.mjs')
const { LQ_LEVELS } = await load('games/logic-quest/levels.mjs')
const { RR_LEVELS } = await load('games/robot-run/levels.mjs')
const { LQ_SOLUTIONS } = await load('games/logic-quest/solutions.mjs')
const { RR_SOLUTIONS } = await load('games/robot-run/solutions.mjs')

const { PY_BOOT } = await load('runtime/pySource.mjs')
const { buildJsSource, describeScriptError } = await load('runtime/jsSource.mjs')
const limits = await load('runtime/limits.mjs')
const { checkLevel, sampleRun, makeNonce } = await load('runtime/check.mjs')
const prog = await load('engine/progress.mjs')
const val = await load('engine/validate.mjs')
const { CB_LEVELS } = await load('games/code-breaker/levels.mjs')
const { BH_LEVELS } = await load('games/bug-hunter/levels.mjs')
const { CB_SOLUTIONS } = await load('games/code-breaker/solutions.mjs')
const { BH_SOLUTIONS } = await load('games/bug-hunter/solutions.mjs')

const F = { t: 'F' }, L = { t: 'L' }, R = { t: 'R' }, C = { t: 'C' }

test('grid engine: walking, turning and winning', () => {
  const lv = LQ_LEVELS[0]
  const ok = grid.runProgram(lv, 'quest', [F, F, F, F])
  assert.equal(ok.outcome, 'win'); assert.equal(ok.stars, 3)
  assert.equal(ok.frames[0].event, 'start'); assert.equal(ok.frames.length, 5)
  assert.deepEqual(ok.frames[4], { x: 4, y: 1, dir: 1, collected: [], recharged: [], energy: null, path: [3], event: 'move' })
  assert.equal(grid.runProgram(lv, 'quest', [F, F]).outcome, 'not-at-goal')
  assert.equal(grid.runProgram(lv, 'quest', []).outcome, 'empty')
  const turn = grid.runProgram(lv, 'quest', [R, R, R, R, F, F, F, F])
  assert.equal(turn.outcome, 'win', 'four right turns face the same way again')
})

test('grid engine: walls, edges and lava end the run with the right outcome', () => {
  assert.equal(grid.runProgram(LQ_LEVELS[0], 'quest', [L, L, F]).outcome, 'crash', 'turning round and walking off the left edge')
  assert.equal(grid.runProgram(LQ_LEVELS[0], 'quest', [F, F, F, F, F]).outcome, 'crash', 'driving off the board')
  const lava = grid.runProgram(LQ_LEVELS[3], 'quest', [F, F])
  assert.equal(lava.outcome, 'lava'); assert.equal(lava.frames.at(-1).event, 'lava')
  const wall = grid.runProgram(LQ_LEVELS[1], 'quest', [R, F])
  assert.equal(wall.outcome, 'crash'); assert.equal(wall.frames.at(-1).event, 'crash')
})

test('grid engine: stars must all be collected before the goal counts', () => {
  const lv = LQ_LEVELS[2]
  const skip = grid.runProgram(lv, 'quest', [F, F, F, F, R, F, F, R, R, R, F, F]) // avoids the second star... may end elsewhere
  assert.notEqual(skip.outcome, 'win')
  const sol = grid.runProgram(lv, 'quest', LQ_SOLUTIONS[2])
  assert.equal(sol.outcome, 'win'); assert.equal(sol.collected, 2); assert.equal(sol.totalItems, 2)
})

test('grid engine: robot energy, collect, batteries', () => {
  const lv = RR_LEVELS[0]
  assert.equal(grid.runProgram(lv, 'robot', [F, F, F, F, F]).energyLeft, 1)
  const drained = grid.runProgram(lv, 'robot', [F, F, F, F, F, F, F])
  assert.equal(drained.outcome, 'crash') // 6 energy: sixth move leaves the board before energy matters
  const l3 = RR_LEVELS[2]
  assert.equal(grid.runProgram(l3, 'robot', [F, F, F, F]).outcome, 'missing-items')
  const wasted = grid.runProgram(l3, 'robot', [C, C, C, C, C, C, C])
  assert.equal(wasted.outcome, 'energy'); assert.equal(wasted.frames.at(-1).event, 'drained')
  const l5 = RR_LEVELS[4]
  assert.equal(grid.runProgram(l5, 'robot', [F, F, C, F, F, C, F, F]).outcome, 'energy', 'straight route runs out of energy without the battery')
  const sol = grid.runProgram(l5, 'robot', RR_SOLUTIONS[4])
  assert.equal(sol.outcome, 'win'); assert.equal(sol.energyLeft, 0)
  assert.equal(sol.frames.filter((f) => f.event === 'recharge').length, 1, 'a battery works once')
})

test('grid engine: loops, while, if and runaway programs', () => {
  const rep = { t: 'REP', n: 4, body: [F, F] }
  assert.equal(grid.runProgram(LQ_LEVELS[4], 'quest', [rep]).outcome, 'win')
  assert.equal(grid.runProgram(LQ_LEVELS[4], 'quest', [{ t: 'REP', n: 2, body: [F, F] }]).outcome, 'not-at-goal')
  const forever = grid.runProgram(LQ_LEVELS[7], 'quest', [{ t: 'WHILE', c: 'notgoal', body: [] }])
  assert.equal(forever.outcome, 'too-long', 'an empty infinite loop is stopped')
  const spin = grid.runProgram(LQ_LEVELS[7], 'quest', [{ t: 'WHILE', c: 'wall', body: [L] }, { t: 'WHILE', c: 'notgoal', body: [R] }])
  assert.equal(spin.outcome, 'too-long'); assert.ok(spin.frames.length <= grid.MAX_ACTIONS + 3)
})

test('grid engine: block limits and palette are enforced', () => {
  assert.equal(grid.runProgram(LQ_LEVELS[4], 'quest', [F, F, F, F, F, F, F, F]).outcome, 'over-slots')
  assert.equal(grid.runProgram(LQ_LEVELS[0], 'quest', [{ t: 'REP', n: 3, body: [F] }]).outcome, 'invalid', 'REP is not unlocked in level 1')
  assert.equal(grid.runProgram(LQ_LEVELS[0], 'quest', [C]).outcome, 'invalid')
  assert.equal(grid.runProgram(LQ_LEVELS[4], 'quest', [{ t: 'REP', n: 500, body: [F] }]).outcome, 'invalid')
  assert.equal(grid.countBlocks([{ t: 'REP', n: 2, body: [F, { t: 'IF', c: 'clear', then: [F], else: [L, R] }] }]), 6)
})

test('grid engine: editing helpers never mutate and respect zones', () => {
  let p = []
  p = grid.addCommand(p, [], grid.makeCommand('REP', []))
  p = grid.addCommand(p, [0, 'body'], F)
  p = grid.addCommand(p, [], grid.makeCommand('IF', ['clear']))
  p = grid.addCommand(p, [1, 'else'], R)
  assert.deepEqual(p, [{ t: 'REP', n: 2, body: [F] }, { t: 'IF', c: 'clear', then: [], else: [R] }])
  const before = JSON.stringify(p)
  const q = grid.patchCommand(p, [0], { n: 120 })
  assert.equal(q[0].n, 99); assert.equal(JSON.stringify(p), before)
  assert.deepEqual(grid.removeCommand(p, [1, 'else', 0])[1].else, [])
  assert.equal(grid.addCommand(p, [9, 'body'], F).length, 3, 'a stale zone falls back to the root instead of crashing')
  const lv = LQ_LEVELS[4]
  assert.deepEqual(grid.sanitizeProgram([{ t: 'F' }, { t: 'BOOM' }, null, { t: 'REP', n: 'x', body: 5 }], lv), [{ t: 'F' }, { t: 'REP', n: 1, body: [] }])
  assert.deepEqual(grid.sanitizeProgram([{ t: 'C' }], lv), [], 'an illegal command wipes the saved program')
  assert.deepEqual(grid.sanitizeProgram('garbage', lv), [])
})

test('all 16 grid levels: valid maps, reference solution wins with 3 stars, trivial programs do not', () => {
  const sets = [['quest', LQ_LEVELS, LQ_SOLUTIONS, 'Logic Quest'], ['robot', RR_LEVELS, RR_SOLUTIONS, 'Robot Run']]
  for (const [mode, levels, sols, name] of sets) {
    assert.equal(levels.length, 8); assert.equal(sols.length, 8)
    levels.forEach((lv, i) => {
      const label = `${name} ${i + 1} (${lv.title})`
      assert.equal(lv.id, i + 1, label)
      grid.parseMap(lv.map) // throws on a malformed map
      assert.equal(lv.hints.length, 3, `${label}: three hints`); assert.ok(lv.explain.length > 20 && lv.intro.length > 20, label)
      const r = grid.runProgram(lv, mode, sols[i])
      assert.equal(r.outcome, 'win', `${label}: reference solution must win (got ${r.outcome})`)
      assert.equal(r.stars, 3, `${label}: reference solution defines par`)
      assert.equal(r.blocks, lv.par, `${label}: par must equal the reference solution's block count`)
      if (lv.slots !== null) assert.ok(r.blocks <= lv.slots, `${label}: reference fits the slot limit`)
      assert.equal(grid.validateProgram(lv, sols[i]), null, `${label}: reference uses only allowed commands`)
      // the do-nothing and the walk-forward-only programs must not win
      for (const trivial of [[], [{ t: 'F' }], [{ t: 'F' }, { t: 'F' }, { t: 'F' }], [{ t: 'L' }, { t: 'F' }]]) assert.notEqual(grid.runProgram(lv, mode, trivial).outcome, 'win', `${label}: trivial program ${JSON.stringify(trivial)}`)
    })
  }
  // the lesson of each limited level: the naive unrolled answer is rejected
  assert.equal(grid.runProgram(LQ_LEVELS[4], 'quest', [F, F, F, F, F, F, F, F]).outcome, 'over-slots')
  assert.equal(grid.runProgram(RR_LEVELS[7], 'robot', [{ t: 'WHILE', c: 'notgoal', body: [C, F] }]).outcome, 'energy', 'collecting on every square runs out of energy')
})

test('stars: par is 3 stars, then 2 up to 1.5x par, then 1', () => {
  assert.deepEqual([4, 5, 6, 7, 20].map((b) => grid.starsFor(b, 4)), [3, 2, 2, 1, 1])
})


/* ───────────── code levels: run the real sandbox sources under Python 3 / Node ───────────── */
const NONCE = 'test123'
function runPython(code, harness, stdin) {
  const script = `import json, sys\n${PY_BOOT}\n_set_stdin(json.loads(sys.argv[1]))\nerr = _play_run(sys.argv[2])\nif err: print(err, file=sys.stderr)\n`
  const r = spawnSync('python3', ['-c', script, JSON.stringify(stdin), code + '\n' + harness], { encoding: 'utf8', timeout: 3000, maxBuffer: 100_000 })
  const timedOut = r.error?.code === 'ETIMEDOUT'
  const overflow = r.error?.code === 'ENOBUFS'
  return { stdout: r.stdout ?? '', stderr: (r.stderr ?? '').trim(), ok: !timedOut && !overflow && !(r.stderr ?? '').trim(), timedOut, overflow }
}
function runJs(code, harness, stdin) {
  const { src, offset, userLines } = buildJsSource(code, harness, stdin)
  const posted = []
  try { new vm.Script(src, { filename: 'w.js' }) } catch (e) {
    const line = Number(/w\.js:(\d+)/.exec(e.stack)?.[1] ?? 0)
    return { stdout: '', stderr: describeScriptError(`${e.name}: ${e.message}`, line, offset, userLines), ok: false, timedOut: false }
  }
  const ctx = vm.createContext({ self: { postMessage: (m) => posted.push(m) } })
  try { vm.runInContext(src, ctx, { timeout: 1500, filename: 'w.js' }) } catch { return { stdout: '', stderr: 'timeout', ok: false, timedOut: true } }
  // the async function body has run synchronously; microtasks finish the call
  return new Promise((resolve) => setImmediate(() => {
    const done = posted.find((m) => m.type === 'done')
    if (posted.some((m) => m.type === 'overflow')) return resolve({ stdout: done?.stdout ?? '', stderr: done?.stderr ?? '', ok: false, timedOut: false, overflow: true })
    resolve(done ? { stdout: done.stdout, stderr: done.stderr.trim(), ok: done.ok, timedOut: false } : { stdout: '', stderr: 'no result', ok: false, timedOut: true })
  }))
}
/** The production checkLevel() with Python 3 / Node standing in for the browser sandbox. */
const exec = (req) => (req.lang === 'python' ? runPython : runJs)(req.code, req.harness, req.stdin)
const judgeCode = (level, code) => checkLevel(exec, level, code, NONCE)

const CODE_SETS = [['Code Breaker', CB_LEVELS, CB_SOLUTIONS, 'python'], ['Bug Hunter', BH_LEVELS, BH_SOLUTIONS, null]]

test('code levels: structure (8 each, 3 hints, mix of languages, test cases, clean regex)', () => {
  for (const [name, levels, sols, lang] of CODE_SETS) {
    assert.equal(levels.length, 8, name); assert.equal(sols.length, 8, name)
    levels.forEach((lv, i) => {
      const label = `${name} ${i + 1}`
      assert.equal(lv.id, i + 1, label); assert.equal(lv.hints.length, 3, `${label}: three hints`)
      assert.ok(lv.cases.length >= 1 && lv.explain.length > 30 && lv.task.length > 20, label)
      if (lang) assert.equal(lv.language, lang, label)
      for (const r of [...(lv.requires ?? []), ...(lv.forbids ?? [])]) new RegExp(r.pattern, r.flags) // must compile
      if (lv.harness) assert.ok(lv.harness.includes(limits.TEST_MARKER), `${label}: harness prints the marker`)
      assert.ok(lv.cases.some((c) => !c.hidden), `${label}: at least one visible case`)
      assert.ok(!JSON.stringify(lv).includes(sols[i].trim().slice(0, 60)) || lv.starter === sols[i], `${label}: the answer is not shipped in the level data`)
    })
  }
  assert.deepEqual(BH_LEVELS.map((l) => l.language), ['python', 'javascript', 'python', 'javascript', 'python', 'javascript', 'python', 'javascript'])
  const cats = new Set(BH_LEVELS.map((l) => l.topic))
  for (const c of ['Syntax Error', 'Incorrect Variable', 'Missing Operator', 'Incorrect Condition', 'Loop Error', 'Logic Error']) assert.ok(cats.has(c), `bug category ${c} is covered`)
})

test('code levels: every reference solution passes ALL cases (real Python 3 / Node)', async () => {
  for (const [name, levels, sols] of CODE_SETS) {
    for (let i = 0; i < levels.length; i++) {
      const { verdict, runs } = await judgeCode(levels[i], sols[i])
      assert.deepEqual(verdict.staticFailures, [], `${name} ${i + 1}: static checks`)
      verdict.cases.forEach((c, k) => assert.ok(c.pass, `${name} ${i + 1} case ${k}: expected ${JSON.stringify(c.expected)} got ${JSON.stringify(c.got)} err=${c.error} stderr=${runs[k].stderr}`))
      assert.equal(verdict.passed, true, `${name} ${i + 1}`)
    }
  }
})

test('code levels: every starter fails (the bugs are real, the missions are not pre-solved)', async () => {
  for (const [name, levels] of CODE_SETS) {
    for (const lv of levels) {
      const { verdict } = await judgeCode(lv, lv.starter)
      assert.equal(verdict.passed, false, `${name} ${lv.id} (${lv.title}) must not pass untouched`)
    }
  }
})

test('bug hunter: errors point at the right line of the STUDENT code, and the endless loop is stopped', async () => {
  const expectLine = { 1: 3, 2: 2, 3: 4, 4: 4 } // syntax / name errors
  for (const [id, line] of Object.entries(expectLine)) {
    const lv = BH_LEVELS[id - 1]
    const { runs } = await judgeCode(lv, lv.starter)
    assert.equal(runs[0].ok, false, `bug ${id} reports an error`)
    assert.equal(val.errorLine(runs[0].stderr, lv.starter.split('\n').length), line, `bug ${id}: "${runs[0].stderr}"`)
  }
  const { runs } = await judgeCode(BH_LEVELS[6], BH_LEVELS[6].starter)
  assert.ok(runs[0].timedOut || runs[0].overflow, 'while-True style loop is cut off by time or output limit')
  // logic bugs run cleanly but print the wrong thing
  for (const id of [5, 8]) { const lv = BH_LEVELS[id - 1]; const { runs: r } = await judgeCode(lv, lv.starter); assert.equal(r[0].ok, true, `bug ${id} has no crash`) }
})

test('code levels: shortcuts do not pass', async () => {
  // hard-coding one expected answer fails the other cases
  for (const id of [3, 4, 5, 6, 7]) {
    const lv = CB_LEVELS[id - 1]
    const { verdict } = await judgeCode(lv, `print(${JSON.stringify(lv.cases[0].expected)})`)
    assert.equal(verdict.passed, false, `Code Breaker ${id}: printing one fixed answer`)
  }
  // concept check: the maths-only answer produces the right numbers but skips the loop the mission teaches
  const noLoop = await judgeCode(CB_LEVELS[5], 'n = int(input())\nm = n // 2\nprint(m * (m + 1))')
  assert.ok(noLoop.verdict.cases.every((c) => c.pass), 'the numbers are right')
  assert.equal(noLoop.verdict.passed, false); assert.deepEqual(noLoop.verdict.staticFailures, ['Use a loop (for or while).'])
  // keywords in comments do not count
  const commented = await judgeCode(CB_LEVELS[2], '# if else\nprint("ACCESS GRANTED")')
  assert.equal(commented.verdict.passed, false)
  // printing the answer instead of fixing the loop is refused
  const hard = await judgeCode(BH_LEVELS[5], 'for (let i = 0; i < 1; i++) {}\nconsole.log(15)')
  assert.equal(hard.verdict.passed, false); assert.match(hard.verdict.staticFailures[0], /Fix the loop/)
  // function level: printing inside the function, or the harness marker + expected text, cannot fake a pass
  const faked = await judgeCode(CB_LEVELS[7], `def is_strong(p):\n    return 1\nprint("${limits.TEST_MARKER}")\nprint("False\\nFalse\\nTrue\\nFalse\\nTrue\\nTrue")\nimport sys\nsys.exit()`)
  assert.equal(faked.verdict.passed, false, 'early exit with a forged marker')
  const wrongType = await judgeCode(CB_LEVELS[7], 'def is_strong(p):\n    return len(p) >= 8')
  assert.equal(wrongType.verdict.passed, false, 'half of the rule is not enough')
  // a stub that prints instead of returning
  const prints = await judgeCode(BH_LEVELS[7], 'function average(a, b, c) { console.log(6); }')
  assert.equal(prints.verdict.passed, false)
})

test('sandbox sources: input() has no prompt, output is capped, blocked APIs are gone, errors are described', async () => {
  const py = runPython('x = input("Name? ")\nprint("hi " + x)', '', ['Sam'])
  assert.equal(py.stdout, 'hi Sam\n'); assert.equal(py.ok, true)
  assert.match(runPython('input()', '', []).stderr, /^EOFError: .* \(line 1\)$/)
  assert.match(runPython('def f():\n    return 1/0\nf()', '', []).stderr, /^ZeroDivisionError: division by zero \(line 2\)$/)
  const js = await runJs('const a = input(); console.log("got", a, 1 + 1, true, [1, "x"], null)', '', ['q'])
  assert.equal(js.stdout, 'got q 2 true [1, "x"] null\n')
  const gone = await runJs('console.log(typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof importScripts, typeof indexedDB)', '', [])
  assert.equal(gone.stdout, 'undefined undefined undefined undefined undefined\n')
  assert.equal((await runJs('while (true) { console.log("spam spam spam") }', '', [])).overflow, true, 'output cap stops a flood')
  const err = await runJs('const a = 1\nnull.x', '', [])
  assert.equal(err.ok, false); assert.match(err.stderr, /^TypeError: .* \(line 2\)$/)
  const odd = await runJs('console.log(input())', '', ["$& $' __OFFSET__"])
  assert.equal(odd.stdout, "$& $' __OFFSET__\n", 'special replacement patterns in input are inert')
})

test('output judge: normalisation and error-line parsing', () => {
  assert.equal(val.normalize('a  \r\nb\n\n\n'), 'a\nb')
  assert.equal(val.errorLine('NameError: name \'x\' is not defined (line 4)', 5), 4)
  assert.equal(val.errorLine('NameError: x (line 40)', 5), null, 'lines past the student code (the harness) are ignored')
  assert.equal(val.errorLine('no line here', 5), null)
  const lv = CB_LEVELS[7]
  assert.deepEqual(val.splitOutput(lv, 'n1', 'noise\n@@T-n1@@\nTrue\n'), { stdout: 'noise\n', harnessOut: 'True\n' })
  assert.equal(val.splitOutput(lv, 'n1', 'only noise').harnessOut, '')
})

/* ───────────── configuration ⇄ SQL migration stay in step; the migration's security shape ───────────── */
const cfg = await load('config.mjs')
const dailyMod = await load('engine/daily.mjs')
const SQL = fs.readFileSync('supabase/migrations/20261121_play_area.sql', 'utf8')
const SCHEMA_SQL = fs.readFileSync('supabase/schema.sql', 'utf8')

test('XP configuration in config.ts equals the seeds in the migration', () => {
  const seeds = Object.fromEntries([...SQL.matchAll(/\('(\w+)', (\d+)\)/g)].map((m) => [m[1], Number(m[2])]))
  assert.deepEqual(seeds, { level_xp: cfg.XP.level, no_mistakes_bonus: cfg.XP.noMistakes, first_try_bonus: cfg.XP.firstTry, full_game_bonus: cfg.XP.fullGame, daily_xp: cfg.XP.daily, perf_bonus_xp: cfg.XP.perf, min_seconds: cfg.MIN_SECONDS })
})

test('achievement ids and game ids match the SQL check constraints', () => {
  const ach = /achievement_id in \(([^)]*)\)/.exec(SQL)[1].match(/'([\w-]+)'/g).map((x) => x.replace(/'/g, ''))
  assert.deepEqual([...ach].sort(), cfg.ACHIEVEMENTS.map((a) => a.id).sort())
  for (const m of SQL.matchAll(/game\s+text\s+not null check \(game in \(([^)]*)\)\)/g)) assert.deepEqual(m[1].match(/'([\w-]+)'/g).map((x) => x.replace(/'/g, '')), [...cfg.GAME_ORDER])
  // the "achievement" loop in play_submit covers every achievement
  for (const a of cfg.ACHIEVEMENTS) assert.ok(SQL.includes(`('${a.id}',`), `play_submit evaluates ${a.id}`)
})

test('daily challenge: TypeScript and SQL pick the same level for any day', () => {
  assert.ok(SQL.includes(`date '${cfg.DAILY.epoch}'`)); assert.ok(SQL.includes(`* ${cfg.DAILY.step}) % ${cfg.DAILY.slots})`))
  assert.ok(SQL.includes("array['logic-quest', 'code-breaker', 'bug-hunter', 'robot-run']") && cfg.GAME_ORDER.join() === 'logic-quest,code-breaker,bug-hunter,robot-run')
  assert.ok(SQL.includes('(s / 4) % 8 + 1') && SQL.includes('[s % 4 + 1]'))
  // emulate the SQL (integer maths) independently and compare for two years of days
  const sql = (day) => { const d = Math.floor(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8)) / 864e5) - Math.floor(Date.UTC(2026, 0, 1) / 864e5); const slot = (((d * 13) % 32) + 32) % 32; return { slot, game: cfg.GAME_ORDER[slot % 4], level: (Math.floor(slot / 4) % 8) + 1 } }
  const seen = new Set()
  for (let i = 0; i < 800; i++) { const day = new Date(Date.UTC(2026, 0, 1) + i * 864e5).toISOString().slice(0, 10); assert.deepEqual(dailyMod.dailyChallenge(day), sql(day), day); if (i < 32) seen.add(`${sql(day).game}:${sql(day).level}`) }
  assert.equal(seen.size, 32, 'a 32-day cycle visits every level exactly once')
  assert.equal(dailyMod.utcDay(new Date('2026-11-21T23:59:59Z')), '2026-11-21')
  assert.deepEqual(dailyMod.dailyChallenge('2025-12-31').slot, ((((-1) * 13) % 32) + 32) % 32, 'days before the epoch still map to a valid slot')
})

test('migration security shape: read-only tables, trusted functions, one payout per key', () => {
  assert.ok(!/grant\s+(insert|update|delete|all)[^;]*play_/i.test(SQL), 'no write grant on any play_ table')
  assert.ok(/grant select on public\.play_config.*to authenticated/s.test(SQL))
  assert.match(SQL, /revoke all on public\.play_config.*from public, anon, authenticated/s)
  for (const t of ['play_config', 'play_daily_challenges', 'play_attempts', 'play_game_progress', 'play_xp_ledger', 'play_achievements']) assert.ok(SQL.includes(`alter table public.${t}`) && SQL.includes(`enable row level security`), `RLS on ${t}`)
  const fns = [...SQL.matchAll(/create or replace function public\.(\w+)\(([\s\S]*?)\n\$\$;/g)]
  assert.equal(fns.length, 5)
  for (const [whole, name] of fns) { assert.match(whole, /security definer/, `${name} is security definer`); assert.match(whole, /set search_path = ''/, `${name} pins search_path`) }
  assert.match(SQL, /primary key \(user_id, key\)/, 'ledger: one row per reward key')
  assert.match(SQL, /on conflict \(user_id, key\) do nothing/, 'play_grant is idempotent')
  for (const f of ['play_cfg(text)', 'play_grant(uuid, text, integer, text)']) assert.ok(SQL.includes(`revoke all on function public.${f} from public, anon, authenticated`), `${f} is internal`)
  for (const f of ['play_start(text, integer)', 'play_submit(uuid, integer, integer, integer, text)', 'play_summary()']) { assert.ok(SQL.includes(`revoke all on function public.${f} from public, anon`)); assert.ok(SQL.includes(`grant execute on function public.${f} to authenticated`)) }
  // the client has no parameter through which to send XP
  assert.ok(!/play_submit\([^)]*xp/i.test(SQL.split('create or replace function public.play_submit')[1].split('returns')[0]))
  assert.match(SQL, /raise exception 'too_fast'/); assert.match(SQL, /raise exception 'not_authenticated'/); assert.match(SQL, /if a\.submitted_at is not null then return a\.result/)
  assert.ok(SQL.includes('(select auth.uid())'), 'uses the initplan-friendly auth.uid() form of the existing schema')
  assert.ok(!SQL.toLowerCase().includes('drop table') && !SQL.toLowerCase().includes('truncate') && !/delete from/i.test(SQL), 'never destroys data')
})

test('schema.sql (the full idempotent setup file) contains the Play Area section', () => {
  assert.ok(SCHEMA_SQL.includes('create or replace function public.play_submit'), 'run schema.sql once and you get the Play Area too')
})

test('player level curve', () => {
  assert.equal(cfg.playerLevel(0).level, 1); assert.equal(cfg.playerLevel(99).level, 1); assert.equal(cfg.playerLevel(100).level, 2)
  assert.deepEqual([1, 2, 3, 4, 5].map(cfg.xpForLevel), [0, 100, 300, 600, 1000])
  const l = cfg.playerLevel(450); assert.equal(l.level, 3); assert.equal(l.into, 150); assert.equal(l.need, 300); assert.equal(l.pct, 50); assert.equal(l.toNext, 150)
  assert.equal(cfg.playerLevel(10 ** 9).level, cfg.MAX_PLAYER_LEVEL); assert.equal(cfg.playerLevel(10 ** 9).pct, 100)
  // what a perfect player can earn from the 32 levels: configured, and reachable levels make sense
  const max = 32 * (cfg.XP.level + cfg.XP.noMistakes + cfg.XP.firstTry) + 4 * cfg.XP.fullGame + 8 * cfg.XP.perf
  assert.ok(max > cfg.xpForLevel(8) && max < cfg.xpForLevel(12), `max XP ${max} lands between player levels 8 and 12`)
})


/* ───────────── progress, unlocking, achievements, streaks ───────────── */
const P = (game, level, extra = {}) => ({ game, level, firstClearedAt: '2026-11-20T10:00:00Z', bestStars: null, attempts: 1, perfect: false, ...extra })
const SUM = (progress, rest = {}) => ({ progress, achievements: [], totalXp: 0, activity: [], days: [], dailiesDone: 0, dailyClaimedToday: false, ...rest })

test('progress: stats, next level and sequential unlocking', () => {
  const s = SUM([P('logic-quest', 1, { perfect: true }), P('logic-quest', 2), P('code-breaker', 1, { perfect: true })], { days: ['2026-11-19', '2026-11-20'], dailiesDone: 1 })
  assert.deepEqual(prog.deriveStats(s), { done: { 'logic-quest': 2, 'code-breaker': 1, 'bug-hunter': 0, 'robot-run': 0 }, total: 3, perfect: 2, days: 2, dailies: 1 })
  assert.equal(prog.gamePct(s, 'logic-quest'), 25); assert.equal(prog.nextLevel(s, 'logic-quest'), 3); assert.equal(prog.nextLevel(s, 'bug-hunter'), 1)
  const day = '2026-11-21' // not the daily challenge of bug-hunter level 5, see below
  assert.equal(prog.isUnlocked(s, 'logic-quest', 1, day), true); assert.equal(prog.isUnlocked(s, 'logic-quest', 3, day), true)
  assert.equal(prog.isUnlocked(s, 'logic-quest', 4, day), false); assert.equal(prog.isUnlocked(s, 'logic-quest', 9, day), false); assert.equal(prog.isUnlocked(s, 'logic-quest', 0, day), false)
  const d = dailyMod.dailyChallenge(day)
  const locked = SUM([])
  if (d.level > 1) assert.equal(prog.isUnlocked(locked, d.game, d.level, day), true, "today's daily level is always playable")
  const full = SUM(Array.from({ length: 8 }, (_, i) => P('robot-run', i + 1)))
  assert.equal(prog.nextLevel(full, 'robot-run'), 8, 'a finished game points at its last level')
})

test('progress: achievements show real progress and unlock state', () => {
  const s = SUM([...Array.from({ length: 8 }, (_, i) => P('logic-quest', i + 1, { perfect: i < 5 }))], { achievements: [{ id: 'first-mission', at: 'x' }], days: ['a', 'b'] })
  const byId = Object.fromEntries(prog.achievementState(s).map((a) => [a.def.id, a]))
  assert.deepEqual([byId['logic-master'].value, byId['logic-master'].goal], [8, 8])
  assert.deepEqual([byId['code-warrior'].value, byId['code-warrior'].goal], [0, 8])
  assert.deepEqual([byId['flawless'].value, byId['flawless'].goal], [5, 5]); assert.deepEqual([byId['consistency'].value, byId['consistency'].goal], [2, 3])
  assert.equal(byId['first-mission'].at, 'x'); assert.equal(byId['logic-master'].at, null, 'only the server unlocks')
})

test('progress: streak counts consecutive UTC days ending today or yesterday', () => {
  assert.equal(prog.playStreak(['2026-11-19', '2026-11-20', '2026-11-21'], '2026-11-21'), 3)
  assert.equal(prog.playStreak(['2026-11-19', '2026-11-20'], '2026-11-21'), 2, 'yesterday keeps the streak alive')
  assert.equal(prog.playStreak(['2026-11-18'], '2026-11-21'), 0); assert.equal(prog.playStreak(['2026-11-01', '2026-11-21'], '2026-11-21'), 1)
  assert.equal(prog.playStreak([], '2026-11-21'), 0); assert.equal(prog.playStreak(['2026-12-31', '2027-01-01'], '2027-01-01'), 2, 'year boundary')
})

test('checkLevel: a timeout stops the remaining cases; sampleRun uses the first input; nonces are unique', async () => {
  let calls = 0
  const slow = async () => { calls++; return { stdout: '', stderr: '', ok: false, timedOut: true } }
  const r = await checkLevel(slow, CB_LEVELS[3], 'while True: pass')
  assert.equal(calls, 1, 'does not wait for the other 5 cases'); assert.equal(r.verdict.passed, false); assert.equal(r.runs.length, 6); assert.ok(r.verdict.cases.every((c) => c.timedOut))
  const seen = []
  await sampleRun(async (req) => { seen.push(req); return { stdout: '', stderr: '', ok: true, timedOut: false } }, CB_LEVELS[2], 'x')
  assert.deepEqual(seen[0].stdin, ['7391'])
  assert.notEqual(makeNonce(), makeNonce())
  const h = await sampleRun(async (req) => { seen.push(req); return { stdout: '', stderr: '', ok: true, timedOut: false } }, CB_LEVELS[7], 'x')
  assert.ok(!seen.at(-1).harness.includes(limits.TEST_MARKER) && /@@T-\w+@@/.test(seen.at(-1).harness), 'the public marker is replaced by a one-off token'); assert.equal(h.harnessOut, '')
})

test('presentation helpers: initial frame and cumulative rotation', () => {
  const f = grid.initialFrame(RR_LEVELS[0], 'robot')
  assert.deepEqual(f, { x: 0, y: 1, dir: 1, collected: [], recharged: [], energy: 6, path: null, event: 'start' })
  assert.equal(grid.initialFrame(LQ_LEVELS[0], 'quest').energy, null)
  // facing north (0) after a west->north left... right turns from west: 270 -> 360 (not back to 0)
  const frames = [{ dir: 3 }, { dir: 0 }, { dir: 1 }, { dir: 0 }, { dir: 3 }, { dir: 3 }]
  assert.deepEqual(grid.frameAngles(frames), [270, 360, 450, 360, 270, 270])
  const run = grid.runProgram(LQ_LEVELS[5], 'quest', LQ_SOLUTIONS[5])
  const a = grid.frameAngles(run.frames); for (let i = 1; i < a.length; i++) assert.ok(Math.abs(a[i] - a[i - 1]) <= 90, 'no animation ever spins more than a quarter turn per step')
})

/* ───────────── every UI string of the Play Area has an Arabic translation ───────────── */
test('i18n: every translatable Play Area string is in the Arabic dictionary, with matching placeholders', async () => {
  const arSrc = module.stripTypeScriptTypes(fs.readFileSync('src/i18n/ar.ts', 'utf8'))
  fs.writeFileSync(path.join(out, 'ar.mjs'), arSrc)
  const { AR } = await import(path.join(out, 'ar.mjs'))
  const dupes = (fs.readFileSync('src/i18n/ar.ts', 'utf8').match(/^\s*"((?:[^"\\]|\\.)*)"\s*:/gm) ?? []); assert.equal(new Set(dupes).size, dupes.length, 'no duplicate keys in the dictionary')
  const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name) && !/solutions\.ts$/.test(e.name)) files.push(p) } }; walk(root)
  const keys = new Set()
  const add = (k) => k && keys.add(k.replace(/\\'/g, "'"))
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8')
    for (const m of s.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1])
    if (/config\.ts$|registry\.ts$/.test(f)) for (const m of s.matchAll(/\b(?:title|description|category|difficulty|blurb):\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1])
    if (/levels\.ts$/.test(f)) for (const m of s.matchAll(/\b(?:title|goal|topic|message):\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1])
    if (/levels\.ts$/.test(f)) for (const m of s.matchAll(/message:\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1])
  }
  for (const l of ['Move forward', 'Turn left', 'Turn right', 'Collect', 'If / else', 'path ahead is clear', 'wall ahead', 'item here', 'on the goal', 'not on the goal']) add(l)
  for (const x of ['Level cleared', 'No mistakes', 'First try', 'Efficient program', 'Game complete', 'Daily challenge']) add(x) // labels the server sends
  const brand = new Set(['Logic Quest', 'Code Breaker', 'Bug Hunter', 'Robot Run']) // game names stay in English everywhere
  const missing = [...keys].filter((k) => !(k in AR) && !brand.has(k))
  assert.deepEqual(missing, [], 'add these to src/i18n/ar.ts')
  const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
  for (const k of keys) if (k in AR) assert.equal(ph(AR[k]), ph(k), `placeholders differ for "${k}"`)
  assert.ok(keys.size > 250, `scanned ${keys.size} strings`)
})
