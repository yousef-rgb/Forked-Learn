/// Play Area Python sandbox: Pyodide (CPython compiled to WebAssembly) in a dedicated module Web Worker.
/// Isolation: the worker has no DOM, cookies, localStorage or Supabase session. After Pyodide has booted, network and storage APIs are
/// removed from its global scope before any student code runs; the page CSP additionally limits where it may connect. The main thread
/// enforces a time limit by terminating the worker, and the worker stops collecting output past OUTPUT_CAP (the main thread then kills it).
/// This is defence in depth, not a security boundary against a determined attacker (see README → Security considerations).
import { PY_BOOT } from './pySource'
import { BLOCKED_GLOBALS, OUTPUT_CAP } from './limits'

const PYODIDE_VERSION = '314.0.8' // same build as the Code Lab, so the browser cache is shared
const INDEX = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`

interface Py {
  setStdout(o: { write: (b: Uint8Array) => number }): void
  setStderr(o: { write: (b: Uint8Array) => number }): void
  runPython(code: string): unknown
  globals: { get(name: string): (...a: unknown[]) => unknown }
}
const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null }
let py: Py | null = null
let out = ''
let over = false

function lockdown() {
  const seen = new Set<object>()
  let o: object | null = self
  while (o && !seen.has(o)) {
    seen.add(o)
    for (const n of BLOCKED_GLOBALS) {
      try { if (Object.prototype.hasOwnProperty.call(o, n)) Object.defineProperty(o, n, { value: undefined, writable: false, configurable: false }) } catch { /* not configurable: nothing more to do */ }
    }
    o = Object.getPrototypeOf(o)
  }
}

async function boot() {
  try {
    const mod = (await import(/* @vite-ignore */ INDEX + 'pyodide.mjs')) as { loadPyodide(o: { indexURL: string }): Promise<Py> }
    py = await mod.loadPyodide({ indexURL: INDEX })
    const dec = new TextDecoder()
    py.setStdout({
      write: (b) => {
        if (!over) {
          out += dec.decode(b)
          if (out.length > OUTPUT_CAP) { over = true; ctx.postMessage({ type: 'overflow' }) }
        }
        return b.length
      },
    })
    py.setStderr({ write: (b) => b.length })
    py.runPython(PY_BOOT)
    lockdown()
    ctx.postMessage({ type: 'ready' })
  } catch (e) {
    ctx.postMessage({ type: 'failed', message: e instanceof Error ? e.message : String(e) })
  }
}

ctx.onmessage = (ev: MessageEvent) => {
  const m = ev.data as { type: string; id: number; src: string; stdin: string[]; world?: string | null }
  if (m.type !== 'run' || !py) return
  out = ''
  over = false
  let err: string
  let events = '[]'
  try {
    py.globals.get('_set_stdin')(m.stdin)
    py.globals.get('_set_world')(typeof m.world === 'string' ? m.world : '') // Code-to-World: a read-only snapshot, host-generated
    err = String(py.globals.get('_play_run')(m.src) ?? '')
    events = String(py.globals.get('_world_take')() ?? '[]') // the approved commands the program recorded; the host re-validates every one
  } catch (e) {
    err = e instanceof Error ? e.message.split('\n').pop() ?? 'Error' : String(e)
  }
  ctx.postMessage({ type: 'done', id: m.id, stdout: out.slice(0, OUTPUT_CAP), stderr: err, ok: !err && !over, events })
}

void boot()
