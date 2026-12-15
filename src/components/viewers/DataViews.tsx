import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, BarChart3, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useI18n } from '../../i18n'
import { columnStats, detectDelimiter, filterRows, fmtNum, parseDelimited, parseJsonLines, sortRows } from '../../utils/dataParse'
import type { Sheet } from '../../utils/office'
import { highlightCode, MAX_HIGHLIGHT_CHARS } from '../../utils/highlight'

/** Data viewers. Only one page of rows is ever in the DOM, so a 100 000-row CSV costs the same as a 100-row one. */
const PAGE = 100

export function GridTable({ head, rows, total, note }: { head: string[]; rows: string[][]; total?: number; note?: string }) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ col: number; dir: 'asc' | 'desc' } | null>(null)
  const [page, setPage] = useState(0)
  const [stats, setStats] = useState(false)
  const view = useMemo(() => { const f = filterRows(rows, query); return sort ? sortRows(f, sort.col, sort.dir) : f }, [rows, query, sort])
  const pages = Math.max(1, Math.ceil(view.length / PAGE))
  const cur = Math.min(page, pages - 1)
  const slice = view.slice(cur * PAGE, cur * PAGE + PAGE)
  const st = useMemo(() => (stats ? columnStats(head, rows) : []), [stats, head, rows])
  const toggle = (col: number) => { setPage(0); setSort((s) => (s?.col === col ? (s.dir === 'asc' ? { col, dir: 'desc' } : null) : { col, dir: 'asc' })) }
  return (
    <div className="fv-grid">
      <div className="fv-tools">
        <label className="fv-search"><Search size={14} aria-hidden="true" /><input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0) }} placeholder={t('Search rows')} aria-label={t('Search rows')} /></label>
        <span className="mono fv-count">{(total ?? rows.length).toLocaleString('en-US')} {t('rows')} · {head.length} {t('columns')}{query && ` · ${view.length.toLocaleString('en-US')} ${t('match')}`}</span>
        <button type="button" className="linkbtn" onClick={() => setStats((v) => !v)} aria-pressed={stats}><BarChart3 size={14} /> {t('Statistics')}</button>
      </div>
      {note && <p className="fv-note fv-note--sm">{note}</p>}
      {stats && (
        <div className="fv-table-wrap fv-stats">
          <table className="fv-table"><thead><tr><th>{t('Column')}</th><th>{t('Type')}</th><th>{t('Empty')}</th><th>{t('Distinct')}</th><th>Min</th><th>Max</th><th>{t('Mean')}</th></tr></thead>
            <tbody>{st.map((c, i) => <tr key={i}><td dir="auto">{c.name}</td><td>{c.kind === 'number' ? t('number') : c.kind === 'text' ? t('text') : t('empty')}</td><td>{c.empty}</td><td>{c.distinct}</td><td>{fmtNum(c.min)}</td><td>{fmtNum(c.max)}</td><td>{fmtNum(c.mean)}</td></tr>)}</tbody></table>
        </div>
      )}
      <div className="fv-table-wrap" tabIndex={0}>
        <table className="fv-table">
          <thead><tr><th className="fv-rn">#</th>{head.map((h, i) => (
            <th key={i} dir="auto" aria-sort={sort?.col === i ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
              <button type="button" onClick={() => toggle(i)}>{h || `${t('column')} ${i + 1}`}{sort?.col === i && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>
            </th>))}</tr></thead>
          <tbody>{slice.map((r, i) => <tr key={cur * PAGE + i}><td className="fv-rn">{cur * PAGE + i + 1}</td>{head.map((_, c) => <td key={c} dir="auto">{r[c] ?? ''}</td>)}</tr>)}</tbody>
        </table>
        {view.length === 0 && <p className="fv-note">{t('No rows match.')}</p>}
      </div>
      {pages > 1 && (
        <div className="fv-pager">
          <button type="button" className="icon-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label={t('Previous page')}><ChevronLeft size={15} /></button>
          <span className="mono">{cur + 1} / {pages}</span>
          <button type="button" className="icon-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label={t('Next page')}><ChevronRight size={15} /></button>
        </div>
      )}
    </div>
  )
}

export function TableView({ text, delimiter, truncated }: { text: string; delimiter?: string; truncated?: boolean }) {
  const { t } = useI18n()
  const parsed = useMemo(() => {
    const rows = parseDelimited(text, delimiter ?? detectDelimiter(text), 100_000)
    return { head: rows[0] ?? [], rows: rows.slice(1), capped: rows.length >= 100_000 }
  }, [text, delimiter])
  if (!parsed.head.length) return <p className="fv-note">{t('This file has no rows yet.')}</p>
  return <GridTable head={parsed.head} rows={parsed.rows} note={parsed.capped ? t('Only the first 100,000 rows are loaded.') : truncated ? t('Shortened for display') : undefined} />
}

export function SheetsView({ sheets }: { sheets: Sheet[] }) {
  const { t } = useI18n()
  const [active, setActive] = useState(0)
  const s = sheets[Math.min(active, sheets.length - 1)]
  if (!s) return <p className="fv-note">{t('This workbook has no sheets.')}</p>
  return (
    <div>
      {sheets.length > 1 && <div className="fv-tabs" role="tablist">{sheets.map((x, i) => <button key={i} type="button" role="tab" aria-selected={i === active} className={i === active ? 'is-on' : ''} onClick={() => setActive(i)}>{x.name}</button>)}</div>}
      <GridTable key={active} head={(s.rows[0] ?? []).map((h) => h ?? '')} rows={s.rows.slice(1)} />
    </div>
  )
}

/* ───────────── JSON ───────────── */
const SHOW = 100
function Node({ k, v, depth }: { k?: string; v: unknown; depth: number }) {
  const [limit, setLimit] = useState(SHOW)
  const key = k !== undefined ? <span className="jv-k" dir="auto">{k}: </span> : null
  if (v === null || typeof v !== 'object') {
    const cls = typeof v === 'string' ? 'jv-s' : typeof v === 'number' ? 'jv-n' : 'jv-b'
    const shown = typeof v === 'string' ? JSON.stringify(v.length > 400 ? `${v.slice(0, 400)}…` : v) : String(v)
    return <div className="jv-row">{key}<span className={cls} dir="auto">{shown}</span></div>
  }
  const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v)
  const open = depth < 1
  return (
    <details className="jv" open={open}>
      <summary>{key}<span className="jv-b">{Array.isArray(v) ? `[ ${entries.length} ]` : `{ ${entries.length} }`}</span></summary>
      <div className="jv-kids">
        {entries.slice(0, limit).map(([kk, vv]) => <Node key={kk} k={kk} v={vv} depth={depth + 1} />)}
        {entries.length > limit && <button type="button" className="fv-more" onClick={() => setLimit((n) => n + SHOW)}>+ {entries.length - limit}</button>}
      </div>
    </details>
  )
}

export function JsonView({ text, lines }: { text: string; lines?: boolean }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<'tree' | 'raw'>('tree')
  const parsed = useMemo(() => {
    if (lines) { const r = parseJsonLines(text); return { value: r.rows as unknown, error: false, note: r.bad ? t('{n} lines are not valid JSON.', { n: r.bad }) : r.total > r.rows.length + r.bad ? t('Showing the first {n} records.', { n: r.rows.length }) : '' } }
    try { return { value: JSON.parse(text) as unknown, error: false, note: '' } } catch { return { value: null as unknown, error: true, note: '' } }
  }, [text, lines, t])
  const pretty = useMemo(() => { if (parsed.error) return text; try { return JSON.stringify(parsed.value, null, 2) } catch { return text } }, [parsed, text])
  const html = useMemo(() => (mode === 'raw' || parsed.error ? highlightCode(pretty.slice(0, MAX_HIGHLIGHT_CHARS), 'javascript') : ''), [mode, parsed.error, pretty])
  return (
    <div className="jv-wrap">
      <div className="fv-tools">
        <div className="seg seg--sm" role="radiogroup" aria-label={t('View')}>
          <button type="button" role="radio" aria-checked={mode === 'tree'} className={mode === 'tree' ? 'is-on' : ''} onClick={() => setMode('tree')}>{t('Tree')}</button>
          <button type="button" role="radio" aria-checked={mode === 'raw'} className={mode === 'raw' ? 'is-on' : ''} onClick={() => setMode('raw')}>{t('Formatted')}</button>
        </div>
        {parsed.error && <span className="fv-warn">{t('Not valid JSON: shown as text.')}</span>}
        {parsed.note && <span className="fv-note fv-note--sm">{parsed.note}</span>}
      </div>
      {mode === 'tree' && !parsed.error
        ? <div className="jv-tree" dir="ltr"><Node v={parsed.value} depth={0} /></div>
        : <pre className="fv-code__src fv-json" dir="ltr"><code dangerouslySetInnerHTML={{ __html: html }} /></pre>}
    </div>
  )
}
