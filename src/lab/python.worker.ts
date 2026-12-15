/// Python runtime: Pyodide (CPython compiled to WebAssembly) in a module Web Worker. Runs entirely in the browser sandbox.
///
/// Packages are never bundled with the site. They load on demand, following the official Pyodide guide
/// (https://pyodide.org/en/stable/usage/loading-packages.html):
///   • packages built for Pyodide (numpy, pandas, scikit-learn, matplotlib, …)  → loadPackagesFromImports(), from jsDelivr
///   • pure-Python wheels from PyPI (seaborn, flask, construct, …)               → micropip.install(), from PyPI
///   • anything else that is pure Python                                         → a `# pip: name` line, or micropip in the code
import { PYPI_BY_MODULE, validPipSpec } from './packages'
import TURTLE_SRC from './py/turtle.py?raw'

const PYODIDE_VERSION = '314.0.8'
const INDEX = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`

type LoadOpts = { messageCallback?: (m: string) => void; errorCallback?: (m: string) => void }
interface Py {
  setStdout(o: { write: (b: Uint8Array) => number }): void
  setStderr(o: { write: (b: Uint8Array) => number }): void
  setStdin(o: { stdin: () => string | undefined }): void
  registerJsModule(name: string, mod: object): void
  FS: { mkdir(p: string): void; writeFile(p: string, data: string): void }
  loadPackage(names: string | string[], o?: LoadOpts): Promise<unknown>
  loadPackagesFromImports(code: string, o?: LoadOpts): Promise<void>
  runPython(code: string): unknown
  runPythonAsync(code: string, o?: { globals?: unknown }): Promise<unknown>
  globals: { get(name: string): () => { destroy?: () => void }; set(name: string, value: unknown): void }
}
const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null }
const post = (m: unknown) => ctx.postMessage(m)
let py: Py | null = null
let stdinLines: string[] = []
const installed = new Set<string>()

/** Python side of the lab: show() for pictures, and Matplotlib figures are collected after every run. */
const BOOT_PY = `
import builtins, io, base64, os, sys, warnings
import js
from pyodide.ffi import to_js

os.environ["MPLBACKEND"] = "AGG"   # draw to memory: the worker has no screen
warnings.filterwarnings("ignore", message=".*non-interactive.*")

def _lab_emit(mime, raw):
    if isinstance(raw, str):
        raw = raw.encode("utf-8")
    msg = {"type": "image", "mime": mime, "data": base64.b64encode(raw).decode("ascii")}
    js.postMessage(to_js(msg, dict_converter=js.Object.fromEntries))

def _lab_png(img):
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()

def _lab_save(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=110, bbox_inches="tight")
    _lab_emit("image/png", buf.getvalue())

def _lab_figures():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return
    for num in list(plt.get_fignums()):
        _lab_save(plt.figure(num))
    plt.close("all")

def show(obj=None):
    """Show a picture in the Output panel: a Matplotlib figure, a PIL image, a NumPy array (floats are 0..1), SVG text or PNG bytes."""
    if obj is None:
        _lab_figures()
        return
    fig = obj if hasattr(obj, "savefig") else (getattr(obj, "figure", None) or getattr(obj, "fig", None))
    if fig is not None and hasattr(fig, "savefig"):
        _lab_save(fig)
    elif hasattr(obj, "save") and hasattr(obj, "mode"):
        _lab_emit("image/png", _lab_png(obj))
    elif isinstance(obj, (bytes, bytearray)):
        _lab_emit("image/png", bytes(obj))
    elif isinstance(obj, str) and "<svg" in obj[:500]:
        _lab_emit("image/svg+xml", obj)
    elif hasattr(obj, "shape") and hasattr(obj, "dtype"):
        import numpy as np
        from PIL import Image
        a = np.asarray(obj)
        if a.dtype != np.uint8:
            a = (np.clip(a.astype("float64"), 0, 1) * 255) if a.dtype.kind == "f" else np.clip(a, 0, 255)
            a = a.astype(np.uint8)
        _lab_emit("image/png", _lab_png(Image.fromarray(a)))
    else:
        raise TypeError("show() expects a Matplotlib figure, PIL image, NumPy array, SVG text or PNG bytes")

builtins.show = show
`

/** Hide Pyodide's own frames so learners see only their code in the traceback. */
function cleanTrace(msg: string): string {
  const lines = msg.split('\n'); const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (/^\s+File "\/lib\/python/.test(lines[i])) { while (i + 1 < lines.length && /^ {4,}/.test(lines[i + 1])) i++; continue }
    out.push(lines[i].replace('File "<exec>"', 'File "main.py"'))
  }
  const text = out.join('\n').trim()
  return /EOFError: EOF when reading a line/.test(text) ? text + '\n\nTip: input() reads the lines you type in the Input tab (one value per line).' : text
}

const note = (key: string, names: string) => post({ type: 'note', key, vars: { names } })

/** Top-level module names the code imports (Pyodide's own parser, with a regex fallback for code that does not parse yet). */
function importsOf(code: string): string[] {
  try {
    py?.globals.set('__lab_src', code)
    return JSON.parse(String(py?.runPython('import json\nfrom pyodide.code import find_imports\njson.dumps(find_imports(__lab_src))'))) as string[]
  } catch {
    return [...code.matchAll(/^[ \t]*(?:from|import)\s+([A-Za-z_]\w*)/gm)].map((m) => m[1])
  }
}

/** `# pip: tabulate rich>=13` lines: any pure-Python package from PyPI. */
function pipLines(code: string): string[] {
  const out: string[] = []
  for (const m of code.matchAll(/^[ \t]*#\s*pip:\s*(.+)$/gim)) for (const tok of m[1].split(/[\s,]+/)) if (tok && validPipSpec(tok)) out.push(tok)
  return out
}

/** Makes every package the code needs available. Never throws: a missing package is reported by Python's own ImportError. */
async function preparePackages(code: string) {
  if (!py) return
  const messageCallback = (m: string) => { const hit = /^Loading (.+)$/.exec(m); if (hit) note('Loading {names}…', hit[1]) }
  const errorCallback = (m: string) => post({ type: 'out', stream: 'stderr', text: m + '\n' })
  try { await py.loadPackagesFromImports(code, { messageCallback, errorCallback }) } catch { /* reported by the import itself */ }
  if (/\bshow\s*\(/.test(code)) { try { await py.loadPackage('Pillow', { messageCallback, errorCallback }) } catch { /* show() explains if it is missing */ } }

  const wanted = new Set<string>(pipLines(code))
  for (const mod of importsOf(code)) if (PYPI_BY_MODULE[mod]) wanted.add(PYPI_BY_MODULE[mod])
  const todo = [...wanted].filter((s) => !installed.has(s.toLowerCase()))
  if (!todo.length) return
  note('Installing {names} from PyPI…', todo.join(', '))
  try {
    await py.loadPackage('micropip', { messageCallback, errorCallback })
    py.globals.set('__lab_specs', JSON.stringify(todo))
    await py.runPythonAsync('import json, micropip\nawait micropip.install(json.loads(__lab_specs))')
    todo.forEach((s) => installed.add(s.toLowerCase()))
  } catch (e) {
    const why = e instanceof Error ? e.message.split('\n').filter(Boolean).pop() : String(e)
    post({ type: 'out', stream: 'stderr', text: `Could not install ${todo.join(', ')}: ${why}\n` })
  }
}

/** plt.show() sends the figure to Output right away (the Agg backend would otherwise ignore it), in the order the program shows them. */
function patchMatplotlib(code: string) {
  const mods = importsOf(code)
  if (!mods.includes('matplotlib') && !mods.includes('seaborn')) return
  try { py?.runPython("import matplotlib\nmatplotlib.use('agg', force=True)\nimport matplotlib.pyplot as plt\nplt.show = lambda *a, **k: _lab_figures()") } catch { /* not installed: Python reports the import itself */ }
}

async function boot() {
  post({ type: 'status', status: 'loading' })
  try {
    const mod = (await import(/* @vite-ignore */ INDEX + 'pyodide.mjs')) as { loadPyodide(o: { indexURL: string }): Promise<Py> }
    py = await mod.loadPyodide({ indexURL: INDEX })
    // Raw writes: text appears exactly as the program printed it. (The line-batched handler added a newline to partial lines such as
    // print("a", end="") or an input() prompt, and kept them until the next run.)
    const sink = (stream: 'stdout' | 'stderr') => { const dec = new TextDecoder(); return { write: (b: Uint8Array) => { const text = dec.decode(b, { stream: true }); if (text) post({ type: 'out', stream, text }); return b.length } } }
    py.setStdout(sink('stdout'))
    py.setStderr(sink('stderr'))
    py.setStdin({ stdin: () => (stdinLines.length ? stdinLines.shift() : undefined) })
    await py.runPythonAsync(BOOT_PY)
    // turtle: Pyodide has no tkinter, so Code Lab ships its own `turtle` that records the drawing; the page animates it on a canvas.
    py.registerJsModule('forked_bridge', { emit: (kind: string, json: string) => post({ type: kind, ...(JSON.parse(json) as object) }) })
    py.FS.mkdir('/forked_shims')
    py.FS.writeFile('/forked_shims/turtle.py', TURTLE_SRC)
    py.runPython("import sys\nsys.path.insert(0, '/forked_shims')")
    post({ type: 'status', status: 'ready' })
  } catch (e) {
    post({ type: 'status', status: 'failed', text: String(e) })
  }
}

ctx.onmessage = async (ev: MessageEvent) => {
  const m = ev.data as { type: string; code?: string; stdin?: string }
  if (m.type !== 'run' || !py) return
  stdinLines = (m.stdin ?? '').length ? (m.stdin as string).split('\n') : []
  const code = m.code ?? ''
  let ok = true
  try {
    post({ type: 'phase', phase: 'install' }) // downloading packages does not count against the run-time limit
    try { await preparePackages(code) } finally { post({ type: 'phase', phase: 'run' }) }
    patchMatplotlib(code)
    py.runPython("import sys\nsys.modules.pop('turtle', None)") // a fresh turtle screen for every run
    const g = py.globals.get('dict')()
    try { await py.runPythonAsync(code, { globals: g }) } finally { g.destroy?.() }
  } catch (e) {
    ok = false
    post({ type: 'error', text: cleanTrace(e instanceof Error ? e.message : String(e)) })
  }
  try { py.runPython("import sys\n_t = sys.modules.get('turtle')\nif _t is not None and hasattr(_t, '_forked_flush'):\n    _t._forked_flush()\nsys.stdout.flush()\nsys.stderr.flush()") } catch { /* no drawing to send */ }
  try { py.runPython('_lab_figures()') } catch { /* no figures to collect */ } // Matplotlib figures appear in Output
  post({ type: 'done', ok })
}
void boot()
