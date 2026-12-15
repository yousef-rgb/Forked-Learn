// Tests for the Codeverse upgrade of the Play Area (pure logic + the real sandbox preludes under Python 3 / Node). Run with:  npm run test:play
//   • Code-to-World: the approved-command protocol is strict, the simulation decides consequences, real programs move the world
//   • world map, mission model, mastery and collectibles (added below as those modules appear)
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { spawnSync } from 'node:child_process'
import { load, out, root } from './lib/load-play.mjs'

const { PY_BOOT } = await load('runtime/pySource.mjs')
const { buildJsSource, describeScriptError } = await load('runtime/jsSource.mjs')
const limits = await load('runtime/limits.mjs')
const W = await load('runtime/world.mjs')
const S = await load('gameplay/station.mjs')
const { STATION_SOLUTIONS } = await load('gameplay/solutions.mjs')

/* ───────────── a stand-in sandbox: the SAME preludes the browser workers use, run by real Python 3 / Node ───────────── */
function runPy(code, world) {
  const script = `import json, sys\n${PY_BOOT}\n_set_stdin([])\n_set_world(sys.argv[1])\nerr = _play_run(sys.argv[2])\nif err: print(err, file=sys.stderr)\nsys.stdout.write("\\n@@EV@@" + _world_take())\n`
  const r = spawnSync('python3', ['-c', script, world ?? '', code], { encoding: 'utf8', timeout: 4000, maxBuffer: 1_000_000 })
  const timedOut = r.error?.code === 'ETIMEDOUT'
  const raw = r.stdout ?? ''
  const i = raw.lastIndexOf('\n@@EV@@')
  const stderr = (r.stderr ?? '').trim()
  return { stdout: i < 0 ? raw : raw.slice(0, i), events: i < 0 ? undefined : raw.slice(i + 7), stderr, ok: !timedOut && !stderr, timedOut }
}
function runJs(code, world) {
  const { src, offset, userLines } = buildJsSource(code, '', [], world ?? null)
  const posted = []
  try { new vm.Script(src, { filename: 'w.js' }) } catch (e) {
    const line = Number(/w\.js:(\d+)/.exec(e.stack)?.[1] ?? 0)
    return { stdout: '', stderr: describeScriptError(`${e.name}: ${e.message}`, line, offset, userLines), ok: false, timedOut: false }
  }
  const ctx = vm.createContext({ self: { postMessage: (m) => posted.push(m) } })
  try { vm.runInContext(src, ctx, { timeout: 1500, filename: 'w.js' }) } catch { return { stdout: '', stderr: 'timeout', ok: false, timedOut: true } }
  return new Promise((resolve) => setImmediate(() => {
    const done = posted.find((m) => m.type === 'done')
    resolve(done ? { stdout: done.stdout, stderr: done.stderr.trim(), ok: done.ok, timedOut: false, events: done.events } : { stdout: '', stderr: 'no result', ok: false, timedOut: true })
  }))
}
const exec = async (req) => (req.lang === 'python' ? runPy(req.code, req.world) : runJs(req.code, req.world))
const SEEDS = [1, 7, 4242, 99991, 31337]
const solve = (id, lang, seeds = SEEDS) => S.runStation(exec, S.stationMission(id), lang, STATION_SOLUTIONS[id][lang], seeds)
const failedLabels = (rep) => rep.runs.flatMap((r) => r.objectives.filter((o) => !o.pass).map((o) => o.id))

/* ───────────── the protocol ───────────── */
test('world protocol: approved commands are accepted exactly, everything else is refused and counted', () => {
  const good = [{ k: 'activateCell', id: 3 }, { k: 'openDoor', id: 0 }, { k: 'sendMessage', text: 'max:42' }, { k: 'restock', item: 'bolts', qty: 12 }]
  const p = W.parseWorldEvents(JSON.stringify(good))
  assert.deepEqual(p.events, good); assert.equal(p.rejected, 0); assert.equal(p.truncated, false)
  const bad = [
    { k: 'activateCell' }, { k: 'activateCell', id: 3, extra: 1 }, { k: 'activateCell', id: -1 }, { k: 'activateCell', id: 1.5 }, { k: 'activateCell', id: '3' },
    { k: 'activateCell', id: 1e9 }, { k: 'activateCell', id: NaN }, { k: 'openDoor', id: null }, { k: 'sendMessage', text: 'x'.repeat(81) }, { k: 'sendMessage', text: 'a\nb' },
    { k: 'sendMessage', text: 7 }, { k: 'restock', item: '../etc/passwd', qty: 1 }, { k: 'restock', item: 'bolts', qty: 0 }, { k: 'restock', item: 'bolts', qty: 100 },
    { k: 'eval', code: 'alert(1)' }, { k: '__proto__' }, { k: 'fetch', url: 'https://x' }, { id: 1 }, 'activateCell', 5, null, [], [{ k: 'activateCell', id: 1 }],
  ]
  const q = W.parseWorldEvents(bad)
  assert.equal(q.events.length, 0, JSON.stringify(q.events)); assert.equal(q.rejected, bad.length)
  assert.deepEqual(W.WORLD_COMMANDS, ['activateCell', 'openDoor', 'sendMessage', 'restock'])
})

test('world protocol: junk, oversize and flooding input never throws and is capped', () => {
  for (const junk of ['not json', '{', '{"k":"activateCell"}', '"str"', '42', 'null', undefined, null, 7, {}, { length: 5 }]) assert.doesNotThrow(() => W.parseWorldEvents(junk))
  assert.equal(W.parseWorldEvents('not json').rejected, 1)
  assert.deepEqual(W.parseWorldEvents(undefined), { events: [], rejected: 0, truncated: false })
  assert.equal(W.parseWorldEvents({ k: 'activateCell', id: 1 }).rejected, 1, 'an object instead of a list is refused')
  const flood = Array.from({ length: 500 }, () => ({ k: 'activateCell', id: 1 }))
  const f = W.parseWorldEvents(flood); assert.equal(f.events.length, limits.WORLD_MAX_EVENTS); assert.equal(f.truncated, true)
  const huge = W.parseWorldEvents('[' + '{"k":"activateCell","id":1},'.repeat(5000) + '{"k":"activateCell","id":1}]'); assert.equal(huge.truncated, true); assert.equal(huge.events.length, 0, 'over the byte cap nothing is even parsed')
  // a hostile object with a throwing getter / prototype tricks must not escape the parser
  const evil = { get k() { throw new Error('boom') } }
  assert.equal(W.parseWorldEvent(evil), null, 'a hostile object is refused, not thrown')
  assert.equal(W.parseWorldEvents([evil, { k: 'activateCell', id: 1 }, new Proxy({}, { get() { throw new Error('trap') }, ownKeys() { throw new Error('trap') } })]).rejected, 2)
  const viaJson = W.parseWorldEvents(JSON.stringify([{ k: 'activateCell', id: 1, ['__proto__']: { polluted: true } }]))
  assert.equal(({}).polluted, undefined, 'no prototype pollution')
  assert.ok(viaJson.events.length <= 1)
})

/* ───────────── the simulation decides the consequences ───────────── */
test('simulation: cells, overload, doors, breaches, messages and restocks follow the station rules', () => {
  const snap = {
    cells: [{ id: 0, charge: 0, temp: 40 }, { id: 1, charge: 0, temp: 80 }, { id: 2, charge: 0, temp: 79 }],
    doors: [{ id: 0, inside: 100, outside: 102 }, { id: 1, inside: 100, outside: 103 }],
    readings: [], stock: { bolts: 2 }, minimum: { bolts: 10 },
  }
  const sim = S.simulate(snap, [
    { k: 'activateCell', id: 0 }, { k: 'activateCell', id: 0 }, { k: 'activateCell', id: 1 }, { k: 'activateCell', id: 2 }, { k: 'activateCell', id: 9 },
    { k: 'openDoor', id: 0 }, { k: 'openDoor', id: 1 }, { k: 'openDoor', id: 1 }, { k: 'sendMessage', text: 'hi' }, { k: 'restock', item: 'bolts', qty: 4 }, { k: 'restock', item: 'bolts', qty: 4 }, { k: 'restock', item: 'gold', qty: 1 },
  ])
  assert.deepEqual(sim.frames.map((f) => f.effect), ['start', 'online', 'already', 'overload', 'online', 'unknown', 'open', 'breach', 'already', 'message', 'restock', 'restock', 'unknown'])
  const end = sim.final
  assert.deepEqual(end.on, [0, 2]); assert.deepEqual(end.burned, [1], '80 degrees burns out, 79 does not'); assert.deepEqual(end.open, [0], 'a gap of exactly 2 is safe')
  assert.deepEqual(end.breached, [1], 'a gap of 3 decompresses'); assert.deepEqual(end.messages, ['hi']); assert.deepEqual(end.restocked, { bolts: 8 })
  assert.equal(sim.frames[0].on.length, 0, 'every frame is a full snapshot: the scene can jump to any step')
  assert.equal(S.simulate(snap, []).frames.length, 1)
  const many = S.simulate(snap, Array.from({ length: 50 }, () => ({ k: 'sendMessage', text: 'x' })))
  assert.equal(many.final.messages.length, 20, 'stored messages are capped')
})

test('station missions: structure, seeded determinism and the invariants each lesson relies on', () => {
  assert.equal(S.STATION_MISSIONS.length, 5)
  assert.deepEqual(S.STATION_MISSIONS.map((m) => m.no), [1, 2, 3, 4, 5]); assert.equal(new Set(S.STATION_MISSIONS.map((m) => m.id)).size, 5)
  for (const m of S.STATION_MISSIONS) {
    assert.equal(m.hints.length, 3, m.id); assert.ok(m.explain.length > 40 && m.task.length > 30 && m.story.length > 30, m.id)
    assert.ok(m.starter.python.length > 20 && m.starter.javascript.length > 20, m.id); assert.ok(m.skills.includes('python'), m.id)
    assert.deepEqual(m.snapshot(5), m.snapshot(5), `${m.id}: same seed, same station`)
    assert.notDeepEqual(m.snapshot(5), m.snapshot(6), `${m.id}: a different seed is a different station`)
    for (const rule of m.requires ?? []) new RegExp(rule.pattern, rule.flags)
    for (const lang of ['python', 'javascript']) assert.ok(!STATION_SOLUTIONS[m.id][lang] || m.starter[lang] !== STATION_SOLUTIONS[m.id][lang], 'starter is not the answer')
  }
  for (let seed = 1; seed <= 300; seed++) {
    const [m1, m2, m3, m4, m5] = S.STATION_MISSIONS.map((m) => m.snapshot(seed))
    assert.equal(m1.cells.length, 6); assert.ok(m1.cells.every((c) => c.temp < S.OVERHEAT), 'reactor restart has no hot cells')
    const hot = m2.cells.filter((c) => c.temp >= S.OVERHEAT).length; assert.ok(hot >= 2 && hot <= 3 && m2.cells.length - hot >= 5, `seed ${seed}: overload guard mixes hot and safe`)
    const good = m3.doors.filter((d) => Math.abs(d.inside - d.outside) <= 2).length; assert.ok(good >= 2 && good <= 3, `seed ${seed}: airlock mixes safe and unsafe doors`)
    assert.ok(m4.readings.length >= 7 && m4.readings.length <= 10)
    const low = Object.keys(m5.minimum).filter((i) => m5.stock[i] < m5.minimum[i]).length; assert.ok(low >= 2 && low <= 3 && Object.keys(m5.minimum).length === 5, `seed ${seed}: supply run has shortages and surpluses`)
    assert.ok(Object.keys(m5.minimum).every((i) => m5.minimum[i] - m5.stock[i] <= 30), 'a shortage always fits one restock call (1 to 99)')
  }
})

/* ───────────── real programs, real sandboxes, visible consequences ───────────── */
for (const lang of ['python', 'javascript']) {
  test(`code-to-world (${lang}): every reference solution passes every seed; the starter does nothing and fails`, async () => {
    for (const m of S.STATION_MISSIONS) {
      const rep = await solve(m.id, lang)
      assert.deepEqual(rep.staticFailures, [], `${m.id}: static checks`)
      assert.equal(rep.runs.length, SEEDS.length)
      for (const r of rep.runs) { assert.equal(r.ran, true, `${m.id} seed ${r.seed}: ${r.stderr}`); assert.equal(r.rejected, 0); assert.ok(r.commands > 0, `${m.id}: the program really sent commands`) }
      assert.equal(rep.passed, true, `${m.id}: failed ${JSON.stringify(failedLabels(rep))}`)
      const idle = await S.runStation(exec, m, lang, m.starter[lang], [3, 4])
      assert.equal(idle.passed, false, `${m.id}: an untouched starter must not pass`)
      assert.ok(idle.runs.every((r) => r.objectives.some((o) => !o.pass)), `${m.id}: and it says which objective is open`)
    }
  })
}

test('code-to-world: both languages record the same commands for the same station', async () => {
  for (const m of S.STATION_MISSIONS) {
    for (const seed of [11, 222]) {
      const snap = JSON.stringify(m.snapshot(seed))
      const py = W.parseWorldEvents((await exec({ lang: 'python', code: STATION_SOLUTIONS[m.id].python, world: snap })).events).events
      const js = W.parseWorldEvents((await exec({ lang: 'javascript', code: STATION_SOLUTIONS[m.id].javascript, world: snap })).events).events
      assert.deepEqual(py, js, `${m.id} seed ${seed}`)
    }
  }
})

test('code-to-world: the world reacts to what the code did, not to a generic success', async () => {
  const M = (id) => S.stationMission(id)
  // partial: only the first three cells -> the scene and the objective name exactly what is still offline
  const part = await S.runStation(exec, M('reactor-restart'), 'python', 'import station\nfor c in station.cells()[:3]:\n    station.activate_cell(c["id"])\n', [5])
  assert.equal(part.passed, false); assert.deepEqual(part.runs[0].frames.at(-1).on, [0, 1, 2]); assert.equal(part.runs[0].objectives[0].detail, 'offline: 3, 4, 5')
  // no loop: right result, but the lesson (a loop) is missing
  const manual = await S.runStation(exec, M('reactor-restart'), 'python', 'import station\n' + [0, 1, 2, 3, 4, 5].map((i) => `station.activate_cell(${i})`).join('\n') + '\n', [5])
  assert.ok(manual.runs[0].objectives.every((o) => o.pass), 'the six calls do light every cell'); assert.equal(manual.passed, false); assert.deepEqual(manual.staticFailures, ['Use a loop (for or while).'])
  // overload: switching on everything burns the hot cells
  const burn = await S.runStation(exec, M('overload-guard'), 'python', 'import station\nfor c in station.cells():\n    if c["temp"] > -1:\n        station.activate_cell(c["id"])\n', [8])
  assert.equal(burn.passed, false); assert.deepEqual(failedLabels(burn), ['no-overload']); assert.ok(burn.runs[0].frames.at(-1).burned.length >= 2); assert.ok(burn.runs[0].frames.some((f) => f.effect === 'overload'))
  // airlock: open every door -> breaches
  const breach = await S.runStation(exec, M('airlock-control'), 'javascript', 'function ok(d) { return true; }\nfor (const d of station.doors()) { if (ok(d)) station.openDoor(d.id); }', [8])
  assert.equal(breach.passed, false); assert.deepEqual(failedLabels(breach), ['no-breach']); assert.ok(breach.runs[0].frames.at(-1).breached.length >= 2)
  // supply: over-ordering is wrong even when nothing is missing
  const extra = await S.runStation(exec, M('supply-run'), 'python', 'import station\nfor item in station.minimum():\n    station.restock(item, 5)\n', [8])
  assert.equal(extra.passed, false); assert.ok(failedLabels(extra).includes('restock'))
})

test('code-to-world: a hard-coded or printed answer cannot pass because every check uses new stations', async () => {
  const snap = S.stationMission('sensor-sweep').snapshot(SEEDS[0]).readings
  const hard = `import station\nstation.send_message("max:${Math.max(...snap)}")\nstation.send_message("min:${Math.min(...snap)}")\nstation.send_message("sum:${snap.reduce((a, b) => a + b, 0)}")\n`
  const first = await S.runStation(exec, S.stationMission('sensor-sweep'), 'python', hard, [SEEDS[0]])
  assert.equal(first.passed, true, 'it works on the one station it was written for…')
  const many = await S.runStation(exec, S.stationMission('sensor-sweep'), 'python', hard, SEEDS)
  assert.equal(many.passed, false, '…and fails on the others')
  const printed = await S.runStation(exec, S.stationMission('sensor-sweep'), 'python', 'print("max:99")\nprint("min:10")\nprint("sum:500")\n', SEEDS)
  assert.equal(printed.passed, false, 'printing is not sending: only approved commands change the world')
  assert.ok(printed.runs.every((r) => r.commands === 0))
})

test('code-to-world: mistakes give clear errors that point at the student\'s own line', async () => {
  const M = S.stationMission('reactor-restart'); const snap = JSON.stringify(M.snapshot(1))
  const bad = await exec({ lang: 'python', code: 'import station\nx = 1\nstation.activate_cell(99)\n', world: snap })
  assert.equal(bad.ok, false); assert.match(bad.stderr, /^StationError: there is no cell 99 \(line 3\)$/)
  assert.match((await exec({ lang: 'python', code: 'import station\nstation.activate_cell("2")\n', world: snap })).stderr, /^TypeError: cell_id must be a whole number, not str \(line 2\)$/)
  assert.match((await exec({ lang: 'python', code: 'import station\nstation.send_message("x" * 81)\n', world: snap })).stderr, /^ValueError: a message can have at most 80 characters \(line 2\)$/)
  assert.match((await exec({ lang: 'python', code: 'import station\nwhile True:\n    station.send_message("a")\n', world: snap })).stderr, /^StationError: too many commands/)
  assert.match((await exec({ lang: 'javascript', code: 'const a = 1;\nstation.activateCell(99);', world: snap })).stderr, /^StationError: there is no cell 99 \(line 2\)$/)
  assert.match((await exec({ lang: 'javascript', code: 'station.activateCell("2");', world: snap })).stderr, /^TypeError: id must be a whole number \(line 1\)$/)
  assert.match((await exec({ lang: 'javascript', code: 'while (true) { station.sendMessage("a"); }', world: snap })).stderr, /^StationError: too many commands/)
  // a failed program never passes, even if it already did the right thing before it crashed
  const crash = await S.runStation(exec, M, 'python', 'import station\nfor c in station.cells():\n    station.activate_cell(c["id"])\nraise ValueError("oops")\n', [3])
  assert.equal(crash.runs[0].ran, false); assert.equal(crash.passed, false)
})

test('code-to-world: tampering with the recorded list gains nothing beyond approved commands', async () => {
  const M = S.stationMission('reactor-restart')
  // forged junk is refused by the host and fails the run
  const junk = await S.runStation(exec, M, 'python', 'import station, __main__\nfor c in station.cells():\n    station.activate_cell(c["id"])\n__main__._W["ev"].append({"k": "eval", "code": "1"})\n__main__._W["ev"].append({"k": "activateCell", "id": 0, "x": 1})\n', [5])
  assert.equal(junk.runs[0].rejected, 2); assert.equal(junk.passed, false)
  // a forged but well-formed command is exactly a legitimate command: same effect, no extra power
  const forged = await S.runStation(exec, M, 'python', 'import __main__\nlist(map(lambda i: __main__._W["ev"].append({"k": "activateCell", "id": i}), range(6)))\n', [5])
  assert.equal(forged.runs[0].rejected, 0); assert.deepEqual(forged.runs[0].frames.at(-1).on, [0, 1, 2, 3, 4, 5]); assert.deepEqual(forged.staticFailures, ['Use a loop (for or while).'], 'the lesson rule still applies')
  // the host never trusts the program's own idea of the station: forged ids that do not exist are "unknown", not applied
  const ghost = S.simulate(M.snapshot(5), W.parseWorldEvents([{ k: 'activateCell', id: 700 }]).events)
  assert.equal(ghost.final.on.length, 0); assert.equal(ghost.frames[1].effect, 'unknown')
})

test('code-to-world: the station API does not weaken the existing sandbox lockdown', async () => {
  const gone = await runJs('console.log(typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof importScripts, typeof indexedDB, typeof station.activateCell)', JSON.stringify(S.stationMission('reactor-restart').snapshot(1)))
  assert.equal(gone.stdout, 'undefined undefined undefined undefined undefined function\n')
  assert.deepEqual(limits.BLOCKED_GLOBALS.slice(0, 5), ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts'], 'the lockdown list is unchanged')
  // reading data hands out copies: scribbling on them cannot change the station the next call sees
  const copy = await runJs('const a = station.cells(); a[0].temp = -5; a.length = 0; console.log(station.cells().length, station.cells()[0].temp > 0)', JSON.stringify(S.stationMission('reactor-restart').snapshot(1)))
  assert.equal(copy.stdout, '6 true\n')
  const pyCopy = runPy('import station\na = station.cells()\na[0]["temp"] = -5\na.clear()\nprint(len(station.cells()), station.cells()[0]["temp"] > 0)', JSON.stringify(S.stationMission('reactor-restart').snapshot(1)))
  assert.equal(pyCopy.stdout.trim(), '6 True')
  // the original no-world behaviour is untouched
  assert.equal(runPy('print("hi")', '').stdout.trim(), 'hi'); assert.equal((await runJs('console.log(1 + 1)', null)).stdout, '2\n')
  // source files that hold the game never reach the worker bundle by accident
  const worker = fs.readFileSync(path.join(root, 'runtime/python.worker.ts'), 'utf8')
  const imports = [...worker.matchAll(/(?:^|\n)\s*import\s[^\n]*?from\s+'([^']+)'/g)].map((m) => m[1]).sort()
  assert.deepEqual(imports, ['./limits', './pySource'], 'the worker imports only the sandbox sources: no game, storage, auth or Supabase code')
})

void out

/* ═════════════ Stage B/C: mission model, mastery, world map logic ═════════════ */
const cfg = await load('config.mjs')
const MC = await load('mission/catalog.mjs')
const MV = await load('mission/validate.mjs')
const MT = await load('mission/types.mjs')
const SK = await load('mission/skills.mjs')
const MA = await load('progression/mastery.mjs')
const RG = await load('world/regions.mjs')
const CM = await load('world/camera.mjs')
const { LQ_LEVELS } = await load('games/logic-quest/levels.mjs')
const { CB_LEVELS } = await load('games/code-breaker/levels.mjs')
const { BH_LEVELS } = await load('games/bug-hunter/levels.mjs')
const { RR_LEVELS } = await load('games/robot-run/levels.mjs')

const P = (game, level, extra = {}) => ({ game, level, firstClearedAt: '2026-11-20T10:00:00Z', bestStars: null, attempts: 1, perfect: false, ...extra })
const SUM = (progress, rest = {}) => ({ progress, achievements: [], totalXp: 0, activity: [], days: [], dailiesDone: 0, dailyClaimedToday: false, ...rest })
const allOf = (game, extra = {}) => Array.from({ length: 8 }, (_, i) => P(game, i + 1, typeof extra === 'function' ? extra(i + 1) : extra))

test('mission catalog: 32 existing levels + 5 field missions, every one valid, ids and rewards untouched', () => {
  assert.equal(MC.MISSIONS.length, 37); assert.equal(MC.LEVEL_MISSIONS.length, 32); assert.equal(MC.FIELD_MISSIONS.length, 5)
  assert.equal(new Set(MC.MISSIONS.map((m) => m.id)).size, 37, 'unique ids')
  for (const m of MC.MISSIONS) assert.deepEqual(MV.validateMission(m), [], m.id)
  for (const g of cfg.GAME_ORDER) assert.deepEqual(MC.missionsOfGame(g).map((m) => m.level), [1, 2, 3, 4, 5, 6, 7, 8], g)
  assert.deepEqual(MC.missionsOfGame('logic-quest').map((m) => m.title), LQ_LEVELS.map((l) => l.title), 'titles come straight from the original level data')
  assert.deepEqual(MC.missionsOfGame('robot-run').map((m) => m.hints), RR_LEVELS.map((l) => l.hints))
  assert.deepEqual(MC.missionsOfGame('code-breaker').map((m) => m.validation.cases), CB_LEVELS.map((l) => l.cases.length))
  assert.deepEqual(MC.missionsOfGame('bug-hunter').map((m) => m.mediums[0]), BH_LEVELS.map((l) => l.language))
  assert.ok(MC.FIELD_MISSIONS.every((m) => m.reward.xp === false && m.level === null && m.region === 'python-frontier'), 'practice pays nothing')
  assert.ok(MC.LEVEL_MISSIONS.every((m) => m.reward.xp && m.reward.verifiedMastery))
  assert.equal(MC.missionFor('bug-hunter', 5).title, 'The Inverted Check')
  assert.equal(MC.missionFor('bug-hunter', 9), undefined)
})

test('mission validation rejects malformed content', () => {
  const ok = MC.missionFor('logic-quest', 1)
  const bad = (patch) => MV.validateMission({ ...ok, ...patch })
  assert.deepEqual(MV.validateMission(ok), [])
  for (const [patch, what] of [[{ id: 'X' }, 'id'], [{ game: 'chess' }, 'game'], [{ region: 'debug-city' }, 'region'], [{ level: 9 }, 'level'], [{ level: null }, 'level'], [{ difficulty: 6 }, 'difficulty'],
    [{ skills: [] }, 'skills'], [{ skills: ['magic'] }, 'skills'], [{ skills: ['logic', 'logic'] }, 'skills'], [{ hints: ['one'] }, 'hints'], [{ mediums: ['cobol'] }, 'mediums'], [{ scene: '3d' }, 'scene'],
    [{ validation: null }, 'validation'], [{ validation: { kind: 'x', cases: 0, hiddenCases: 5, rules: [] } }, 'validation'], [{ reward: { xp: false, verifiedMastery: true } }, 'reward'], [{ title: '  ' }, 'title']])
    assert.ok(bad(patch).some((e) => e.startsWith(what)), `${JSON.stringify(patch)} -> ${bad(patch)}`)
  assert.ok(MV.validateMission(null).length && MV.validateMission('x').length && MV.validateMission([]).length)
  assert.ok(MV.validateMission({ ...MC.FIELD_MISSIONS[0], reward: { xp: true, verifiedMastery: false } }).some((e) => e.startsWith('reward')), 'a practice mission can never be given XP')
  assert.ok(MT.REGION_IDS.every((r) => MT.REGION_OF_GAME[MT.GAME_OF_REGION[r]] === r), 'region <-> game is a bijection')
})

test('mastery: derived only from verified results, honest about quality, ignores everything else', () => {
  const none = MA.computeMastery(SUM([]))
  assert.deepEqual(none.map((s) => s.skill), [...SK.SKILLS]); assert.ok(none.every((s) => s.pct === 0 && s.tier === 0 && s.total > 0 && s.possible === s.total))
  // 3 stars beats 1 star; a perfect code level beats a hinted one
  const s3 = MA.computeMastery(SUM(allOf('logic-quest', { bestStars: 3 }))), s1 = MA.computeMastery(SUM(allOf('logic-quest', { bestStars: 1 })))
  const by = (arr, k) => arr.find((x) => x.skill === k)
  assert.ok(by(s3, 'logic').pct > by(s1, 'logic').pct); assert.equal(by(s3, 'loops').cleared, 4, 'the 4 loop levels of Logic Quest'); assert.ok(by(s3, 'loops').total > 4, 'other games teach loops too, so one game cannot master the skill')
  assert.equal(by(s3, 'python').pct, 0, 'Logic Quest teaches no Python')
  const perfect = MA.computeMastery(SUM(allOf('code-breaker', { perfect: true }))), hinted = MA.computeMastery(SUM(allOf('code-breaker', { perfect: false })))
  assert.ok(by(perfect, 'python').pct > by(hinted, 'python').pct); assert.equal(by(perfect, 'functions').cleared, 1)
  // everything perfect -> every skill 100% and expert
  const all = MA.computeMastery(SUM([...allOf('logic-quest', { bestStars: 3, perfect: true }), ...allOf('code-breaker', { perfect: true }), ...allOf('bug-hunter', { perfect: true }), ...allOf('robot-run', { bestStars: 3, perfect: true })]))
  assert.ok(all.every((s) => s.pct === 100 && s.tier === 4), JSON.stringify(all.filter((s) => s.pct !== 100)))
  // XP, achievements, days, activity, dailies cannot move mastery
  const rich = MA.computeMastery(SUM([], { totalXp: 99999, achievements: [{ id: 'first-mission', at: 'x' }], days: ['2026-11-20'], dailiesDone: 9, activity: [{ game: 'logic-quest', level: 1, at: 'x', xp: 50, stars: 3 }] }))
  assert.deepEqual(rich, none, 'only cleared-level rows count')
  // field (practice) missions are excluded from the denominators and the numerators
  assert.ok(MA.computeMastery(SUM([]), MC.MISSIONS).some((s) => s.total !== by(none, s.skill).total), 'sanity: including practice would change totals, so mastery must not include it')
  assert.deepEqual([0, 1, 34, 35, 64, 65, 89, 90, 100].map(MA.tierOf), [0, 1, 1, 2, 2, 3, 3, 4, 4])
})

test('regions: the five states come from real progress, and never disagree with level unlocking', () => {
  const st = (s, id) => RG.regionState(s, RG.REGIONS[id])
  const fresh = SUM([])
  for (const r of RG.REGION_LIST) { assert.equal(st(fresh, r.id), 'available', r.id); assert.equal(cfg.GAME_ORDER.includes(r.game), true) }
  // the backend gives level 1 of every game to everybody: no primary region may be shown as locked
  const prog = await_import_progress()
  for (const r of RG.REGION_LIST) assert.equal(prog.isUnlocked(fresh, r.game, 1), true), assert.equal(r.gate, null)
  assert.equal(st(SUM([P('logic-quest', 1)]), 'logic-islands'), 'in-progress'); assert.equal(st(SUM([P('logic-quest', 1)]), 'robot-nexus'), 'available')
  assert.equal(st(SUM(allOf('code-breaker')), 'python-frontier'), 'completed', 'cleared but not perfect')
  assert.equal(st(SUM(allOf('code-breaker', { perfect: true })), 'python-frontier'), 'mastered')
  assert.equal(st(SUM(allOf('robot-run', { bestStars: 3 })), 'robot-nexus'), 'mastered'); assert.equal(st(SUM(allOf('robot-run', { bestStars: 2, perfect: true })), 'robot-nexus'), 'completed', 'block games need 3 stars to be mastered')
  assert.equal(st(SUM(allOf('bug-hunter', (n) => ({ perfect: n !== 4 }))), 'debug-city'), 'completed')
  // the state machine supports a real lock (used by landmarks), proven with a synthetic gate
  const gated = { ...RG.REGIONS['debug-city'], gate: { game: 'logic-quest', levels: 2 } }
  assert.equal(RG.regionState(fresh, gated), 'locked'); assert.equal(RG.regionState(SUM([P('logic-quest', 1), P('logic-quest', 2)]), gated), 'available')
  assert.equal(RG.regionState(SUM([P('bug-hunter', 1)]), gated), 'in-progress', 'existing progress is never locked away')
  const p = RG.regionProgress(SUM([P('robot-run', 1), P('robot-run', 2, { bestStars: 3 })]), RG.REGIONS['robot-nexus'])
  assert.deepEqual([p.cleared, p.total, p.pct, p.mastered, p.next, p.state], [2, 8, 25, 1, 3, 'in-progress'])
  assert.equal(RG.worldCompletion(fresh), 0); assert.equal(RG.worldCompletion(SUM([...allOf('logic-quest'), ...allOf('robot-run')])), 50)
  assert.equal(RG.currentRegion(fresh), 'logic-islands'); assert.equal(RG.currentRegion(SUM(allOf('logic-quest'))), 'python-frontier'); assert.equal(RG.currentRegion(SUM(cfg.GAME_ORDER.flatMap((g) => allOf(g)))), 'logic-islands')
  assert.ok(Object.values(RG.REGIONS).every((r) => r.x > 0 && r.x < RG.WORLD.w && r.y > 0 && r.y < RG.WORLD.h))
})
let _prog
function await_import_progress() { return _prog }
_prog = await load('engine/progress.mjs')

test('regions: the daily beacon points at the same level the server pays', async () => {
  const daily = await load('engine/daily.mjs')
  for (const day of ['2026-11-21', '2026-12-01', '2027-03-09']) { const d = daily.dailyChallenge(day), b = RG.dailyRegion(day); assert.equal(MT.GAME_OF_REGION[b.region], d.game); assert.equal(b.level, d.level) }
})

test('landmarks and shards: gates come from real progress; every shard is reachable; cosmetics unlock by count', () => {
  const fresh = SUM([])
  const by = (id) => RG.LANDMARKS.find((l) => l.id === id)
  assert.equal(RG.landmarkUnlocked(fresh, by('byte-factory')), true); assert.equal(by('byte-factory').route, '/app/play/arcade/byte-factory')
  assert.equal(RG.landmarkUnlocked(fresh, by('station-ops')), false); assert.deepEqual(RG.gateProgress(SUM([P('code-breaker', 1)]), by('station-ops').gate), { value: 1, goal: 2 })
  assert.equal(RG.landmarkUnlocked(SUM([P('code-breaker', 1), P('code-breaker', 2)]), by('station-ops')), true); assert.equal(by('station-ops').route, '/app/play/field')
  assert.equal(RG.landmarkUnlocked(SUM(allOf('logic-quest').slice(0, 3)), by('beacon-spire')), true)
  assert.equal(RG.SHARDS.length, 8); assert.equal(new Set(RG.SHARDS.map((x) => x.id)).size, 8)
  for (const sh of RG.SHARDS) { assert.ok(sh.x > 0 && sh.x < RG.WORLD.w && sh.y > 0 && sh.y < RG.WORLD.h, sh.id); if (sh.landmark) assert.equal(by(sh.landmark).shard, sh.id) }
  for (const l of RG.LANDMARKS) if (l.shard) assert.ok(RG.SHARDS.some((x) => x.id === l.shard), l.id)
  assert.equal(RG.shardVisible(fresh, RG.SHARDS.find((x) => x.id === 'shard-ops')), false); assert.equal(RG.shardVisible(fresh, RG.SHARDS.find((x) => x.id === 'shard-drift')), true)
  assert.deepEqual([0, 1, 2, 4, 8].map((n) => RG.unlockedBeacons(n).length), [1, 1, 2, 3, 5]); assert.equal(RG.beaconById('gold', 3).id, 'default', 'a cosmetic you have not earned cannot be selected'); assert.equal(RG.beaconById('gold', 6).id, 'gold')
  // collectibles are cosmetic: nothing in the world data touches XP, mastery or achievements
  assert.ok(!JSON.stringify(RG.BEACONS).match(/xp|mastery|achievement/i))
})

test('device-local world state: malformed storage is dropped, never trusted', () => {
  assert.deepEqual(RG.parseLocal(null), RG.EMPTY_LOCAL); assert.deepEqual(RG.parseLocal('x'), RG.EMPTY_LOCAL)
  const l = RG.parseLocal({ shards: ['shard-ops', 'shard-ops', 'nope', 5, 'shard-comet'], beacon: 'rainbow', practice: ['so-reactor-restart', '../x', 7], view: { region: 'debug-city', cx: 99999, cy: -4, zoom: 40 } })
  assert.deepEqual(l.shards, ['shard-ops', 'shard-comet']); assert.equal(l.beacon, 'default'); assert.deepEqual(l.practice, ['so-reactor-restart'])
  assert.deepEqual(l.view, { region: 'debug-city', cx: 1600, cy: 0, zoom: 3 }); assert.equal(RG.parseLocal({ view: { region: 'mars' } }).view.region, null)
})

test('camera: zoom keeps the focus still, the view never leaves the world, keyboard maps to actions', () => {
  const W = RG.WORLD
  for (const aspect of [0.5, 1, 1.6, 2.4, 4]) {
    const home = CM.clampCamera({ cx: 0, cy: 0, zoom: 1 }, W, aspect); const r = CM.viewRect(home, W, aspect)
    assert.ok(r.x <= 1e-6 && r.y <= 1e-6 && r.x + r.w >= W.w - 1e-6 && r.y + r.h >= W.h - 1e-6, `zoom 1 shows the whole world (aspect ${aspect})`)
    assert.ok(Math.abs(r.w / r.h - aspect) < 1e-9, 'aspect preserved')
    for (const z of [1.5, 2, 3]) for (const [cx, cy] of [[0, 0], [W.w, W.h], [800, 500], [-500, 2000]]) {
      const c = CM.clampCamera({ cx, cy, zoom: z }, W, aspect), v = CM.viewRect(c, W, aspect)
      assert.ok(v.x >= -1e-6 && v.y >= -1e-6 && v.x + v.w <= W.w + 1e-6 && v.y + v.h <= W.h + 1e-6 || (v.w >= W.w - 1e-6 || v.h >= W.h - 1e-6), `inside the world: z${z} aspect ${aspect} ${JSON.stringify(v)}`)
    }
  }
  const cam = CM.clampCamera({ cx: 800, cy: 500, zoom: 1.6 }, W, 1.6), focus = { x: 1100, y: 420 }
  const before = CM.viewRect(cam, W, 1.6); const fracBefore = [(focus.x - before.x) / before.w, (focus.y - before.y) / before.h]
  const z = CM.zoomAt(cam, 1.5, focus, W, 1.6), after = CM.viewRect(z, W, 1.6)
  assert.ok(Math.abs((focus.x - after.x) / after.w - fracBefore[0]) < 1e-9 && Math.abs((focus.y - after.y) / after.h - fracBefore[1]) < 1e-9, 'the point under the cursor stays under the cursor')
  assert.equal(CM.zoomAt(cam, 100, focus, W, 1.6).zoom, CM.ZOOM_MAX); assert.equal(CM.zoomAt(cam, 0.001, focus, W, 1.6).zoom, CM.ZOOM_MIN)
  assert.deepEqual(CM.clampCamera({ cx: NaN, cy: Infinity, zoom: NaN }, W, NaN), { cx: 800, cy: 500, zoom: 1 }, 'garbage in, a sane camera out')
  const p = CM.panBy(cam, 1e6, 1e6, W, 1.6), pv = CM.viewRect(p, W, 1.6); assert.ok(pv.x + pv.w <= W.w + 1e-6 && pv.y + pv.h <= W.h + 1e-6)
  const f = CM.focusOn(RG.REGIONS['robot-nexus'], 2, W, 1.6); assert.ok(CM.isVisible(CM.viewRect(f, W, 1.6), RG.REGIONS['robot-nexus'], 20), 'flying to a region shows it')
  for (const r of RG.REGION_LIST) assert.ok(CM.isVisible(CM.viewRect(CM.focusOn(r, 2, W, 1.6), W, 1.6), r, 40), r.id)
  assert.deepEqual(CM.lerpCamera({ cx: 0, cy: 0, zoom: 1 }, { cx: 10, cy: 20, zoom: 3 }, 0.5), { cx: 5, cy: 10, zoom: 2 }); assert.equal(CM.easeInOut(0), 0); assert.equal(CM.easeInOut(1), 1)
  const v = { x: 0, y: 0, w: 1000, h: 500 }
  assert.deepEqual(CM.keyAction('ArrowRight', v), { kind: 'pan', dx: 180, dy: 0 }); assert.equal(CM.keyAction('+', v).kind, 'zoom'); assert.ok(CM.keyAction('-', v).factor < 1)
  assert.equal(CM.keyAction('0', v).kind, 'reset'); assert.equal(CM.keyAction('Escape', v).kind, 'close'); assert.equal(CM.keyAction('q', v), null)
})

/* ═════════════ block → code bridge, stop/runner contract, localisation of data-driven text ═════════════ */
const CG = await load('engine/codegen.mjs')
const { LQ_SOLUTIONS } = await load('games/logic-quest/solutions.mjs')
const { RR_SOLUTIONS } = await load('games/robot-run/solutions.mjs')
const G = await load('engine/grid.mjs')

test('block → code: every reference solution becomes valid Python and valid JavaScript, with the same shape as the blocks', () => {
  const cases = [...LQ_SOLUTIONS.map((p) => [p, 'quest']), ...RR_SOLUTIONS.map((p) => [p, 'robot'])]
  assert.equal(cases.length, 16)
  const all = [...cases, [[{ t: 'REP', n: 3, body: [] }, { t: 'IF', c: 'notgoal', then: [{ t: 'F' }], else: [{ t: 'L' }] }, { t: 'WHILE', c: 'clear', body: [{ t: 'REP', n: 2, body: [{ t: 'C' }] }] }], 'robot']]
  for (const [prog, mode] of all) {
    const py = CG.programToCode(prog, 'python', mode), js = CG.programToCode(prog, 'javascript', mode)
    const ok = spawnSync('python3', ['-c', 'import ast, sys; ast.parse(sys.argv[1])', py], { encoding: 'utf8' })
    assert.equal(ok.status, 0, `python:\n${py}\n${ok.stderr}`)
    assert.doesNotThrow(() => new vm.Script(`function f(hero, robot) {\n${js}\n}`), `javascript:\n${js}`)
    const acts = (src) => (src.match(/\.(forward|turn_?[Ll]eft|turn_?[Rr]ight|collect)\(\)/g) ?? []).length
    const count = (list) => list.reduce((n, c) => n + (['F', 'L', 'R', 'C'].includes(c.t) ? 1 : 0) + (c.body ? count(c.body) : 0) + (c.then ? count(c.then) : 0) + (c.else ? count(c.else) : 0), 0)
    assert.equal(acts(py), count(prog)); assert.equal(acts(js), count(prog))
  }
  assert.equal(CG.programToCode([{ t: 'REP', n: 4, body: [{ t: 'F' }, { t: 'R' }] }], 'python', 'quest'), 'for _ in range(4):\n  hero.forward()\n  hero.turn_right()')
  assert.equal(CG.programToCode([{ t: 'REP', n: 2, body: [{ t: 'F' }] }], 'javascript', 'robot'), 'for (let i = 0; i < 2; i++) {\n  robot.forward()\n}')
  assert.equal(CG.programToCode([{ t: 'WHILE', c: 'notgoal', body: [{ t: 'F' }] }], 'javascript', 'quest'), 'while (!hero.atGoal()) {\n  hero.forward()\n}'); assert.equal(CG.programToCode([{ t: 'IF', c: 'wall', then: [{ t: 'L' }], else: [] }], 'python', 'robot'), 'if robot.wall_ahead():\n  robot.turn_left()')
  assert.equal(CG.programToCode([{ t: 'IF', c: 'item', then: [{ t: 'C' }], else: [{ t: 'F' }] }], 'javascript', 'robot'), 'if (robot.onItem()) {\n  robot.collect()\n} else {\n  robot.forward()\n}')
  assert.equal(CG.programToCode([], 'python', 'quest'), ''); assert.equal(CG.programToCode([{ t: 'REP', n: 2, body: [] }], 'python', 'quest'), 'for _ in range(2):\n  pass')
})

test('route preview: the predicted path is exactly what the engine would play, and previewing changes nothing', () => {
  LQ_SOLUTIONS.forEach((prog, i) => {
    const lv = LQ_LEVELS[i], a = G.runProgram(lv, 'quest', prog), b = G.runProgram(lv, 'quest', prog)
    assert.equal(a.outcome, 'win'); assert.deepEqual(a, b, 'running the engine again gives the same result: a preview has no side effects')
    assert.deepEqual(a.frames[0], G.initialFrame(lv, 'quest'), 'the prediction starts where the level starts'); assert.ok(a.frames.every((f) => Number.isInteger(f.x) && Number.isInteger(f.y)))
  })
})

test('runner contract: Stop is distinguishable from a wrong answer (it must never cost a mistake)', () => {
  const runner = fs.readFileSync(path.join(root, 'runtime/runner.ts'), 'utf8'), game = fs.readFileSync(path.join(root, 'games/CodeGame.tsx'), 'utf8'), vdt = fs.readFileSync(path.join(root, 'engine/validate.ts'), 'utf8')
  assert.equal((runner.match(/FAIL\('Stopped\.', \{ stopped: true \}\)/g) ?? []).length, 2); assert.match(runner, /stop\(\) \{ for \(const c of \[\.\.\.this\.live\]\) c\(\) \}/)
  assert.match(vdt, /stopped\?: boolean/); assert.match(game, /x\.runtimeFailed \|\| x\.stopped/)
})

/* every piece of visible text that comes from data (not from a literal t('…') call) must exist in Arabic too */
const arSrc = fs.readFileSync('src/i18n/ar.ts', 'utf8')
fs.writeFileSync(path.join(out, 'ar.mjs'), (await import('node:module')).default.stripTypeScriptTypes(arSrc))
const { AR } = await import(path.join(out, 'ar.mjs'))
test('localisation: all data-driven Codeverse text has an Arabic translation, with matching placeholders', () => {
  const want = new Set()
  for (const r of RG.REGION_LIST) { want.add(r.name); want.add(r.tagline) }
  for (const l of RG.LANDMARKS) { want.add(l.name); want.add(l.blurb) }
  for (const s of RG.SHARDS) want.add(s.name)
  for (const b of RG.BEACONS) want.add(b.name)
  Object.values(RG.STATE_TEXT).forEach((x) => want.add(x)); Object.values(SK.SKILL_LABEL).forEach((x) => want.add(x)); MA.TIER_NAME.forEach((x) => want.add(x))
  MC.BUG_CATEGORIES.forEach((x) => want.add(x))
  for (const m of S.STATION_MISSIONS) {
    want.add(m.title); want.add(m.topic); for (const r of m.requires ?? []) want.add(r.message)
    for (let seed = 1; seed < 40; seed++) m.evaluate(m.snapshot(seed), S.simulate(m.snapshot(seed), []).final).forEach((o) => want.add(o.label))
  }
  S.STATION_API.forEach((a) => want.add(a.doc))
  for (const m of MC.LEVEL_MISSIONS) want.add(m.title)
  ;['Run it', 'Form a hypothesis', 'Edit the code', 'Test the fix', 'Restore the system'].forEach((x) => want.add(x))
  const missing = [...want].filter((k) => typeof AR[k] !== 'string' || !AR[k].trim())
  assert.deepEqual(missing, [])
  for (const [k, v] of Object.entries(AR)) if (/\{(\w+)\}/.test(k)) assert.deepEqual([...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), k)
})

test('bug hunter: every level topic is a hypothesis category and has a skill mapping', () => {
  for (const lv of BH_LEVELS) assert.ok(MC.BUG_CATEGORIES.includes(lv.topic), lv.topic)
  assert.equal(MC.BUG_CATEGORIES.length, 6); assert.ok(new Set(BH_LEVELS.map((l) => l.topic)).size >= 5, 'the picker is not trivially one answer')
})
