import { TEST_MARKER } from '../runtime/limits'

export type Lang = 'python' | 'javascript'
export interface CodeCase { stdin?: string[]; expected: string; hidden?: boolean }
export interface Rule { pattern: string; flags?: string; message: string }
export interface CodeLevel {
  id: number
  title: string
  /** concept (Code Breaker) or bug category (Bug Hunter) */
  topic: string
  language: Lang
  /** short story that frames the mission */
  story: string
  /** exactly what the program must do */
  task: string
  starter: string
  cases: CodeCase[]
  /** code appended after the student's code, printing TEST_MARKER first; only the output after the marker is compared */
  harness?: string
  requires?: Rule[]
  forbids?: Rule[]
  hints: string[]
  explain: string
}

export interface RunRecord {
  /** what the student's own code printed */
  stdout: string
  /** output printed by the hidden test harness (only for levels that have one) */
  harnessOut?: string
  stderr: string; ok: boolean; timedOut: boolean; overflow?: boolean
  /** the Python runtime itself could not start (offline, blocked CDN): not the student's fault, so it is never counted as a mistake */
  runtimeFailed?: boolean
  /** the player pressed Stop: not a wrong answer */
  stopped?: boolean
  /** Code-to-World: the commands the program recorded, as UNTRUSTED JSON text (parse with runtime/world.ts) */
  events?: string
}
export interface CaseVerdict { pass: boolean; hidden: boolean; stdin: string[]; expected: string; got: string; error: string; timedOut: boolean }
export interface Verdict { passed: boolean; staticFailures: string[]; cases: CaseVerdict[] }

export const normalize = (s: string) => s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '')

/**
 * Hidden harness protocol. The level's harness prints TEST_MARKER first; at run time the marker is replaced by a random one-off token,
 * so student code cannot print the marker (plus the expected answer) and exit early to fake a pass. Everything printed before the token is the
 * student's own output; everything after it is the harness output that gets compared.
 */
export const markerFor = (nonce: string) => `@@T-${nonce}@@`
export const withNonce = (harness: string, nonce: string) => harness.split(TEST_MARKER).join(markerFor(nonce))
export function splitOutput(level: CodeLevel, nonce: string, raw: string): { stdout: string; harnessOut: string } {
  if (!level.harness) return { stdout: raw, harnessOut: '' }
  const m = markerFor(nonce)
  const i = raw.indexOf(m)
  // the marker is printed with print()/console.log(), so a line break follows it: it belongs to the marker, not to the harness output
  return i < 0 ? { stdout: raw, harnessOut: '' } : { stdout: raw.slice(0, i), harnessOut: raw.slice(i + m.length).replace(/^\r?\n/, '') }
}

/** Removes comments so a concept check cannot be satisfied by writing the keyword in a comment. Naive on purpose (strings containing # or // are rare in these levels). */
export function stripComments(lang: Lang, code: string): string {
  return lang === 'python' ? code.replace(/#.*$/gm, '') : code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
}

export function staticCheck(level: CodeLevel, code: string): string[] {
  const body = stripComments(level.language, code)
  const bad: string[] = []
  for (const r of level.requires ?? []) if (!new RegExp(r.pattern, r.flags).test(body)) bad.push(r.message)
  for (const r of level.forbids ?? []) if (new RegExp(r.pattern, r.flags).test(body)) bad.push(r.message)
  return bad
}

export function judge(level: CodeLevel, code: string, runs: RunRecord[]): Verdict {
  const staticFailures = staticCheck(level, code)
  const cases = level.cases.map((c, i): CaseVerdict => {
    const run = runs[i]
    const got = run ? normalize(level.harness ? (run.harnessOut ?? '') : run.stdout) : ''
    const expected = normalize(c.expected)
    const error = run && !run.ok ? run.stderr.trim() : ''
    return { pass: !!run && run.ok && !run.timedOut && !run.overflow && got === expected, hidden: !!c.hidden, stdin: c.stdin ?? [], expected, got, error, timedOut: !!run?.timedOut || !!run?.overflow }
  })
  return { passed: staticFailures.length === 0 && cases.length === runs.length && cases.every((c) => c.pass), staticFailures, cases }
}

/** Line number from "SomeError: message (line 4)", or null. Only lines inside the student's code count. */
export function errorLine(stderr: string, userLines: number): number | null {
  const m = /\(line (\d+)\)\s*$/m.exec(stderr)
  const n = m ? Number(m[1]) : 0
  return n >= 1 && n <= userLines ? n : null
}
