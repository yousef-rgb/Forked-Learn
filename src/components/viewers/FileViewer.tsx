import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight, Code2, Copy, ExternalLink, Eye, FileWarning, Pencil, SquareTerminal, ZoomIn, ZoomOut } from 'lucide-react'
import { useI18n } from '../../i18n'
import { Markdown } from '../bot/Markdown'
import { describeFile, type Preview } from '../../utils/fileTypes'
import { highlightCode } from '../../utils/highlight'
import { readDocx, readPptx, readXlsx, parseSheetSpec, parseSlides, type Sheet, type Slide } from '../../utils/office'
import { lineCount } from '../../utils/codeFiles'
import { NotebookView } from './NotebookView'
import { JsonView, SheetsView, TableView } from './DataViews'
import { SecurityView, sniffSecurity } from './SecurityView'
import { SlidesView } from './SlidesView'

/**
 * The one viewer for every file the app can show: uploads, files the AI created and project files all go through it.
 * It looks at the file name (utils/fileTypes) and picks the right view. Nothing here ever runs a file; HTML and SVG are only
 * shown inside sandboxed frames or <img> tags, and everything else is rendered as React text.
 */
export interface ViewerFile {
  name: string
  /** Text content (source, or the AI-written source of a sheet / slides / document). */
  text?: string
  /** Binary content (an uploaded PDF, workbook, capture…). */
  bytes?: Uint8Array
  /** Blob / object URL for media. */
  url?: string
  truncated?: boolean
}
interface Props { file: ViewerFile; onChange?: (text: string) => void; tall?: boolean }

const EDITABLE: Preview[] = ['code', 'markdown', 'html', 'json', 'table', 'sheet', 'slides', 'doc', 'security']
const RUNNABLE: Record<string, 'python' | 'javascript'> = { py: 'python', js: 'javascript', mjs: 'javascript' }

/** Object URL for media that arrives as bytes or text; revoked when the file changes. */
export function useBlobUrl(data: BlobPart | undefined, type: string, direct?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(direct)
  useEffect(() => {
    if (direct) { setUrl(direct); return }
    if (data === undefined) { setUrl(undefined); return }
    const u = URL.createObjectURL(new Blob([data], { type }))
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [data, type, direct])
  return url
}

/** Source with a line-number gutter. Shows the first lines and lets the reader load more, so a huge file never floods the DOM. */
export function CodeView({ text, language, chunk = 1500 }: { text: string; language: string; chunk?: number }) {
  const { t } = useI18n()
  const [shown, setShown] = useState(chunk)
  const lines = useMemo(() => text.replace(/\n$/, '').split('\n'), [text])
  const visible = useMemo(() => lines.slice(0, shown).join('\n'), [lines, shown])
  const html = useMemo(() => highlightCode(visible, language), [visible, language])
  const nums = useMemo(() => Array.from({ length: Math.min(lines.length, shown) }, (_, i) => i + 1).join('\n'), [lines.length, shown])
  return (
    <div className="fv-code" dir="ltr">
      <div className="fv-code__scroll">
        <pre className="fv-code__gutter" aria-hidden="true">{nums}</pre>
        <pre className="fv-code__src"><code dangerouslySetInnerHTML={{ __html: html || '&nbsp;' }} /></pre>
      </div>
      {lines.length > shown && <button type="button" className="fv-more" onClick={() => setShown((n) => n + chunk * 2)}>{t('Show more lines ({n} left)', { n: lines.length - shown })}</button>}
    </div>
  )
}

function ImageView({ file }: { file: ViewerFile }) {
  const { t } = useI18n()
  const isSvg = /\.svg$/i.test(file.name)
  const url = useBlobUrl(file.url ? undefined : (file.bytes as BlobPart | undefined) ?? file.text, isSvg ? 'image/svg+xml' : describeFile(file.name).mime, file.url)
  const [zoom, setZoom] = useState(1)
  if (!url) return <p className="fv-note">{t('Nothing to show.')}</p>
  return (
    <div className="fv-media">
      <div className="fv-tools">
        <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))} aria-label={t('Zoom out')}><ZoomOut size={15} /></button>
        <span className="mono">{Math.round(zoom * 100)}%</span>
        <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.min(6, z * 1.25))} aria-label={t('Zoom in')}><ZoomIn size={15} /></button>
        <button type="button" className="linkbtn" onClick={() => setZoom(1)}>{t('Fit')}</button>
      </div>
      {/* an <img> never runs scripts, even for SVG */}
      <div className="fv-media__stage"><img src={url} alt={file.name} style={zoom === 1 ? undefined : { width: `${zoom * 100}%`, maxWidth: 'none' }} /></div>
    </div>
  )
}

function MediaView({ file, kind }: { file: ViewerFile; kind: 'audio' | 'video' }) {
  const { t } = useI18n()
  const url = useBlobUrl(file.url ? undefined : (file.bytes as BlobPart | undefined), describeFile(file.name).mime, file.url)
  if (!url) return <p className="fv-note">{t('Nothing to show.')}</p>
  return kind === 'audio'
    ? <div className="fv-media"><audio controls src={url} preload="metadata" className="fv-audio" /></div>
    : <div className="fv-media"><video controls src={url} preload="metadata" playsInline className="fv-video" /></div>
}

function PdfView({ file }: { file: ViewerFile }) {
  const { t } = useI18n()
  const url = useBlobUrl(file.url ? undefined : (file.bytes as BlobPart | undefined), 'application/pdf', file.url)
  const [page, setPage] = useState(1)
  if (!url) return <p className="fv-note">{t('Nothing to show.')}</p>
  return (
    <div className="fv-pdf">
      <div className="fv-tools">
        <button type="button" className="icon-btn" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label={t('Previous page')}><ChevronLeft size={15} /></button>
        <label className="fv-page">{t('Page')} <input type="number" min={1} value={page} onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))} /></label>
        <button type="button" className="icon-btn" onClick={() => setPage((p) => p + 1)} aria-label={t('Next page')}><ChevronRight size={15} /></button>
        <a className="linkbtn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> {t('Open in new tab')}</a>
      </div>
      <iframe key={page} title={file.name} src={`${url}#page=${page}`} className="fv-pdf__frame" />
    </div>
  )
}

function OfficeView({ file, kind }: { file: ViewerFile; kind: 'sheet' | 'slides' | 'doc' }) {
  const { t } = useI18n()
  const [state, setState] = useState<{ sheets?: Sheet[]; slides?: Slide[]; doc?: string; error?: boolean }>({})
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        if (kind === 'sheet') setState({ sheets: file.bytes ? await readXlsx(file.bytes) : parseSheetSpec(file.text ?? '') })
        else if (kind === 'slides') setState({ slides: file.bytes ? await readPptx(file.bytes) : parseSlides(file.text ?? '') })
        else setState({ doc: file.bytes ? await readDocx(file.bytes) : file.text ?? '' })
      } catch { if (alive) setState({ error: true }) }
    })()
    return () => { alive = false }
  }, [file.bytes, file.text, kind])
  if (state.error) return <p className="fv-note"><FileWarning size={15} /> {t('This file could not be read. It may be damaged or password-protected.')}</p>
  if (state.sheets) return <SheetsView sheets={state.sheets} />
  if (state.slides) return <SlidesView slides={state.slides} />
  if (state.doc !== undefined) return <div className="fv-doc"><Markdown text={state.doc} /></div>
  return <p className="fv-note">{t('Loading…')}</p>
}

export function FileViewer({ file, onChange, tall = false }: Props) {
  const { t } = useI18n()
  const nav = useNavigate()
  const info = describeFile(file.name)
  const hasBinary = file.bytes !== undefined || file.url !== undefined
  // A text-only source of a binary format (the AI cannot write PDFs or pictures) is shown as plain text instead of a broken preview.
  let preview: Preview = info.preview
  if (!hasBinary && file.text !== undefined && ['pdf', 'audio', 'video', 'download'].includes(preview)) preview = 'code'
  if (!hasBinary && file.text !== undefined && preview === 'image' && !/\.svg$/i.test(file.name)) preview = 'code'
  const sniffed = preview === 'code' && file.text ? sniffSecurity(file.name, file.text) : null
  if (sniffed) preview = 'security'
  const text = file.text ?? ''
  const [mode, setMode] = useState<'view' | 'source' | 'edit'>('view')
  const [copied, setCopied] = useState(false)
  const editable = !!onChange && file.text !== undefined && (EDITABLE.includes(preview) || preview === 'notebook')
  const hasSource = file.text !== undefined && ['markdown', 'html', 'table', 'json', 'sheet', 'slides', 'doc', 'security'].includes(preview)
  const runnable = RUNNABLE[info.ext]
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { /* clipboard blocked */ } }
  const canCopy = file.text !== undefined

  const body = (() => {
    if (mode === 'edit' && onChange && preview !== 'notebook') return <textarea className="fv-edit" dir="ltr" spellCheck={false} value={text} onChange={(e) => onChange(e.target.value)} aria-label={t('Edit {name}', { name: file.name })} />
    if (mode === 'source' && file.text !== undefined && preview !== 'notebook') return <CodeView text={text} language={info.language === 'text' ? (preview === 'html' ? 'html' : preview === 'json' ? 'javascript' : 'text') : info.language} />
    switch (preview) {
      case 'notebook': return <NotebookView raw={text} onChange={mode === 'edit' ? onChange : undefined} />
      case 'markdown': return <div className="fv-doc"><Markdown text={text} /></div>
      case 'html': return (
        <div className="fv-html">
          <p className="fv-note fv-note--sm">{t('Preview with scripts, forms and network access turned off.')}</p>
          <iframe title={file.name} sandbox="" srcDoc={text} className="fv-html__frame" referrerPolicy="no-referrer" />
        </div>
      )
      case 'table': return <TableView text={text} delimiter={info.ext === 'tsv' ? '\t' : undefined} truncated={file.truncated} />
      case 'json': return <JsonView text={text} lines={info.ext !== 'json' && info.ext !== 'geojson'} />
      case 'sheet': case 'slides': case 'doc': return <OfficeView file={file} kind={preview} />
      case 'image': return <ImageView file={file} />
      case 'audio': case 'video': return <MediaView file={file} kind={preview} />
      case 'pdf': return <PdfView file={file} />
      case 'security': return <SecurityView name={file.name} text={file.text} bytes={file.bytes} kind={sniffed ?? undefined} />
      case 'download': return <p className="fv-note"><FileWarning size={15} /> {t('{label} files cannot be previewed here. Download the file to open it in the right app.', { label: info.label })}</p>
      default: return file.text !== undefined ? <CodeView text={text} language={info.language} /> : <p className="fv-note">{t('Nothing to show.')}</p>
    }
  })()

  return (
    <div className={`fv ${tall ? 'fv--tall' : ''}`}>
      <div className="fv-bar">
        <span className="fv-bar__meta"><b>{info.label}</b>{file.text !== undefined && preview !== 'notebook' && <small>{lineCount(text)} {t('lines')}</small>}{file.truncated && <small className="fv-warn">{t('Shortened for display')}</small>}</span>
        <span className="fv-bar__tools">
          {hasSource && mode !== 'edit' && <button type="button" className="linkbtn" onClick={() => setMode(mode === 'source' ? 'view' : 'source')}>{mode === 'source' ? <><Eye size={14} /> {t('Preview')}</> : <><Code2 size={14} /> {t('Source')}</>}</button>}
          {runnable && file.text !== undefined && <button type="button" className="linkbtn" onClick={() => nav('/app/code', { state: { code: text, lang: runnable, run: false } })}><SquareTerminal size={14} /> {t('Open in Code Lab')}</button>}
          {canCopy && <button type="button" className="linkbtn" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t('Copied') : t('Copy')}</button>}
          {editable && <button type="button" className="linkbtn" onClick={() => setMode(mode === 'edit' ? 'view' : 'edit')} aria-pressed={mode === 'edit'}><Pencil size={14} /> {mode === 'edit' ? t('Done') : t('Edit')}</button>}
        </span>
      </div>
      <div className="fv-body">{body}</div>
    </div>
  )
}
