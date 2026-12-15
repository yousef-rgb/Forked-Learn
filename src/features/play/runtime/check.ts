import { judge, splitOutput, withNonce, type CodeLevel, type Lang, type RunRecord, type Verdict } from '../engine/validate'

export interface ExecRequest { lang: Lang; code: string; harness: string; stdin: string[]; /** Code-to-World: JSON snapshot of the station the program may read (host-generated, never student data) */ world?: string }
export type Exec = (req: ExecRequest) => Promise<RunRecord>

export const makeNonce = () => {
  const a = new Uint32Array(3)
  crypto.getRandomValues(a)
  return [...a].map((n) => n.toString(36)).join('')
}

/**
 * Runs the student's code against every test case of a level and judges the result. `exec` is the sandbox (a Web Worker in the app,
 * plain Python/Node in the tests), so the production checking logic is the code the tests exercise.
 */
export async function checkLevel(exec: Exec, level: CodeLevel, code: string, nonce: string = makeNonce()): Promise<{ verdict: Verdict; runs: RunRecord[] }> {
  const harness = level.harness ? withNonce(level.harness, nonce) : ''
  const runs: RunRecord[] = []
  for (const c of level.cases) {
    const raw = await exec({ lang: level.language, code, harness, stdin: c.stdin ?? [] })
    const part = splitOutput(level, nonce, raw.stdout)
    runs.push({ ...raw, stdout: part.stdout, harnessOut: part.harnessOut })
    // a timeout or output flood means the same code would do it again: do not wait for the remaining cases
    if (raw.timedOut || raw.overflow) { const last = runs[runs.length - 1]; while (runs.length < level.cases.length) runs.push(last); break }
  }
  return { verdict: judge(level, code, runs), runs }
}

/** The "Run" button: one run with the first case's input, nothing judged. */
export async function sampleRun(exec: Exec, level: CodeLevel, code: string, nonce: string = makeNonce()): Promise<RunRecord> {
  const harness = level.harness ? withNonce(level.harness, nonce) : ''
  const raw = await exec({ lang: level.language, code, harness, stdin: level.cases[0].stdin ?? [] })
  const part = splitOutput(level, nonce, raw.stdout)
  return { ...raw, stdout: part.stdout, harnessOut: part.harnessOut }
}
