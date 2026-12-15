import { JS_ALIASES } from './packages'

/**
 * Turns top-level ES `import` lines (and `require('x')`) into awaited loads from jsDelivr, keeping every line where it was
 * so error line numbers still match what the learner sees.
 *   import _ from 'lodash'            →  const _ = await __def("lodash");
 *   import * as d3 from 'd3'          →  const d3 = await __ns("d3");
 *   import { a, b as c } from 'x'     →  const { a, b: c } = await __ns("x");
 *   import 'x'                        →  await __ns("x");
 */
export function rewriteImports(code: string): string {
  const nl = (s: string) => (s.match(/\n/g) ?? []).length
  // Pad with as many newlines as the replacement lost, so the next line of code stays on the same line number.
  const keep = (m: string, made: string) => '\n'.repeat(Math.max(0, nl(m) - nl(made)))
  const q = (s: string) => JSON.stringify(s)
  let out = code.replace(/^[ \t]*import\s+([\w$*{}\s,]+?)\s+from\s+['"]([^'"\n]+)['"][ \t]*;?/gm, (m, clause: string, name: string) => {
    const named = /\{([^}]*)\}/.exec(clause)
    const ns = /\*\s*as\s+([\w$]+)/.exec(clause)
    const rest = clause.replace(/\{[^}]*\}/, '').replace(/\*\s*as\s+[\w$]+/, '')
    const def = /([\w$]+)/.exec(rest)
    const parts: string[] = []
    if (def) parts.push(`const ${def[1]} = await __def(${q(name)});`)
    if (ns) parts.push(`const ${ns[1]} = await __ns(${q(name)});`)
    if (named) parts.push(`const {${named[1].replace(/\s+as\s+/g, ': ')}} = await __ns(${q(name)});`)
    const made = parts.join(' ')
    return made + keep(m, made)
  })
  out = out.replace(/^[ \t]*import\s+['"]([^'"\n]+)['"][ \t]*;?/gm, (m, name: string) => { const made = `await __ns(${q(name)});`; return made + keep(m, made) })
  out = out.replace(/\brequire\(\s*(['"])([^'"\n]+)\1\s*\)/g, (_m, _qt: string, name: string) => `(await __def(${q(name)}))`)
  return out
}

/** Runs inside the worker, before the learner's code. `__STDIN__` and `__ALIASES__` are replaced with JSON. Written without backticks or ${} so it can live in String.raw. */
const PRELUDE = String.raw`const __post = (m) => self.postMessage(m);
const __in = __STDIN__;
const __ALIASES = __ALIASES__;
const __fmt = (v, d = 0, seen = new WeakSet()) => {
  if (typeof v === 'string') return d ? JSON.stringify(v) : v;
  if (typeof v === 'bigint') return v + 'n';
  if (typeof v === 'function') return '[Function' + (v.name ? ': ' + v.name : '') + ']';
  if (typeof v === 'symbol') return v.toString();
  if (v === null || typeof v !== 'object') return String(v);
  if (seen.has(v)) return '[Circular]';
  if (d > 3) return Array.isArray(v) ? '[Array]' : '[Object]';
  seen.add(v);
  let r;
  if (v instanceof Error) r = v.stack || String(v);
  else if (ArrayBuffer.isView(v) && !(v instanceof DataView)) r = v.constructor.name + '(' + v.length + ') [' + Array.from(v).slice(0, 100).map((x) => __fmt(x, d + 1, seen)).join(', ') + (v.length > 100 ? ', …' : '') + ']';
  else if (Array.isArray(v)) r = '[' + v.map((x) => __fmt(x, d + 1, seen)).join(', ') + ']';
  else if (v instanceof Map) r = 'Map(' + v.size + ') {' + [...v].map(([k, x]) => __fmt(k, d + 1, seen) + ' => ' + __fmt(x, d + 1, seen)).join(', ') + '}';
  else if (v instanceof Set) r = 'Set(' + v.size + ') {' + [...v].map((x) => __fmt(x, d + 1, seen)).join(', ') + '}';
  else r = '{ ' + Object.entries(v).map(([k, x]) => k + ': ' + __fmt(x, d + 1, seen)).join(', ') + ' }';
  seen.delete(v);
  return r;
};
const __join = (a) => a.map((x) => __fmt(x)).join(' ');
const __out = (s) => (...a) => __post({ type: 'out', stream: s, text: __join(a) + '\n' });
const console = { log: __out('stdout'), info: __out('stdout'), debug: __out('stdout'), table: __out('stdout'), dir: __out('stdout'), warn: __out('stderr'), error: __out('stderr') };
const input = (p = '') => { if (p) __post({ type: 'out', stream: 'stdout', text: String(p) }); const v = __in.shift(); return v === undefined ? '' : v; };
const prompt = input;

/* ── Timers and pending network calls keep the run alive (like Node does), so setTimeout / setInterval / fetch().then(...) finish before the run ends. ── */
const __live = new Set();
const __rawST = self.setTimeout.bind(self), __rawCT = self.clearTimeout.bind(self), __rawSI = self.setInterval.bind(self), __rawCI = self.clearInterval.bind(self);
const setTimeout = (f, ms, ...a) => { let id; id = __rawST((...x) => { __live.delete(id); if (typeof f === 'function') f(...x); }, ms, ...a); __live.add(id); return id; };
const setInterval = (f, ms, ...a) => { const id = __rawSI(f, ms, ...a); __live.add(id); return id; };
const clearTimeout = (id) => { __live.delete(id); __rawCT(id); };
const clearInterval = (id) => { __live.delete(id); __rawCI(id); };
const __rawFetch = self.fetch ? self.fetch.bind(self) : null;
let __fetching = 0;
const fetch = __rawFetch ? (...a) => { __fetching++; const p = __rawFetch(...a); const d = () => { __fetching--; }; p.then(d, d); return p; } : undefined;
self.addEventListener('unhandledrejection', (e) => { e.preventDefault(); const r = e.reason; __post({ type: 'error', text: 'Uncaught (in promise) ' + ((r && r.stack) ? String(r.stack) : String(r)) }); });
self.addEventListener('error', (e) => { e.preventDefault(); __post({ type: 'error', text: 'Uncaught ' + ((e.error && e.error.stack) ? String(e.error.stack) : String(e.message)) }); });

/* ── Packages: any npm package that runs in a browser, loaded on demand from jsDelivr as an ES module. ── */
const __CDN = 'https://cdn.jsdelivr.net/npm/';
const __NPM = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9._^~*<>=|-]+)?(\/[a-z0-9._\/-]+)?$/i;
const __mods = new Map();
let __busy = 0;
const __load = (name) => {
  let spec = name;
  if (!/^https:\/\/cdn\.jsdelivr\.net\//.test(name)) {
    if (!__NPM.test(name) || name.indexOf('..') >= 0) throw new Error('"' + name + '" is not a valid package name.');
    const m = /^((?:@[^\/]+\/)?[^\/@]+)(?:@([^\/]+))?(\/.*)?$/.exec(name);
    const alias = m && !m[2] ? __ALIASES[m[1] + (m[3] || '')] : undefined;
    if (alias) spec = alias;
  }
  const url = /^https:/.test(spec) ? spec : __CDN + spec + '/+esm';
  if (!__mods.has(url)) {
    __mods.set(url, (async () => {
      __busy++; if (__busy === 1) __post({ type: 'phase', phase: 'install' });
      __post({ type: 'note', key: 'Loading {names} from jsDelivr…', vars: { names: name } });
      try { return await import(url); }
      catch (e) { __mods.delete(url); throw new Error('Could not load "' + name + '" from ' + url + '. Check the package name and your connection; packages that need Node.js (fs, net, …) cannot run in the browser.'); }
      finally { __busy--; if (__busy === 0) __post({ type: 'phase', phase: 'run' }); }
    })());
  }
  return __mods.get(url);
};
const __merge = (ns) => { const d = ns && ns.default; return d && (typeof d === 'object' || typeof d === 'function') ? Object.assign({}, d, ns) : ns; };
const __ns = async (name) => __merge(await __load(name));
const __def = async (name) => { const ns = await __load(name); return ns.default !== undefined ? ns.default : ns; };
const use = async (name) => { const ns = await __load(name); const k = Object.keys(ns).filter((x) => x !== 'default'); return ns.default !== undefined && k.length === 0 ? ns.default : __merge(ns); };
const require = __def;

/* ── Pictures: createCanvas() gives an OffscreenCanvas; show() displays a canvas, image Blob or SVG text in the Output panel. ── */
const __pend = [];
const createCanvas = (w = 640, h = 360) => { const c = new OffscreenCanvas(w, h); if (!c.style) c.style = {}; return c; };
const __b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const show = (x) => {
  const p = (async () => {
    try {
      let blob = x;
      if (typeof x === 'string') {
        if (!/<svg[\s>]/i.test(x)) throw new TypeError('show() expects a canvas, an image Blob or SVG text.');
        blob = new Blob([x], { type: 'image/svg+xml' });
      } else if (x && typeof x.convertToBlob === 'function') blob = await x.convertToBlob({ type: 'image/png' });
      else if (typeof ImageBitmap !== 'undefined' && x instanceof ImageBitmap) { const c = new OffscreenCanvas(x.width, x.height); c.getContext('2d').drawImage(x, 0, 0); blob = await c.convertToBlob({ type: 'image/png' }); }
      if (!(blob instanceof Blob)) throw new TypeError('show() expects a canvas, an image Blob or SVG text.');
      __post({ type: 'image', mime: blob.type || 'image/png', data: await __b64(blob) });
    } catch (e) { __post({ type: 'out', stream: 'stderr', text: String((e && e.message) || e) + '\n' }); }
  })();
  __pend.push(p);
  return p;
};
(async () => {
try {
`

const TAIL = `
} catch (e) { __post({ type: 'error', text: (e && e.stack) ? String(e.stack) : String(e) }); }
try { await Promise.all(__pend); } catch (e) { /* show() reports its own errors */ }
while (__live.size || __fetching) { await new Promise((r) => __rawST(r, 20)); }
try { await Promise.all(__pend); } catch (e) { /* show() reports its own errors */ }
__post({ type: 'done' });
})();
`

/** The worker script for one run: the learner's code is the script itself, so no eval is needed. */
export function jsSource(code: string, stdin: string[]) {
  const head = PRELUDE.replace('__STDIN__', () => JSON.stringify(stdin)).replace('__ALIASES__', () => JSON.stringify(JS_ALIASES))
  return { src: head + rewriteImports(code) + TAIL, offset: head.split('\n').length - 1 }
}
