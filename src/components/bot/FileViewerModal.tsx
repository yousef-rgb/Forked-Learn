import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import { humanSize } from '../../services/fileReader'
import { signedUrl, type ChatFile } from '../../services/chatStore'
import { describeFile } from '../../utils/fileTypes'
import { FileViewer, type ViewerFile } from '../viewers/FileViewer'

/** Opens a file of the conversation (an upload or something the AI created) in the unified viewer. */
const MAX_VIEW_BYTES = 50 * 1024 * 1024

export function FileViewerModal({ file, userId, convId, onDownload, onClose }: { file: ChatFile; userId: string | null; convId: string; onDownload: (f: ChatFile) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [state, setState] = useState<{ view?: ViewerFile; error?: string }>({})
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const info = describeFile(file.name, file.mime)
        if (file.size > MAX_VIEW_BYTES) throw new Error('large')
        if (file.kind === 'image' && file.url && info.preview === 'image' && !/\.svg$/i.test(file.name)) { setState({ view: { name: file.name, url: file.url } }); return }
        if (!userId) throw new Error('auth')
        const url = await signedUrl(userId, convId, file.id)
        const res = await fetch(url)
        if (!res.ok) throw new Error('fetch')
        const buf = new Uint8Array(await res.arrayBuffer())
        const view: ViewerFile = info.text ? { name: file.name, text: new TextDecoder().decode(buf.length > 6_000_000 ? buf.subarray(0, 6_000_000) : buf), truncated: buf.length > 6_000_000 } : { name: file.name, bytes: buf }
        if (alive) setState({ view })
      } catch (e) { if (alive) setState({ error: e instanceof Error && e.message === 'large' ? 'This file is too large to preview. Download it instead.' : 'The file could not be opened. Try again, or download it.' }) }
    })()
    return () => { alive = false }
  }, [file, userId, convId])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <div className="fvm" role="dialog" aria-modal="true" aria-label={file.name} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="fvm__box">
        <header className="fvm__head">
          <span className="fvm__t"><b dir="ltr" title={file.name}>{file.name}</b><small>{humanSize(file.size)}</small></span>
          <button type="button" className="linkbtn md-fence__btn" onClick={() => onDownload(file)}><Download size={14} /> <span>{t('Download')}</span></button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><X size={17} /></button>
        </header>
        <div className="fvm__body">
          {state.view ? <FileViewer file={state.view} tall /> : state.error ? <p className="fv-note">{t(state.error)}</p> : <p className="fv-note"><span className="spinner" aria-hidden="true" /> {t('Loading…')}</p>}
        </div>
      </div>
    </div>
  )
}
