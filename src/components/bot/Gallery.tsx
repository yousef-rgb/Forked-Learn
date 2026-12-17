import { useCallback, useEffect, useState } from 'react'
import { Download, Link2, MessageSquare, RefreshCw, Share2 } from 'lucide-react'
import { listGallery, type GalleryItem } from '../../services/chatStore'
import { finalBlob, useComposed } from '../../services/composeImage'
import { readOverlay, type Overlay } from '../../services/studio'
import { canShareFiles, extOf, saveBlob, shareImage } from '../../services/share'
import { Button, Modal } from '../ui'
import { useI18n } from '../../i18n'

interface Props {
  userId: string; onClose: () => void
  onOpen: (convId: string) => void
  onRecreate: (convId: string, msgId: string) => void
  onLink: (convId: string, msgId: string, g: { fileId?: string; overlay?: Overlay }, url: string) => void
}

function Tile({ item, onOpen, onRecreate, onLink }: { item: GalleryItem } & Pick<Props, 'onOpen' | 'onRecreate' | 'onLink'>) {
  const { t, locale } = useI18n()
  const overlay = readOverlay(item.gen.overlay)
  const url = useComposed(item.url, overlay)
  const prompt = String(item.gen.enhanced ?? item.gen.prompt ?? '')
  const fileId = typeof item.gen.fileId === 'string' ? item.gen.fileId : undefined
  const act = async (share: boolean) => {
    try {
      const blob = await finalBlob(item.url, overlay)
      const name = `forked-ai-${item.at}.${extOf(blob.type)}`
      if (!share || !(await shareImage(blob, name))) saveBlob(blob, name)
    } catch { window.open(item.url, '_blank', 'noopener,noreferrer') }
  }
  return (
    <li className="gallery__item">
      <img src={url} alt={prompt} loading="lazy" decoding="async" />
      <p dir="auto" className="imgcard__prompt" title={prompt}>{prompt}</p>
      <time className="mono muted">{new Date(item.at).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}</time>
      <div className="gallery__actions">
        <button type="button" className="icon-btn" onClick={() => onRecreate(item.conversationId, item.id)} aria-label={t('Regenerate')} title={t('Regenerate')}><RefreshCw size={16} /></button>
        <button type="button" className="icon-btn" onClick={() => void act(false)} aria-label={t('Download')} title={t('Download')}><Download size={16} /></button>
        {canShareFiles() && <button type="button" className="icon-btn" onClick={() => void act(true)} aria-label={t('Share')} title={t('Share')}><Share2 size={16} /></button>}
        {fileId && <button type="button" className="icon-btn" onClick={() => onLink(item.conversationId, item.id, { fileId, overlay }, item.url)} aria-label={t('Copy link')} title={t('Copy link')}><Link2 size={16} /></button>}
        <button type="button" className="icon-btn" onClick={() => onOpen(item.conversationId)} aria-label={t('Open conversation')} title={t('Open conversation')}><MessageSquare size={16} /></button>
      </div>
    </li>
  )
}

/** "My images": every picture from every conversation. */
export function Gallery({ userId, onClose, ...actions }: Props) {
  const { t } = useI18n()
  const [items, setItems] = useState<GalleryItem[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [more, setMore] = useState(false)
  const [offset, setOffset] = useState(0)
  const load = useCallback(async (from: number) => {
    setState('loading')
    try {
      const page = await listGallery(userId, from)
      setItems((l) => (from ? [...l, ...page.items.filter((i) => !l.some((x) => x.id === i.id))] : page.items))
      setMore(page.more); setOffset(from); setState('ready')
    } catch (e) { console.warn('[Forked] gallery failed:', e); setState('failed') }
  }, [userId])
  useEffect(() => { void load(0) }, [load])
  return (
    <Modal open onClose={onClose} title={t('My images')} wide>
      {state === 'ready' && !items.length && !more && <p className="muted">{t('No images yet. Ask Forked AI to create one.')}</p>}
      <ul className="gallery">{items.map((i) => <Tile key={i.id} item={i} {...actions} />)}</ul>
      {state === 'loading' && <div role="status" className="row"><span className="spinner" aria-hidden="true" /> <span className="muted">{t('Loading…')}</span></div>}
      {state === 'failed' && <div className="row"><span className="muted">{t('Could not load your images')}</span><Button size="sm" onClick={() => void load(items.length ? offset : 0)}>{t('Try again')}</Button></div>}
      {state === 'ready' && more && <Button onClick={() => void load(offset + 24)}>{t('Show more')}</Button>}
    </Modal>
  )
}
