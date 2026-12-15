/**
 * Station Ops (Python Frontier field missions). PURE TypeScript: no DOM, no React, no timers, unit-tested in Node.
 *
 * How code reaches the world (Code-to-World):
 *   1. The host builds a read-only SNAPSHOT of the station from a seed and hands it to the sandbox (Python or JavaScript Worker).
 *   2. The program reads the snapshot and calls approved commands such as station.activate_cell(3). They are only RECORDED.
 *   3. The host parses the recorded list as untrusted input (runtime/world.ts) and runs it through `simulate` below.
 *   4. The simulation decides what happened (a cell comes online, a hot cell burns out, a door breaches) and the objectives
 *      are judged on that final world state. The scene animates the frames the simulation produced; it never re-decides anything.
 * The check runs the program on several DIFFERENT seeds, so printing or hard-coding one answer cannot pass.
 */
import { parseWorldEvents, type WorldEvent } from '../runtime/world'
import { stripComments, type Lang, type Rule } from '../engine/validate'
import type { Exec } from '../runtime/check'

export const OVERHEAT = 80
export const PRESSURE_TOLERANCE = 2

export interface StationCell { id: number; charge: number; temp: number }
export interface StationDoor { id: number; inside: number; outside: number }
export interface Snapshot { cells: StationCell[]; doors: StationDoor[]; readings: number[]; stock: Record<string, number>; minimum: Record<string, number> }

/* ───────────── seeded generation ───────────── */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const between = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
function shuffle<T>(r: () => number, list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const empty = (): Snapshot => ({ cells: [], doors: [], readings: [], stock: {}, minimum: {} })

/* ───────────── the simulation ───────────── */
export type Effect = 'start' | 'online' | 'already' | 'overload' | 'open' | 'breach' | 'message' | 'restock' | 'unknown'
export interface StationFrame {
  n: number
  effect: Effect
  /** cell / door id the command was about (null for messages and restocks) */
  target: number | null
  on: number[]; burned: number[]; open: number[]; breached: number[]
  messages: string[]
  restocked: Record<string, number>
}
export interface SimResult { frames: StationFrame[]; final: StationFrame }
const MAX_MESSAGES = 20

export function simulate(snap: Snapshot, events: WorldEvent[]): SimResult {
  const on = new Set<number>(), burned = new Set<number>(), open = new Set<number>(), breached = new Set<number>()
  const messages: string[] = []
  const restocked: Record<string, number> = {}
  const cells = new Map(snap.cells.map((c) => [c.id, c]))
  const doors = new Map(snap.doors.map((d) => [d.id, d]))
  const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b)
  const frames: StationFrame[] = []
  const push = (effect: Effect, target: number | null) =>
    frames.push({ n: frames.length, effect, target, on: sorted(on), burned: sorted(burned), open: sorted(open), breached: sorted(breached), messages: [...messages], restocked: { ...restocked } })
  push('start', null)
  for (const e of events) {
    if (e.k === 'activateCell') {
      const c = cells.get(e.id)
      if (!c) push('unknown', e.id)
      else if (on.has(c.id) || burned.has(c.id)) push('already', c.id)
      else if (c.temp >= OVERHEAT) { burned.add(c.id); push('overload', c.id) }
      else { on.add(c.id); push('online', c.id) }
    } else if (e.k === 'openDoor') {
      const d = doors.get(e.id)
      if (!d) push('unknown', e.id)
      else if (open.has(d.id) || breached.has(d.id)) push('already', d.id)
      else if (Math.abs(d.inside - d.outside) <= PRESSURE_TOLERANCE) { open.add(d.id); push('open', d.id) }
      else { breached.add(d.id); push('breach', d.id) }
    } else if (e.k === 'sendMessage') {
      if (messages.length < MAX_MESSAGES) messages.push(e.text)
      push('message', null)
    } else if (e.k === 'restock') {
      if (snap.minimum[e.item] === undefined) push('unknown', null)
      else { restocked[e.item] = (restocked[e.item] ?? 0) + e.qty; push('restock', null) }
    }
  }
  return { frames, final: frames[frames.length - 1] }
}

/* ───────────── missions ───────────── */
export interface Objective { id: string; label: string; pass: boolean; /** run-specific facts (ids, names); never a translatable sentence */ detail?: string }
export type Scene = 'reactor' | 'airlock' | 'sensors' | 'supply'
export interface StationMission {
  id: string
  no: number
  title: string
  topic: string
  /** learning skills (mission/skills.ts ids) this mission trains */
  skills: string[]
  scene: Scene
  story: string
  task: string
  starter: Record<Lang, string>
  snapshot: (seed: number) => Snapshot
  evaluate: (snap: Snapshot, end: StationFrame) => Objective[]
  requires?: Rule[]
  hints: string[]
  explain: string
}

const LOOP: Rule = { pattern: '\\b(for|while)\\b', message: 'Use a loop (for or while).' }
const ids = (list: number[]) => list.join(', ')

export const STATION_MISSIONS: StationMission[] = [
  {
    id: 'reactor-restart', no: 1, title: 'Reactor Restart', topic: 'Loops', skills: ['loops', 'python'], scene: 'reactor',
    story: 'A power surge knocked every cell in the reactor offline. The station is running on emergency lights and you are the only engineer awake.',
    task: 'Switch on all 6 reactor cells. Read the list with station.cells() and switch each one on with a loop.',
    starter: {
      python: 'import station\n\n# The reactor has 6 cells and every one is offline.\n# station.cells() gives you the list. station.activate_cell(id) switches one on.\n# Wake them all up without writing the same line six times.\n',
      javascript: '// The reactor has 6 cells and every one is offline.\n// station.cells() gives you the array. station.activateCell(id) switches one on.\n// Wake them all up without writing the same line six times.\n',
    },
    snapshot: (seed) => {
      const r = rng(seed)
      return { ...empty(), cells: Array.from({ length: 6 }, (_, id) => ({ id, charge: 0, temp: between(r, 25, 48) })) }
    },
    evaluate: (snap, end) => {
      const off = snap.cells.filter((c) => !end.on.includes(c.id)).map((c) => c.id)
      return [{ id: 'online', label: 'Every reactor cell is online', pass: off.length === 0, detail: off.length ? `offline: ${ids(off)}` : undefined }]
    },
    requires: [LOOP],
    hints: ['You do not need to know the ids in advance: the list tells you.', 'A for loop can visit every cell in station.cells().', 'Inside the loop, pass the cell\'s "id" to the activate command.'],
    explain: 'A loop repeats the same instruction for every item in a list. The program stays short and still works if the reactor has 6 cells or 600.',
  },
  {
    id: 'overload-guard', no: 2, title: 'Overload Guard', topic: 'Conditions', skills: ['conditions', 'loops', 'python'], scene: 'reactor',
    story: 'The reactor is cooling down, but some cells are still dangerously hot. Switching one of those on would burn it out for good.',
    task: 'Switch on every cell cooler than 80 degrees. Never switch on a cell that is 80 or hotter.',
    starter: {
      python: 'import station\n\n# Each cell is a dictionary with an "id" and a "temp".\n# A cell at 80 degrees or hotter burns out when it is switched on.\n# Switch on the safe cells and leave the hot ones alone.\n',
      javascript: '// Each cell is an object with an id and a temp.\n// A cell at 80 degrees or hotter burns out when it is switched on.\n// Switch on the safe cells and leave the hot ones alone.\n',
    },
    snapshot: (seed) => {
      const r = rng(seed)
      const n = 8
      const hot = new Set(shuffle(r, Array.from({ length: n }, (_, i) => i)).slice(0, between(r, 2, 3)))
      return { ...empty(), cells: Array.from({ length: n }, (_, id) => ({ id, charge: 0, temp: hot.has(id) ? between(r, 80, 110) : between(r, 30, 79) })) }
    },
    evaluate: (snap, end) => {
      const safeOff = snap.cells.filter((c) => c.temp < OVERHEAT && !end.on.includes(c.id)).map((c) => c.id)
      return [
        { id: 'safe-online', label: 'Every cell cooler than 80 degrees is online', pass: safeOff.length === 0, detail: safeOff.length ? `still offline: ${ids(safeOff)}` : undefined },
        { id: 'no-overload', label: 'No overheated cell was switched on', pass: end.burned.length === 0, detail: end.burned.length ? `burned out: ${ids(end.burned)}` : undefined },
      ]
    },
    requires: [{ pattern: '\\bif\\b', message: 'Use an if statement to decide which cells are safe.' }],
    hints: ['Look at one cell\'s "temp" before you switch it on.', 'An if statement can compare the temperature with 80.', 'Safe means the temperature is below 80: put the activate command inside that if.'],
    explain: 'An if statement lets a program decide. Here the same loop handles every cell, but only the ones that pass the test are switched on.',
  },
  {
    id: 'airlock-control', no: 3, title: 'Airlock Control', topic: 'Functions', skills: ['functions', 'conditions', 'python'], scene: 'airlock',
    story: 'Five airlock doors connect the pressurised station to the outside. Open a door between two different pressures and the corridor decompresses.',
    task: 'Open a door only when its inside and outside pressure are within 2 of each other. Write a function that decides, and use it.',
    starter: {
      python: 'import station\n\n# Each door has "id", "inside" and "outside" pressures.\n# Safe to open when they differ by 2 or less.\n\ndef pressure_ok(door):\n    # return True when this door is safe to open\n    return False\n\n# Now go through the doors and open the safe ones.\n',
      javascript: '// Each door has id, inside and outside pressures.\n// Safe to open when they differ by 2 or less.\n\nfunction pressureOk(door) {\n  // return true when this door is safe to open\n  return false;\n}\n\n// Now go through the doors and open the safe ones.\n',
    },
    snapshot: (seed) => {
      const r = rng(seed)
      const n = 5
      const good = new Set(shuffle(r, Array.from({ length: n }, (_, i) => i)).slice(0, between(r, 2, 3)))
      return {
        ...empty(),
        doors: Array.from({ length: n }, (_, id) => {
          const inside = between(r, 90, 110)
          const gap = good.has(id) ? between(r, -PRESSURE_TOLERANCE, PRESSURE_TOLERANCE) : (r() < 0.5 ? -1 : 1) * between(r, PRESSURE_TOLERANCE + 1, 15)
          return { id, inside, outside: inside + gap }
        }),
      }
    },
    evaluate: (snap, end) => {
      const safe = snap.doors.filter((d) => Math.abs(d.inside - d.outside) <= PRESSURE_TOLERANCE)
      const missed = safe.filter((d) => !end.open.includes(d.id)).map((d) => d.id)
      return [
        { id: 'safe-open', label: 'Every door with matching pressure is open', pass: missed.length === 0, detail: missed.length ? `still closed: ${ids(missed)}` : undefined },
        { id: 'no-breach', label: 'No door was opened against a pressure difference', pass: end.breached.length === 0, detail: end.breached.length ? `breached: ${ids(end.breached)}` : undefined },
      ]
    },
    requires: [{ pattern: '\\bdef\\s+\\w+|\\bfunction\\b|=>', message: 'Define a function (def in Python, function in JavaScript) and use it.' }],
    hints: ['The pressure difference can be positive or negative: only its size matters.', 'abs() / Math.abs() turns a difference into its size.', 'Your function returns True/true when the difference is 2 or less; the loop opens the door when it does.'],
    explain: 'A function gives a decision a name. The loop reads naturally ("if the pressure is ok, open the door") and the rule lives in one place.',
  },
  {
    id: 'sensor-sweep', no: 4, title: 'Sensor Sweep', topic: 'Lists', skills: ['data', 'algorithms', 'python'], scene: 'sensors',
    story: 'Mission control lost contact with the sensor array. They will accept a short status report over the comms channel, but only if the numbers are right.',
    task: 'Read station.readings() and send three messages: "max:N" with the largest reading, "min:N" with the smallest, and "sum:N" with their total.',
    starter: {
      python: 'import station\n\nreadings = station.readings()\n\n# Send three messages with station.send_message(text), for example:  max:42\n# max = the largest reading, min = the smallest, sum = the total of all readings.\n',
      javascript: 'const readings = station.readings();\n\n// Send three messages with station.sendMessage(text), for example:  max:42\n// max = the largest reading, min = the smallest, sum = the total of all readings.\n',
    },
    snapshot: (seed) => {
      const r = rng(seed)
      return { ...empty(), readings: Array.from({ length: between(r, 7, 10) }, () => between(r, 10, 99)) }
    },
    evaluate: (snap, end) => {
      const rd = snap.readings
      const want = { max: Math.max(...rd), min: Math.min(...rd), sum: rd.reduce((a, b) => a + b, 0) }
      const sent = (k: keyof typeof want) => end.messages.includes(`${k}:${want[k]}`)
      return [
        { id: 'max', label: 'The largest reading was reported', pass: sent('max') },
        { id: 'min', label: 'The smallest reading was reported', pass: sent('min') },
        { id: 'sum', label: 'The total of all readings was reported', pass: sent('sum') },
      ]
    },
    hints: ['The readings change every time you run the program, so calculate them, do not type them.', 'Most languages can find the largest, the smallest and the total of a list for you.', 'Join the label and the number with + (turn the number into text first in Python): "max:" + str(...).'],
    explain: 'Lists hold data of any length. Finding the largest, smallest and total are the three classic list calculations, and every report is built from them.',
  },
  {
    id: 'supply-run', no: 5, title: 'Supply Run', topic: 'Data', skills: ['data', 'loops', 'conditions', 'python'], scene: 'supply',
    story: 'The repair bay is low on spare parts. Each item has a minimum the station must always keep in stock.',
    task: 'Use station.stock() and station.minimum(). For every item below its minimum, restock exactly the amount that is missing. Do not touch the others.',
    starter: {
      python: 'import station\n\nhave = station.stock()      # {"bolts": 12, ...}\nneed = station.minimum()    # {"bolts": 20, ...}\n\n# station.restock(item, qty) orders qty more of an item.\n',
      javascript: 'const have = station.stock();      // { bolts: 12, ... }\nconst need = station.minimum();    // { bolts: 20, ... }\n\n// station.restock(item, qty) orders qty more of an item.\n',
    },
    snapshot: (seed) => {
      const r = rng(seed)
      const pool = shuffle(r, ['bolts', 'fuses', 'coolant', 'filters', 'cables', 'seals']).slice(0, 5)
      const low = new Set(shuffle(r, pool).slice(0, between(r, 2, 3)))
      const stock: Record<string, number> = {}, minimum: Record<string, number> = {}
      for (const item of pool) { minimum[item] = between(r, 10, 30); stock[item] = low.has(item) ? between(r, 0, minimum[item] - 1) : minimum[item] + between(r, 0, 8) }
      return { ...empty(), stock, minimum }
    },
    evaluate: (snap, end) => {
      const items = Object.keys(snap.minimum)
      const need = (i: string) => Math.max(0, snap.minimum[i] - snap.stock[i])
      const wrong = items.filter((i) => need(i) > 0 && (end.restocked[i] ?? 0) !== need(i))
      const extra = items.filter((i) => need(i) === 0 && (end.restocked[i] ?? 0) > 0)
      return [
        { id: 'restock', label: 'Every missing item was restocked by exactly the amount missing', pass: wrong.length === 0, detail: wrong.length ? `check: ${wrong.join(', ')}` : undefined },
        { id: 'no-extra', label: 'Nothing that was already enough was restocked', pass: extra.length === 0, detail: extra.length ? `unneeded: ${extra.join(', ')}` : undefined },
      ]
    },
    requires: [LOOP],
    hints: ['Go through the items one at a time; the names are the keys of the dictionary.', 'For each item compare what you have with the minimum.', 'The amount to order is the minimum minus what you have, and only when that is above zero.'],
    explain: 'Dictionaries pair names with values. Looping over the keys and looking up two dictionaries is how real programs reconcile data from different sources.',
  },
]
export const stationMission = (id: string | undefined) => STATION_MISSIONS.find((m) => m.id === id)

/** Reference of the approved commands (shown in the editor's help and used for autocomplete). */
export const STATION_API: { py: string; js: string; doc: string; kind: 'read' | 'act' }[] = [
  { py: 'station.cells()', js: 'station.cells()', doc: 'The reactor cells: each has id, charge and temp.', kind: 'read' },
  { py: 'station.doors()', js: 'station.doors()', doc: 'The airlock doors: each has id, inside and outside pressure.', kind: 'read' },
  { py: 'station.readings()', js: 'station.readings()', doc: 'The list of sensor readings.', kind: 'read' },
  { py: 'station.stock()', js: 'station.stock()', doc: 'What is in the repair bay: item name to amount.', kind: 'read' },
  { py: 'station.minimum()', js: 'station.minimum()', doc: 'The minimum to keep of each item: item name to amount.', kind: 'read' },
  { py: 'station.activate_cell(id)', js: 'station.activateCell(id)', doc: 'Switch a reactor cell on.', kind: 'act' },
  { py: 'station.open_door(id)', js: 'station.openDoor(id)', doc: 'Open an airlock door.', kind: 'act' },
  { py: 'station.send_message(text)', js: 'station.sendMessage(text)', doc: 'Send a message to mission control (80 characters at most).', kind: 'act' },
  { py: 'station.restock(item, qty)', js: 'station.restock(item, qty)', doc: 'Order qty more of an item (1 to 99).', kind: 'act' },
]

/* ───────────── running a mission ───────────── */
export function staticFailures(m: StationMission, lang: Lang, code: string): string[] {
  const body = stripComments(lang, code)
  return (m.requires ?? []).filter((r) => !new RegExp(r.pattern, r.flags).test(body)).map((r) => r.message)
}

export interface StationRun {
  seed: number
  snapshot: Snapshot
  /** the program finished without an error, a timeout or an output flood */
  ran: boolean
  stderr: string
  stdout: string
  timedOut: boolean
  runtimeFailed: boolean
  commands: number
  /** commands the host refused (malformed or not on the approved list). A normal program never produces any. */
  rejected: number
  frames: StationFrame[]
  objectives: Objective[]
}
export interface StationReport { passed: boolean; staticFailures: string[]; runs: StationRun[] }

/**
 * Runs the student's program once per seed in the sandbox, parses the recorded commands as untrusted input, simulates them and
 * judges the objectives on the resulting world. A mission passes only when EVERY seed passes with no refused command.
 * `exec` is the sandbox (Web Worker in the app, plain Python/Node in the tests).
 */
export async function runStation(exec: Exec, m: StationMission, lang: Lang, code: string, seeds: number[]): Promise<StationReport> {
  const runs: StationRun[] = []
  for (const seed of seeds) {
    const snapshot = m.snapshot(seed)
    const raw = await exec({ lang, code, harness: '', stdin: [], world: JSON.stringify(snapshot) })
    const parsed = parseWorldEvents(raw.events)
    const sim = simulate(snapshot, parsed.events)
    runs.push({
      seed, snapshot, ran: raw.ok && !raw.timedOut && !raw.overflow, stderr: raw.stderr, stdout: raw.stdout, timedOut: !!raw.timedOut || !!raw.overflow,
      runtimeFailed: !!raw.runtimeFailed, commands: parsed.events.length, rejected: parsed.rejected + (parsed.truncated ? 1 : 0),
      frames: sim.frames, objectives: m.evaluate(snapshot, sim.final),
    })
    if (raw.timedOut || raw.overflow || raw.runtimeFailed) break // the same code would do it again
  }
  const sf = staticFailures(m, lang, code)
  const passed = sf.length === 0 && runs.length === seeds.length && runs.every((r) => r.ran && r.rejected === 0 && r.objectives.every((o) => o.pass))
  return { passed, staticFailures: sf, runs }
}
