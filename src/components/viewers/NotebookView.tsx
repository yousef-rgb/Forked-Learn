import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Check, Pencil, SquareTerminal } from 'lucide-react'
import { useI18n } from '../../i18n'
import { Markdown } from '../bot/Markdown'
import { highlightCode } from '../../utils/highlight'
import { parseNotebook, setCellSource, type NbCell, type NbOutput } from '../../utils/notebook'

/**
 * Notebook viewer: markdown cells rendered, code cells highlighted, outputs shown the way Jupyter shows them
 * (text, tables, images, errors). Notebooks are only DISPLAYED. Nothing runs here; "Open in Code Lab" just loads a cell's code into the
 * editor, where the user decides whether to run it.
 */
const PAGE = 60

function Output({ o }: { o: NbOutput }) {
  switch (o.kind) {
    case 'error': return <div className="nb-out nb-out--err" role="alert"><b><AlertTriangle size={13} /> {o.name}</b>{o.text && <pre>{o.text}</pre>}</div>
    case 'image': return <div className="nb-out nb-out--img"><img src={o.src} alt="" /></div>
    case 'table': return (
      <div className="nb-out nb-out--table"><div className="fv-table-wrap"><table className="fv-table"><thead><tr>{o.head.map((h, i) => <th key={i} dir="auto">{h}</th>)}</tr></thead><tbody>{o.rows.map((r, i) => <tr key={i}>{o.head.map((_, c) => <td key={c} dir="auto">{r[c] ?? ''}</td>)}</tr>)}</tbody></table></div></div>
    )
    case 'json': return <div className="nb-out"><pre>{o.text}</pre></div>
    default: return <div className={`nb-out ${o.stream === 'stderr' ? 'nb-out--stderr' : ''}`}><pre dir="auto">{o.text.length > 20000 ? `${o.text.slice(0, 20000)}\n…` : o.text}</pre></div>
  }
}

function Cell({ cell, language, onEdit, editing, onToggle }: { cell: NbCell; language: string; onEdit?: (src: string) => void; editing: boolean; onToggle: () => void }) {
  const { t } = useI18n()
  const nav = useNavigate()
  const [copied, setCopied] = useState(false)
  const html = useMemo(() => (cell.type === 'code' && !editing ? highlightCode(cell.source, language === 'python' ? 'python' : language) : ''), [cell, language, editing])
  const copy = async () => { try { await navigator.clipboard.writeText(cell.source); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { /* blocked */ } }
  const label = cell.type === 'code' ? `In [${cell.executionCount ?? ' '}]:` : cell.type === 'markdown' ? 'Markdown' : 'Raw'
  return (
    <section id={`nb-cell-${cell.index}`} className={`nb-cell nb-cell--${cell.type}`} aria-label={`${t('Cell')} ${cell.index + 1}`}>
      <header className="nb-cell__bar">
        <span className="nb-cell__tag mono">{label}</span>
        {cell.type === 'code' && <span className={`nb-cell__state ${cell.executionCount === null ? 'is-idle' : 'is-done'}`}>{cell.executionCount === null ? t('Not run') : t('Run')}</span>}
        <span className="nb-cell__tools">
          {cell.type === 'code' && language === 'python' && <button type="button" className="linkbtn" onClick={() => nav('/app/code', { state: { code: cell.source, lang: 'python', run: false } })}><SquareTerminal size={13} /> {t('Open in Code Lab')}</button>}
          <button type="button" className="linkbtn" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? t('Copied') : t('Copy cell')}</button>
          {onEdit && <button type="button" className="linkbtn" onClick={onToggle} aria-pressed={editing}><Pencil size={13} /> {editing ? t('Done') : t('Edit')}</button>}
        </span>
      </header>
      {editing && onEdit
        ? <textarea className="fv-edit fv-edit--cell" dir="ltr" spellCheck={false} value={cell.source} onChange={(e) => onEdit(e.target.value)} rows={Math.min(24, Math.max(3, cell.source.split('\n').length + 1))} aria-label={`${t('Edit')} ${t('Cell')} ${cell.index + 1}`} />
        : cell.type === 'markdown' ? <div className="nb-cell__md fv-doc"><Markdown text={cell.source} /></div>
        : <pre className="nb-cell__src" dir="ltr"><code dangerouslySetInnerHTML={{ __html: html || (cell.type === 'raw' ? '' : '&nbsp;') }} />{cell.type === 'raw' && cell.source}</pre>}
      {cell.outputs.length > 0 && <div className="nb-cell__outs" aria-label={t('Output')}>{cell.outputs.map((o, i) => <Output key={i} o={o} />)}</div>}
    </section>
  )
}

export function NotebookView({ raw, onChange }: { raw: string; onChange?: (raw: string) => void }) {
  const { t } = useI18n()
  const nb = useMemo(() => parseNotebook(raw), [raw])
  const [shown, setShown] = useState(PAGE)
  const [editing, setEditing] = useState<number | null>(null)
  const top = useRef<HTMLDivElement>(null)
  const go = (i: number) => {
    if (i >= shown) setShown(Math.ceil((i + 1) / PAGE) * PAGE)
    window.setTimeout(() => document.getElementById(`nb-cell-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30)
  }
  if (nb.error) return <p className="fv-note"><AlertTriangle size={15} /> {t(nb.error)}</p>
  const code = nb.cells.filter((c) => c.type === 'code').length
  return (
    <div className="nb" ref={top}>
      <div className="nb-bar">
        <span className="nb-bar__meta">
          <b>{nb.cells.length}</b> {t('cells')} · <b>{code}</b> {t('code')}{nb.kernel && <> · {nb.kernel}</>}{nb.nbformat && <> · nbformat {nb.nbformat}</>}
        </span>
        <span className="nb-bar__nav">
          <label className="sr-only" htmlFor="nb-jump">{t('Go to cell')}</label>
          <select id="nb-jump" defaultValue="" onChange={(e) => { if (e.target.value !== '') go(Number(e.target.value)) }}>
            <option value="" disabled>{t('Go to cell…')}</option>
            {nb.cells.slice(0, 500).map((c) => <option key={c.index} value={c.index}>{c.index + 1} · {c.type} · {c.source.split('\n')[0].slice(0, 40)}</option>)}
          </select>
          <button type="button" className="icon-btn" onClick={() => top.current?.scrollIntoView({ block: 'nearest' })} aria-label={t('Top')}><ChevronUp size={15} /></button>
          <button type="button" className="icon-btn" onClick={() => go(nb.cells.length - 1)} aria-label={t('Last cell')}><ChevronDown size={15} /></button>
        </span>
      </div>
      <p className="fv-note fv-note--sm">{t('Notebooks are shown, not executed.')}</p>
      {nb.cells.slice(0, shown).map((c) => (
        <Cell key={c.index} cell={c} language={nb.language} editing={editing === c.index}
          onToggle={() => setEditing(editing === c.index ? null : c.index)}
          onEdit={onChange ? (src) => { try { onChange(setCellSource(raw, c.index, src)) } catch { /* keep the old text */ } } : undefined} />
      ))}
      {nb.cells.length > shown && <button type="button" className="fv-more" onClick={() => setShown((n) => n + PAGE)}>{t('Show more cells ({n} left)', { n: nb.cells.length - shown })}</button>}
    </div>
  )
}
