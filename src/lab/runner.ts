import type { LabLang } from './templates'
import { jsSource } from './jsRuntime'

export type Stream = 'stdout' | 'stderr' | 'note'
/** Turtle drawing commands recorded by py/turtle.py; TurtleCanvas replays them. */
export type TurtleOp = { t: string } & Record<string, unknown>
export interface TurtleDrawing { w: number; h: number; ops: TurtleOp[]; truncated: boolean }
export type RuntimeStatus = 'idle' | 'loading' | 'ready' | 'running' | 'failed'
export interface RunHandlers {
  onOut: (stream: Stream, text: string) => void
  onStatus: (s: RuntimeStatus) => void
  /** A picture to show in the Output panel (Matplotlib figure, canvas, SVG…). */
  onImage?: (mime: string, data: string) => void
  /** Progress while packages download. `key` is an English message with {placeholders}, translated by the page. */
  onNote?: (key: string, vars: Record<string, string>) => void
  /** A turtle drawing (Python `import turtle`), sent once when the program ends. */
  onTurtle?: (d: TurtleDrawing) => void
}
export interface RunResult { ok: boolean; ms: number; timedOut: boolean; stopped: boolean; limitS: number }

/** Time allowed for the code itself. */
export const RUN_TIMEOUT_MS = 15_000
/** Time allowed for downloading packages before the code starts (does not count against RUN_TIMEOUT_MS). */
export const INSTALL_TIMEOUT_MS = 180_000
const BOOT_TIMEOUT_MS = 90_000

interface Msg { type: string; stream?: Stream; text?: string; ok?: boolean; status?: string; mime?: string; data?: string; phase?: string; key?: string; vars?: Record<string, string>; w?: number; h?: number; ops?: TurtleOp[]; truncated?: boolean }

export class LabRunner {
  private py: Worker | null = null
  private pyReady: Promise<boolean> | null = null
  private js: Worker | null = null
  private finish: ((r: Partial<RunResult>) => void) | null = null
  private phase: ((p: string) => void) | null = null
  private handlers: RunHandlers | null = null

  private bootPython(h: RunHandlers): Promise<boolean> {
    if (this.pyReady && this.py) return this.pyReady
    h.onStatus('loading')
    const w = new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' })
    this.py = w
    this.pyReady = new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => { resolve(false) }, BOOT_TIMEOUT_MS)
      w.onmessage = (e: MessageEvent) => {
        const m = e.data as Msg
        if (m.type === 'status') {
          if (m.status === 'ready') { window.clearTimeout(timer); resolve(true) }
          if (m.status === 'failed') { window.clearTimeout(timer); resolve(false) }
        } else this.route(m)
      }
      w.onerror = () => { window.clearTimeout(timer); resolve(false) }
    })
    return this.pyReady
  }

  /** Start loading Python in the background (called when the user opens the Python tab). */
  warm(h: RunHandlers) { void this.bootPython(h).then((ok) => h.onStatus(ok ? 'ready' : 'failed')) }

  private route(m: Msg) {
    if (m.type === 'out' && m.stream) this.handlers?.onOut(m.stream, m.text ?? '')
    else if (m.type === 'error') this.handlers?.onOut('stderr', (m.text ?? '') + '\n')
    else if (m.type === 'image') this.handlers?.onImage?.(m.mime ?? 'image/png', m.data ?? '')
    else if (m.type === 'turtle' && m.ops) this.handlers?.onTurtle?.({ w: m.w ?? 800, h: m.h ?? 600, ops: m.ops, truncated: !!m.truncated })
    else if (m.type === 'note' && m.key) this.handlers?.onNote?.(m.key, m.vars ?? {})
    else if (m.type === 'phase') this.phase?.(m.phase ?? '')
    else if (m.type === 'done') this.finish?.({ ok: m.ok !== false })
  }

  async run(lang: LabLang, code: string, stdin: string, h: RunHandlers): Promise<RunResult> {
    this.stop(false)
    this.handlers = h
    const lines = stdin.length ? stdin.split('\n') : []
    if (lang === 'python') {
      const ok = await this.bootPython(h)
      if (!ok) { this.py?.terminate(); this.py = null; this.pyReady = null; h.onStatus('failed'); h.onOut('stderr', 'Could not load the Python runtime. Check your connection and try again.\n'); return { ok: false, ms: 0, timedOut: false, stopped: false, limitS: RUN_TIMEOUT_MS / 1000 } }
    }
    h.onStatus('running')
    const t0 = performance.now()
    return new Promise<RunResult>((resolve) => {
      let settled = false
      let limit = RUN_TIMEOUT_MS
      let timer = 0
      const end = (r: Partial<RunResult>) => {
        if (settled) return
        settled = true; window.clearTimeout(timer); this.finish = null; this.phase = null
        if (lang === 'javascript') { this.js?.terminate(); this.js = null }
        h.onStatus(lang === 'python' && this.py ? 'ready' : 'idle')
        resolve({ ok: true, ms: Math.round(performance.now() - t0), timedOut: false, stopped: false, limitS: limit / 1000, ...r })
      }
      // Downloading packages gets a long allowance; once the code itself starts, the normal 15-second limit applies.
      const arm = (ms: number) => {
        window.clearTimeout(timer)
        limit = ms
        timer = window.setTimeout(() => {
          if (lang === 'python') { this.py?.terminate(); this.py = null; this.pyReady = null }
          end({ ok: false, timedOut: true })
        }, ms)
      }
      this.finish = (r) => end(r)
      this.phase = (p) => arm(p === 'install' ? INSTALL_TIMEOUT_MS : RUN_TIMEOUT_MS)
      arm(RUN_TIMEOUT_MS)
      if (lang === 'python') this.py?.postMessage({ type: 'run', code, stdin })
      else {
        const { src, offset } = jsSource(code, lines)
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
        const w = new Worker(url)
        this.js = w
        const nCode = code.split('\n').length
        // Stack frames point at the generated worker script (blob URL). Show them as main.js:line, and hide frames that are not the learner's code.
        const fix = (s: string) => s.split('\n').flatMap((ln) => {
          const m = /(?:blob:[^\s)]+?|<anonymous>):(\d+):(\d+)(?=[)\s]|$)/.exec(ln)
          if (!m) return [ln]
          const line = Number(m[1]) - offset
          if (/^\s+at /.test(ln) && (line < 1 || line > nCode)) return []
          return [ln.replace(m[0], `main.js:${Math.max(1, line)}:${m[2]}`)]
        }).join('\n')
        w.onmessage = (e: MessageEvent) => {
          const m = e.data as Msg
          if (m.type === 'error') { h.onOut('stderr', fix(m.text ?? '') + '\n'); end({ ok: false }) }
          else if (m.type === 'done') end({})
          else this.route(m)
        }
        w.onerror = (e) => { e.preventDefault(); h.onOut('stderr', `${/^(Uncaught )?SyntaxError/.test(e.message) ? e.message.replace(/^Uncaught /, '') : 'SyntaxError: ' + e.message}${e.lineno ? ` (main.js:${Math.max(1, e.lineno - offset)})` : ''}\n`); end({ ok: false }) }
        window.setTimeout(() => URL.revokeObjectURL(url), 5000)
      }
    })
  }

  /** Stops the current run. Python restarts on the next run (the runtime is cached by the browser, so it is quick). */
  stop(report = true) {
    const f = this.finish
    if (this.js) { this.js.terminate(); this.js = null }
    if (report && f) {
      if (this.py) { this.py.terminate(); this.py = null; this.pyReady = null }
      f({ ok: false, stopped: true })
    }
  }
  dispose() { this.stop(false); this.py?.terminate(); this.py = null; this.pyReady = null }
}
