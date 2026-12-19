import { useMemo, useState } from 'react'
import { Eye, Check, ChevronDown, ChevronRight, ChevronUp, Clock, Download, FileArchive, FileCode2, FileJson, FileSpreadsheet, FileText, Folder, FolderOpen, Image as ImageIcon, Package, Presentation, RotateCcw, TriangleAlert } from 'lucide-react'
import { useI18n } from '../../i18n'
import { humanSize } from '../../services/fileReader'
import { buildPlanTree, fileStatuses, projectSlug, type FileStatus, type Project, type ProjectFile, type TreeNode } from '../../utils/project'
import { exportBytes } from '../../utils/office'
import { createZip } from '../../utils/zip'
import { downloadBlob } from '../../utils/download'
import { describeFile, type Preview } from '../../utils/fileTypes'
import { FileViewer, CodeView } from '../viewers/FileViewer'
import { useProjects } from './projectContext'
import { BuildStatus } from './BuildStatus'
import { ProjectPreview, canPreview } from './ProjectPreview'

/**
 * A multi-file project the AI created, as a small workspace inside the chat: file tree, viewer / editor for the selected file,
 * download of one file or of the whole project as a ZIP. Nothing in a project is ever executed.
 */
const ICON: Partial<Record<Preview, typeof FileText>> = { code: FileCode2, notebook: FileCode2, json: FileJson, table: FileSpreadsheet, sheet: FileSpreadsheet, slides: Presentation, doc: FileText, markdown: FileText, image: ImageIcon, html: FileCode2, security: FileText, download: FileArchive }

const defaultFile = (files: ProjectFile[]) => files.find((f) => /^readme(\.|$)/i.test(f.path))?.path ?? files[0]?.path

function Tree({ nodes, depth, sel, onSel, closed, toggle, status }: { nodes: TreeNode[]; depth: number; sel?: string; onSel: (p: string) => void; closed: Set<string>; toggle: (p: string) => void; status: ReadonlyMap<string, FileStatus> }) {
  const { t } = useI18n()
  return (
    <ul className="pj-tree" role={depth === 0 ? 'tree' : 'group'}>
      {nodes.map((n) => {
        if (n.dir) {
          const open = !closed.has(n.path)
          return (
            <li key={n.path} role="treeitem" aria-expanded={open}>
              <button type="button" className="pj-node pj-node--dir" style={{ paddingInlineStart: 8 + depth * 14 }} onClick={() => toggle(n.path)}>
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{open ? <FolderOpen size={15} /> : <Folder size={15} />}<span dir="ltr">{n.name}</span>
              </button>
              {open && <Tree nodes={n.children} depth={depth + 1} sel={sel} onSel={onSel} closed={closed} toggle={toggle} status={status} />}
            </li>
          )
        }
        if (n.ghost || !n.file) { // planned, not generated yet: a dimmed, inert placeholder (not a button, not focusable, never selectable)
          const GhostIcon = ICON[describeFile(n.path).preview] ?? FileText
          return (
            <li key={n.path} role="treeitem" aria-disabled="true" aria-label={t('{name} (planned)', { name: n.path })}>
              <span className="pj-node pj-node--ghost" style={{ paddingInlineStart: 22 + depth * 14 }} title={t('Planned: not generated yet')}>
                <GhostIcon size={15} aria-hidden="true" /><span dir="ltr">{n.name}</span><Clock size={12} className="pj-st" aria-hidden="true" />
              </span>
            </li>
          )
        }
        const Icon = ICON[n.file.preview] ?? FileText
        const st = status.get(n.path)
        const cut = st === 'cut'
        const stateName = t(st === 'writing' ? 'Writing' : cut ? 'Cut off' : 'Done')
        return (
          <li key={n.path} role="treeitem" aria-selected={sel === n.path}>
            <button type="button" className={`pj-node ${sel === n.path ? 'is-on' : ''} ${cut ? 'pj-node--cut' : ''} ${st === 'writing' ? 'pj-node--writing' : ''}`} style={{ paddingInlineStart: 22 + depth * 14 }} onClick={() => onSel(n.path)} title={cut ? t('Incomplete: this file was cut off') : `${n.path} · ${stateName}`} aria-label={t('{name} ({state})', { name: n.path, state: stateName })}>
              {n.file.partial ? <span className="spinner pj-spin" aria-hidden="true" /> : cut ? <TriangleAlert size={15} className="pj-warn" aria-hidden="true" /> : <Icon size={15} />}<span dir="ltr">{n.name}</span>
              {st === 'done' && <Check size={13} className="pj-st pj-st--done" aria-hidden="true" />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function ProjectCard({ id, project, live }: { id: string; project: Project; live: boolean }) {
  const { t } = useI18n()
  const ctx = useProjects()
  const merged = ctx?.resolve(id) ?? project
  const edits = ctx?.edits[merged.key]
  const files = useMemo(() => merged.files.map((f): ProjectFile => {
    const e = edits?.[f.path]
    return e && e.base === f.content ? { ...f, content: e.text, size: new TextEncoder().encode(e.text).length } : f
  }), [merged, edits])
  const statuses = useMemo(() => fileStatuses(merged, live), [merged, live])
  const status = useMemo(() => new Map(statuses.map((s) => [s.path, s.status])), [statuses])
  const ghosts = useMemo(() => statuses.filter((s) => s.status === 'planned').map((s) => s.path), [statuses])
  const tree = useMemo(() => buildPlanTree(files, ghosts), [files, ghosts])
  const msgId = id.slice(0, id.lastIndexOf('#'))
  const build = ctx?.build?.(msgId)
  /** A build loop is running or paused between two rounds: the card is still being worked on even though nothing streams right now. */
  const working = live || (!!build && build.phase !== 'done')
  const [sel, setSel] = useState<string | undefined>()
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState(true)
  const [view, setView] = useState<'code' | 'preview'>('code')
  const previewable = canPreview(files)
  const selPath = sel && files.some((f) => f.path === sel) ? sel : live ? files.at(-1)?.path : defaultFile(files)
  const file = files.find((f) => f.path === selPath)
  const original = merged.files.find((f) => f.path === selPath)
  const fileCut = !!file && status.get(file.path) === 'cut'
  const edited = !!(file && original && file.content !== original.content)
  const total = files.reduce((n, f) => n + f.size, 0)
  const slug = projectSlug(merged.name)

  const downloadOne = (f: ProjectFile) => downloadBlob(new Blob([exportBytes(f.path, f.content) as BlobPart], { type: f.mime }), f.name)
  const downloadZip = () => downloadBlob(createZip(files.map((f) => ({ path: `${slug}/${f.path}`, data: exportBytes(f.path, f.content) }))), `${slug}.zip`)
  const toggle = (p: string) => setClosed((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n })
  const select = (p: string) => setSel(p)

  return (
    <section className={`pj ${working ? 'is-live' : ''}`} aria-label={t('Project {name}', { name: merged.name })}>
      <header className="pj-head">
        <span className="pj-head__ic" aria-hidden="true">{working ? <span className="spinner" /> : <Package size={18} />}</span>
        <span className="pj-head__t">
          <b dir="auto">{merged.name}</b>
          <small dir="auto">{working ? t('Building project… {n} files', { n: files.length }) : `${files.length} ${t('files')} · ${humanSize(total)}${merged.description ? ` · ${merged.description}` : ''}`}</small>
        </span>
        <span className="pj-head__tools">
          {previewable && <button type="button" className="linkbtn md-fence__btn" aria-pressed={view === 'preview'} onClick={() => setView((v) => (v === 'preview' ? 'code' : 'preview'))}>{view === 'preview' ? <FileCode2 size={14} /> : <Eye size={14} />} <span>{view === 'preview' ? t('Code') : t('Preview')}</span></button>}
          {!working && files.length > 0 && <button type="button" className="linkbtn md-fence__btn" onClick={downloadZip}><Download size={14} /> <span>{t('Download ZIP')}</span></button>}
          <button type="button" className="linkbtn md-fence__btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? t('Collapse project') : t('Expand project')}>{open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
        </span>
      </header>
      <BuildStatus project={merged} msgId={msgId} live={live} />
      {merged.open && !working && !(merged.plan.length > 0 || build) && (
        <p className="fv-note fv-note--sm pj-cut">
          {t('This answer was cut off before the project was finished.')}
          {ctx?.onContinue && <> <button type="button" className="linkbtn md-fence__btn" onClick={() => ctx.onContinue?.(merged.name, msgId)}><span>{t('Continue building')}</span></button></>}
        </p>
      )}
      {open && (files.length > 0 || ghosts.length > 0) && (
        <div className={`pj-body ${file ? '' : 'pj-body--tree'}`}>
          <nav className="pj-nav" aria-label={t('Project files')}><Tree nodes={tree} depth={0} sel={selPath} onSel={select} closed={closed} toggle={toggle} status={status} /></nav>
          {view === 'preview' && previewable && <div className="pj-main"><ProjectPreview files={files} busy={working} /></div>}
          {file && !(view === 'preview' && previewable) && (
            <div className="pj-main">
              <div className="pj-file">
                <span className="pj-file__path" dir="ltr" title={file.path}>{file.path}</span>
                <small>{humanSize(file.size)}</small>
                <span className="pj-file__tools">
                  {edited && ctx && original && <button type="button" className="linkbtn md-fence__btn" onClick={() => ctx.resetEdit(merged.key, file.path)}><RotateCcw size={13} /> <span>{t('Undo my edits')}</span></button>}
                  {!file.partial && <button type="button" className="linkbtn md-fence__btn" onClick={() => downloadOne(file)} aria-label={t('Download {name}', { name: file.name })}><Download size={14} /> <span>{t('Download')}</span></button>}
                </span>
              </div>
              {fileCut && <p className="fv-note fv-note--sm pj-cut"><TriangleAlert size={14} className="pj-warn" aria-hidden="true" /> {t('This file was cut off before it was finished.')}</p>}
              {file.related.length > 0 && <p className="pj-rel">{t('Related')}: {file.related.filter((r) => files.some((f) => f.path === r)).map((r) => <button key={r} type="button" className="pj-chip" onClick={() => select(r)} dir="ltr">{r}</button>)}</p>}
              {file.partial || live
                ? <div className="fv"><div className="fv-body"><CodeView text={file.content} language={file.language} /></div></div>
                : <FileViewer key={file.path} file={{ name: file.path, text: file.content, truncated: file.truncated }} onChange={ctx && original ? (txt) => ctx.setEdit(merged.key, file.path, original.content, txt) : undefined} />}
            </div>
          )}
        </div>
      )}
      {!live && files.length === 0 && ghosts.length === 0 && <p className="fv-note">{t('No files were found in this project.')}</p>}
    </section>
  )
}
