/** Parsing helpers for the table / JSON viewers. Pure functions; the viewers only ever render one page of rows at a time. */
export function detectDelimiter(text: string): string {
  const head = text.slice(0, 4000).split('\n').slice(0, 5).join('\n')
  const score = (d: string) => head.split(d).length - 1
  return [',', ';', '\t', '|'].map((d) => [d, score(d)] as const).sort((a, b) => b[1] - a[1])[0][0]
}

/** RFC-4180 style parser (quotes, doubled quotes, line breaks inside quotes). Stops at maxRows. */
export function parseDelimited(text: string, delim: string, maxRows = 100_000): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', q = false
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else q = false } else field += c }
    else if (c === '"' && field === '') q = true
    else if (c === delim) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else field += c
  }
  if ((field !== '' || row.length) && rows.length < maxRows) { row.push(field); rows.push(row) }
  return rows
}

export interface ColumnStat { name: string; kind: 'number' | 'text' | 'empty'; filled: number; empty: number; distinct: number; min?: number; max?: number; mean?: number }
const NUM = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

export function columnStats(header: string[], rows: string[][], limit = 5000): ColumnStat[] {
  const sample = rows.slice(0, limit)
  return header.map((name, c) => {
    const vals = sample.map((r) => (r[c] ?? '').trim())
    const filled = vals.filter((v) => v !== '')
    const nums = filled.filter((v) => NUM.test(v)).map(Number)
    if (!filled.length) return { name, kind: 'empty', filled: 0, empty: vals.length, distinct: 0 }
    if (nums.length === filled.length) {
      let min = Infinity, max = -Infinity, sum = 0
      for (const n of nums) { if (n < min) min = n; if (n > max) max = n; sum += n }
      return { name, kind: 'number', filled: filled.length, empty: vals.length - filled.length, distinct: new Set(filled).size, min, max, mean: sum / nums.length }
    }
    return { name, kind: 'text', filled: filled.length, empty: vals.length - filled.length, distinct: new Set(filled).size }
  })
}

export function filterRows(rows: string[][], query: string): string[][] {
  const q = query.trim().toLowerCase()
  return q ? rows.filter((r) => r.some((c) => c.toLowerCase().includes(q))) : rows
}

export function sortRows(rows: string[][], col: number, dir: 'asc' | 'desc'): string[][] {
  const num = rows.length > 0 && rows.every((r) => r[col] === undefined || r[col] === '' || NUM.test(r[col].trim()))
  const out = [...rows].sort((a, b) => (num ? Number(a[col] || 0) - Number(b[col] || 0) : (a[col] ?? '').localeCompare(b[col] ?? '', undefined, { numeric: true })))
  return dir === 'desc' ? out.reverse() : out
}

export function parseJsonLines(text: string, max = 2000): { rows: unknown[]; bad: number; total: number } {
  const rows: unknown[] = []
  let bad = 0, total = 0
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    total++
    if (rows.length >= max) continue
    try { rows.push(JSON.parse(line)) } catch { bad++ }
  }
  return { rows, bad, total }
}

export const fmtNum = (n: number | undefined) => (n === undefined ? '' : Number.isInteger(n) ? n.toLocaleString('en-US') : String(+n.toPrecision(6)))
