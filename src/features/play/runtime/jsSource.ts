import { BLOCKED_GLOBALS, OUTPUT_CAP } from './limits'

/**
 * Builds the script a throw-away Web Worker runs for one JavaScript run. The student's code (+ the hidden test harness, if any) sits inside
 * an async function; console.log is captured, input() reads the given lines, and network/storage APIs are removed first.
 * The code is delivered as the worker's own script (a Blob URL), never through eval() or new Function(), so the page's CSP stays strict.
 * Result message:  { type: 'done', ok, stdout, stderr, events }  (events = the Code-to-World commands the program recorded, as JSON text)  (or { type: 'overflow' } when the output cap is hit).
 */
const PRELUDE = String.raw`(function () {
const __post = self.postMessage.bind(self);
const __in = __STDIN__;
const __CAP = __CAP__;
let __o = '', __e = '', __over = false;
(function () {
  const names = __BLOCKED__;
  let o = self; const seen = new Set();
  while (o && !seen.has(o)) {
    seen.add(o);
    for (const n of names) { try { if (Object.prototype.hasOwnProperty.call(o, n)) Object.defineProperty(o, n, { value: undefined, writable: false, configurable: false }); } catch (err) {} }
    o = Object.getPrototypeOf(o);
  }
})();
const __fmt = (v, d) => {
  d = d || 0;
  if (typeof v === 'string') return d ? JSON.stringify(v) : v;
  if (typeof v === 'bigint') return v + 'n';
  if (typeof v === 'function') return '[Function' + (v.name ? ': ' + v.name : '') + ']';
  if (v === null || typeof v !== 'object') return String(v);
  if (d > 3) return '[Object]';
  if (v instanceof Error) return v.name + ': ' + v.message;
  if (Array.isArray(v)) return '[' + v.map((x) => __fmt(x, d + 1)).join(', ') + ']';
  return '{ ' + Object.keys(v).map((k) => k + ': ' + __fmt(v[k], d + 1)).join(', ') + ' }';
};
const __emit = (stream, args) => {
  const text = args.map((x) => __fmt(x)).join(' ') + '\n';
  if (stream === 'out') __o += text; else __e += text;
  if (__o.length + __e.length > __CAP && !__over) { __over = true; __post({ type: 'overflow' }); throw new Error('Output limit of ' + __CAP + ' characters reached'); }
};
const console = { log: (...a) => __emit('out', a), info: (...a) => __emit('out', a), debug: (...a) => __emit('out', a), warn: (...a) => __emit('err', a), error: (...a) => __emit('err', a) };
const input = () => { const v = __in.shift(); return v === undefined ? '' : String(v); };
const prompt = input;
const __W = __WORLD__;
const __ev = [];
class StationError extends Error { constructor(m) { super(m); this.name = 'StationError'; } }
const __snap = (k, d) => JSON.parse(JSON.stringify(__W && __W[k] !== undefined ? __W[k] : d));
const __push = (e) => { if (__ev.length >= 200) throw new StationError('too many commands: the station accepts at most 200 per run'); __ev.push(e); };
const __whole = (v, w) => { if (typeof v !== 'number' || !Number.isInteger(v)) throw new TypeError(w + ' must be a whole number'); return v; };
const __known = (k, id, label) => { if (!(__W && Array.isArray(__W[k]) && __W[k].some((x) => x.id === id))) throw new StationError('there is no ' + label + ' ' + id); };
const station = Object.freeze({
  cells: () => __snap('cells', []), doors: () => __snap('doors', []), readings: () => __snap('readings', []),
  stock: () => __snap('stock', {}), minimum: () => __snap('minimum', {}),
  activateCell: (id) => { __whole(id, 'id'); __known('cells', id, 'cell'); __push({ k: 'activateCell', id: id }); },
  openDoor: (id) => { __whole(id, 'id'); __known('doors', id, 'door'); __push({ k: 'openDoor', id: id }); },
  sendMessage: (text) => { if (typeof text !== 'string') throw new TypeError('text must be a string'); if (text.length > 80) throw new RangeError('a message can have at most 80 characters'); __push({ k: 'sendMessage', text: text }); },
  restock: (item, qty) => { if (typeof item !== 'string') throw new TypeError('item must be a string'); __whole(qty, 'qty'); if (!(__W && __W.minimum && Object.prototype.hasOwnProperty.call(__W.minimum, item))) throw new StationError('the station does not stock ' + JSON.stringify(item)); if (qty < 1 || qty > 99) throw new RangeError('qty must be between 1 and 99'); __push({ k: 'restock', item: item, qty: qty }); },
  StationError: StationError,
});
const __OFFSET = __OFFSET__, __ULINES = __ULINES__;
const __describe = (e) => {
  const name = (e && e.name) || 'Error';
  const msg = (e && e.message) || String(e);
  let line = null;
  for (const ln of String((e && e.stack) || '').split('\n')) {
    const m = /:(\d+):\d+\)?\s*$/.exec(ln.trim());
    if (m) { const n = Number(m[1]) - __OFFSET; if (n >= 1 && n <= __ULINES) { line = n; break; } }
  }
  return name + ': ' + msg + (line ? ' (line ' + line + ')' : '');
};
const __end = (err) => __post({ type: 'done', ok: !err, stdout: __o, stderr: __e + (err || ''), events: JSON.stringify(__ev) });
(async () => {
  try {
`

const POSTLUDE = `
  } catch (e) { return __end(__describe(e)); }
  __end('');
})();
})();
`

export function buildJsSource(code: string, harness: string, stdin: string[], world: string | null = null): { src: string; offset: number; userLines: number } {
  const offset = PRELUDE.split('\n').length - 1 // lines before the student's first line (substitutions below never add a newline)
  const userLines = code.split('\n').length
  const values: Record<string, string> = {
    STDIN: JSON.stringify(stdin), CAP: String(OUTPUT_CAP), BLOCKED: JSON.stringify(BLOCKED_GLOBALS), OFFSET: String(offset), ULINES: String(userLines), WORLD: world ?? 'null',
  }
  // One pass with a callback: substituted text is never scanned again and "$" in it is never special.
  const head = PRELUDE.replace(/__(STDIN|CAP|BLOCKED|OFFSET|ULINES|WORLD)__/g, (_m, k: string) => values[k])
  return { src: head + code + '\n' + harness + POSTLUDE, offset, userLines }
}

/** Describes a worker "error" event (a SyntaxError stops the whole script from parsing) in the same format as runtime errors. */
export function describeScriptError(message: string, lineno: number | undefined, offset: number, userLines: number): string {
  const m = message.replace(/^Uncaught /, '')
  const line = lineno ? lineno - offset : 0
  return /^\w*Error/.test(m) ? m + (line >= 1 && line <= userLines ? ` (line ${line})` : '') : `SyntaxError: ${m}${line >= 1 && line <= userLines ? ` (line ${line})` : ''}`
}
