import { useMemo, useState } from 'react'
import { Download, Eye, FileCode2, Package, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import { humanSize } from '../../services/fileReader'
import type { ChatFile } from '../../services/chatStore'
import { BuildStatus } from './BuildStatus'
import { useProjects } from './projectContext'

interface Props { files: ChatFile[]; onDownload: (f: ChatFile) => void; onView: (f: ChatFile) => void; onClose: () => void }
type Filter = 'all' | 'image' | 'code'

/** Every file of this conversation in one place — uploaded or created by the AI — so nothing has to be found by scrolling the chat. */
export function FilesPanel({ files, onDownload, onView, onClose }: Props) {
  const { t } = useI18n()
  const ctx = useProjects()
  // projects of this conversation that are planned or being built: their progress (and Stop / Continue) in one place
  const projects = (ctx?.projects ?? []).filter((p) => p.project.plan.length > 0 || !!ctx?.build?.(p.msgId))
  const [filter, setFilter] = useState<Filter>('all')
  const shown = useMemo(() => files.filter((f) => filter === 'all' || f.kind === filter).sort((a, b) => b.createdAt - a.createdAt), [files, filter])
  return (
    <aside className="fpanel" aria-label={t('Files in this conversation')}>
      <div className="fpanel__head">
        <strong>{t('Files')} <span className="muted mono">({files.length})</span></strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><X size={16} /></button>
      </div>
      <div className="seg seg--sm" role="radiogroup" aria-label={t('Filter files')}>
        {(['all', 'image', 'code'] as Filter[]).map((f) => <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? 'is-on' : ''} onClick={() => setFilter(f)}>{f === 'all' ? t('All') : f === 'image' ? t('Images') : t('Code')}</button>)}
      </div>
      {projects.length > 0 && (
        <section className="fpanel__projects" aria-label={t('Projects')}>
          <h3 className="fpanel__h">{t('Projects')}</h3>
          <ul className="fpanel__plist">
            {projects.map((p) => (
              <li key={p.key} className="fpanel__proj">
                <b dir="auto" className="fpanel__pname"><Package size={14} aria-hidden="true" /> <span>{p.name}</span></b>
                <BuildStatus project={p.project} msgId={p.msgId} live={false} compact />
              </li>
            ))}
          </ul>
        </section>
      )}
      {shown.length === 0 ? <p className="fpanel__empty muted">{t('No files yet. Attach something, or ask for an image or some code.')}</p> : (
        <ul className="fpanel__list">
          {shown.map((f) => (
            <li key={f.id} className="fpanel__item">
              {f.kind === 'image' && f.url ? <img src={f.url} alt="" loading="lazy" /> : <span className="fpanel__ic" aria-hidden="true"><FileCode2 size={20} /></span>}
              <span className="fpanel__t">
                <b dir="ltr" title={f.name}>{f.name}</b>
                <small>{f.origin === 'upload' ? t('Uploaded') : t('Created by AI')} · {humanSize(f.size)}{f.lines ? ` · ${f.lines} ${t('lines')}` : ''}</small>
              </span>
              <button type="button" className="icon-btn" onClick={() => onView(f)} aria-label={t('Open {name}', { name: f.name })} title={t('Open')}><Eye size={16} /></button>
              <button type="button" className="icon-btn" onClick={() => onDownload(f)} aria-label={t('Download {name}', { name: f.name })} title={t('Download')}><Download size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
