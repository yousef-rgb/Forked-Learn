import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Columns2, Copy, Download, Link2, Pencil, RefreshCw, Share2, Trash2, TriangleAlert, Type, Wand2 } from 'lucide-react'
import { finalBlob, useComposed } from '../../services/composeImage'
import type { Overlay } from '../../services/studio'
import { canShareFiles, extOf, saveBlob, shareImage } from '../../services/share'
import { Compare, TextEditor } from './ImageTools'
import type { Gen } from '../../store/useBot'
import { GenLoader } from './GenLoader'
import { useI18n } from '../../i18n'

interface Props {
  gen: Gen; at: number
  onCancel: () => void; onRegenerate: () => void; onEdit: () => void; onDelete: () => void; onCopy: (t: string) => void
  onOverlay: (o: Overlay | undefined) => void
  sourceUrl: (g: Gen) => Promise<string | null>
  onLink: (g: Gen, url: string) => void
}

export function ImageCard({ gen, at, onCancel, onRegenerate, onEdit, onDelete, onCopy, onOverlay, sourceUrl, onLink }: Props) {
  const { t, locale } = useI18n()
  const shown = gen.enhanced ?? gen.prompt
  const [writing, setWriting] = useState(false)
  const navigate = useNavigate()
  const [before, setBefore] = useState<string | null>(null)
  const picture = useComposed(gen.status === 'done' ? gen.url : undefined, gen.overlay)
  const out = async (share: boolean) => {
    try {
      const blob = await finalBlob(gen.url!, gen.overlay)
      const name = `forked-ai-${at}.${extOf(blob.type || gen.mime || '')}`
      if (!share || !(await shareImage(blob, name))) saveBlob(blob, name)
    } catch { window.open(gen.url, '_blank', 'noopener,noreferrer') } // cross-origin without CORS: let the browser handle it
  }
  const time = new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return (
    <figure className="imgcard">
      {gen.status === 'loading' && <GenLoader width={gen.width} height={gen.height} onCancel={onCancel} />}
      {gen.status === 'done' && gen.url && <img src={picture} alt={shown} width={gen.width} height={gen.height} className="imgcard__img" loading="lazy" decoding="async" />}
      {(gen.status === 'error' || gen.status === 'cancelled') && (
        <div className="imgcard__fail" role="alert">
          <TriangleAlert size={22} />
          <strong>{gen.status === 'cancelled' ? t('Generation cancelled') : t('Could not create the image')}</strong>
          {gen.error && <span className="muted">{t(gen.error)}</span>}
        </div>
      )}
      <figcaption className="imgcard__cap">
        <p className="imgcard__prompt" dir="auto" title={shown}>{shown}</p>
        <div className="imgcard__row">
          <span className="chip chip--soft">{gen.kind === 'edit' ? t('Edit') : t('Image')} · {gen.width}×{gen.height}</span>
          <time className="mono muted" style={{ fontSize: '0.72rem' }}>{time}</time>
        </div>
        {gen.status !== 'loading' && (
          <div className="imgcard__actions">
            {gen.status === 'done' && gen.url && <button type="button" className="btn btn--ghost btn--sm" onClick={() => void out(false)}><Download size={14} /> {t('Download')}</button>}
            {gen.status === 'done' && gen.url && canShareFiles() && <button type="button" className="btn btn--ghost btn--sm" onClick={() => void out(true)}><Share2 size={14} /> {t('Share')}</button>}
            {gen.status === 'done' && gen.fileId && <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLink(gen, gen.url!)}><Link2 size={14} /> {t('Copy link')}</button>}
            {gen.status === 'done' && gen.url && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setWriting(true)}><Type size={14} /> {t('Write on image')}</button>}
            {gen.status === 'done' && gen.url && <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/app/studio', { state: { src: gen.url, overlay: gen.overlay } })}><Wand2 size={14} /> {t('Open in studio')}</button>}
            {gen.status === 'done' && gen.kind === 'edit' && (gen.refs.length > 0 || !!gen.sources?.length) && <button type="button" className="btn btn--ghost btn--sm" onClick={() => void sourceUrl(gen).then(setBefore)}><Columns2 size={14} /> {t('Before and after')}</button>}
            <button type="button" className="btn btn--ghost btn--sm" onClick={onRegenerate}><RefreshCw size={14} /> {t('Regenerate')}</button>
            {gen.status === 'done' && <button type="button" className="btn btn--ghost btn--sm" onClick={onEdit}><Pencil size={14} /> {t('Edit')}</button>}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCopy(shown)}><Copy size={14} /> {t('Copy prompt')}</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={onDelete} aria-label={t('Remove image from chat')}><Trash2 size={14} /></button>
          </div>
        )}
      </figcaption>
      {writing && gen.url && <TextEditor url={gen.url} value={gen.overlay} onSave={onOverlay} onClose={() => setWriting(false)} />}
      {before && picture && <Compare before={before} after={picture} onClose={() => setBefore(null)} />}
    </figure>
  )
}
