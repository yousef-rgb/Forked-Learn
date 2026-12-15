/** Jupyter notebook (nbformat 3/4) → a typed structure for the viewer. Nothing is executed; HTML outputs are reduced to text/tables. */
export type NbOutput =
  | { kind: 'text'; text: string; stream?: 'stdout' | 'stderr' }
  | { kind: 'error'; name: string; text: string }
  | { kind: 'image'; src: string; mime: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'json'; text: string }
export interface NbCell { index: number; type: 'markdown' | 'code' | 'raw'; source: string; executionCount: number | null; outputs: NbOutput[] }
export interface Notebook { cells: NbCell[]; language: string; kernel: string; nbformat: string; error?: string }

type Raw = { cell_type?: string; source?: string | string[]; input?: string | string[]; execution_count?: number | null; prompt_number?: number | null; outputs?: Record<string, unknown>[]; metadata?: Record<string, unknown> }
const join = (v: unknown): string => (Array.isArray(v) ? v.join('') : typeof v === 'string' ? v : '')
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g
const MAX_IMG = 6_000_000

function htmlTable(html: string): { head: string[]; rows: string[][] } | null {
  if (!/<table/i.test(html)) return null
  const text = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim()
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].slice(0, 200).map((r) => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => text(c[1])))
  if (!rows.length) return null
  const hasHead = /<th/i.test(html)
  return { head: hasHead ? rows[0] : rows[0].map((_, i) => `col ${i + 1}`), rows: hasHead ? rows.slice(1) : rows }
}

function outputsOf(raw: Record<string, unknown>[] | undefined): NbOutput[] {
  const out: NbOutput[] = []
  for (const o of raw ?? []) {
    const type = (o.output_type as string) ?? ''
    if (type === 'stream') { const t = join(o.text).replace(ANSI, ''); if (t) out.push({ kind: 'text', text: t, stream: o.name === 'stderr' ? 'stderr' : 'stdout' }); continue }
    if (type === 'error' || type === 'pyerr') { out.push({ kind: 'error', name: `${o.ename ?? 'Error'}${o.evalue ? `: ${o.evalue}` : ''}`, text: (Array.isArray(o.traceback) ? o.traceback.join('\n') : '').replace(ANSI, '') }); continue }
    const data = (o.data ?? o) as Record<string, unknown>
    let done = false
    for (const mime of ['image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
      const v = join(data[mime]).replace(/\s+/g, '')
      if (v && /^[A-Za-z0-9+/=]+$/.test(v) && v.length < MAX_IMG) { out.push({ kind: 'image', mime, src: `data:${mime};base64,${v}` }); done = true; break }
    }
    if (done) continue
    const svg = join(data['image/svg+xml'])
    if (svg && svg.length < MAX_IMG) { out.push({ kind: 'image', mime: 'image/svg+xml', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }); continue }
    const table = htmlTable(join(data['text/html']))
    if (table) { out.push({ kind: 'table', ...table }); continue }
    const json = data['application/json']
    if (json !== undefined) { try { out.push({ kind: 'json', text: JSON.stringify(json, null, 2).slice(0, 20000) }) } catch { /* skip */ } continue }
    const text = join(data['text/plain'] ?? data.text ?? data['text/markdown']).replace(ANSI, '')
    if (text) out.push({ kind: 'text', text })
  }
  return out
}

export function parseNotebook(raw: string): Notebook {
  const empty = (error: string): Notebook => ({ cells: [], language: 'python', kernel: '', nbformat: '', error })
  let nb: { cells?: Raw[]; worksheets?: { cells?: Raw[] }[]; metadata?: { kernelspec?: { display_name?: string; name?: string; language?: string }; language_info?: { name?: string } }; nbformat?: number; nbformat_minor?: number }
  try { nb = JSON.parse(raw) } catch { return empty('This file is not valid JSON, so it cannot be shown as a notebook.') }
  const cells = nb.cells ?? nb.worksheets?.[0]?.cells
  if (!Array.isArray(cells)) return empty('No cells were found in this notebook.')
  const meta = nb.metadata ?? {}
  return {
    language: meta.language_info?.name ?? meta.kernelspec?.language ?? 'python',
    kernel: meta.kernelspec?.display_name ?? meta.kernelspec?.name ?? '',
    nbformat: nb.nbformat ? `${nb.nbformat}${nb.nbformat_minor !== undefined ? `.${nb.nbformat_minor}` : ''}` : '',
    cells: cells.slice(0, 2000).map((c, index): NbCell => ({
      index, type: c.cell_type === 'markdown' || c.cell_type === 'heading' ? 'markdown' : c.cell_type === 'code' ? 'code' : 'raw',
      source: join(c.source ?? c.input), executionCount: c.execution_count ?? c.prompt_number ?? null, outputs: c.cell_type === 'code' ? outputsOf(c.outputs) : [],
    })),
  }
}

/** Returns the notebook JSON with one cell's source replaced (everything else, including outputs, is kept byte-for-byte in meaning). */
export function setCellSource(raw: string, index: number, source: string): string {
  const nb = JSON.parse(raw) as { cells?: Raw[] }
  const cell = nb.cells?.[index]
  if (!cell) return raw
  const lines = source.split('\n')
  cell.source = lines.map((l, i) => (i < lines.length - 1 ? `${l}\n` : l)).filter((l, i, a) => !(i === a.length - 1 && l === ''))
  return JSON.stringify(nb, null, 1) + '\n'
}
