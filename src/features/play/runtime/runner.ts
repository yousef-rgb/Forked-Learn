import { RUN_LIMIT_MS } from './limits'
import { buildJsSource, describeScriptError } from './jsSource'
import type { Exec, ExecRequest } from './check'
import type { RunRecord } from '../engine/validate'

export type RuntimeStatus = 'idle' | 'loading' | 'ready' | 'running' | 'failed'
const BOOT_TIMEOUT_MS = 90_000
const FAIL = (stderr: string, extra: Partial<RunRecord> = {}): RunRecord => ({ stdout: '', stderr, ok: false, timedOut: false, ...extra })

/**
 * Main-thread side of the sandbox. Python: one Pyodide worker, started on demand and reused. JavaScript: a throw-away Blob worker per run.
 * Every run has a hard time limit enforced by terminating the worker; a flood of output also terminates it. `run` never rejects.
 */
export class PlayRunner {
  private py: Worker | null = null
  private pyReady: Promise<boolean> | null = null
  private seq = 0
  private live = new Set<() => void>() // cancels of the runs in flight
  constructor(private onStatus: (s: RuntimeStatus) => void = () => undefined) {}

  /** Starts loading Python in the background (call when a Python level opens). */
  warm() { void this.bootPython() }

  private bootPython(): Promise<boolean> {
    if (this.pyReady) return this.pyReady
    this.onStatus('loading')
    const w = new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' })
    this.py = w
    this.pyReady = new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => { this.killPython(); resolve(false) }, BOOT_TIMEOUT_MS)
      w.addEventListener('message', (e: MessageEvent) => {
        const t = (e.data as { type: string }).type
        if (t === 'ready') { window.clearTimeout(timer); this.onStatus('ready'); resolve(true) }
        if (t === 'failed') { window.clearTimeout(timer); this.killPython(); this.onStatus('failed'); resolve(false) }
      })
      w.addEventListener('error', () => { window.clearTimeout(timer); this.killPython(); this.onStatus('failed'); resolve(false) })
    })
    return this.pyReady
  }
  private killPython() { this.py?.terminate(); this.py = null; this.pyReady = null }

  /** The Exec used by checkLevel / sampleRun. */
  readonly exec: Exec = (req) => (req.lang === 'python' ? this.runPython(req) : this.runJs(req))

  private async runPython(req: ExecRequest): Promise<RunRecord> {
    if (!(await this.bootPython()) || !this.py) return FAIL('Could not load the Python runtime. Check your connection and try again.', { runtimeFailed: true })
    const w = this.py
    const id = ++this.seq
    this.onStatus('running')
    return new Promise<RunRecord>((resolve) => {
      let settled = false
      const finish = (r: RunRecord, recycle: boolean) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer); w.removeEventListener('message', onMsg); this.live.delete(cancel)
        if (recycle) this.killPython() // the next run starts a fresh interpreter (the runtime is cached by the browser)
        this.onStatus(this.py ? 'ready' : 'idle')
        resolve(r)
      }
      const onMsg = (e: MessageEvent) => {
        const m = e.data as { type: string; id?: number; stdout?: string; stderr?: string; ok?: boolean; events?: unknown }
        if (m.type === 'done' && m.id === id) finish({ stdout: m.stdout ?? '', stderr: m.stderr ?? '', ok: !!m.ok, timedOut: false, events: typeof m.events === 'string' ? m.events : undefined }, !m.ok)
        else if (m.type === 'overflow') finish(FAIL('Output limit reached: the program printed far too much.', { overflow: true }), true)
      }
      const cancel = () => finish(FAIL('Stopped.', { stopped: true }), true)
      const timer = window.setTimeout(() => finish(FAIL('', { timedOut: true }), true), RUN_LIMIT_MS)
      this.live.add(cancel)
      w.addEventListener('message', onMsg)
      w.postMessage({ type: 'run', id, src: req.code + '\n' + req.harness, stdin: req.stdin, world: req.world ?? null })
    })
  }

  private runJs(req: ExecRequest): Promise<RunRecord> {
    const { src, offset, userLines } = buildJsSource(req.code, req.harness, req.stdin, req.world ?? null)
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
    this.onStatus('running')
    return new Promise<RunRecord>((resolve) => {
      let settled = false
      const w = new Worker(url)
      const finish = (r: RunRecord) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer); w.terminate(); URL.revokeObjectURL(url); this.live.delete(cancel)
        this.onStatus(this.py ? 'ready' : 'idle')
        resolve(r)
      }
      const cancel = () => finish(FAIL('Stopped.', { stopped: true }))
      const timer = window.setTimeout(() => finish(FAIL('', { timedOut: true })), RUN_LIMIT_MS)
      this.live.add(cancel)
      w.onmessage = (e: MessageEvent) => {
        const m = e.data as { type: string; stdout?: string; stderr?: string; ok?: boolean; events?: unknown }
        if (m.type === 'done') finish({ stdout: m.stdout ?? '', stderr: m.stderr ?? '', ok: !!m.ok, timedOut: false, events: typeof m.events === 'string' ? m.events : undefined })
        else if (m.type === 'overflow') finish(FAIL('Output limit reached: the program printed far too much.', { overflow: true }))
      }
      // A syntax error stops the script from parsing at all: the browser reports it here.
      w.onerror = (e) => { e.preventDefault(); finish(FAIL(describeScriptError(e.message || 'SyntaxError', e.lineno, offset, userLines))) }
    })
  }

  /** Stops every run in flight (the Stop button). A stopped run is marked `stopped` and is never counted as a mistake. */
  stop() { for (const c of [...this.live]) c() }

  /** Cancels every run in flight and frees the Python worker. Call on unmount. */
  dispose() {
    for (const c of [...this.live]) c()
    this.killPython()
  }
}
