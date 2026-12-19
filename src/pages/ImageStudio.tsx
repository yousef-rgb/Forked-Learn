import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Scissors, FlipHorizontal2, FlipVertical2, Images, RotateCcw, RotateCw, SlidersHorizontal, ArrowDown, ArrowRight, ArrowUp, Circle, Copy, Download, FilePlus2, FolderOpen, Heart, ImagePlus, MessageSquare, Redo2, Save, Share2, Sparkles, Square, Star, Trash2, Type, Undo2, Upload, Wand2, X } from 'lucide-react'
import { StudioCanvas } from '../components/studio/StudioCanvas'
import { Seg, Slider, Swatches, TextControls } from '../components/studio/controls'
import { Button, Modal } from '../components/ui'
import { useAuth } from '../store/auth'
import { useToast } from '../store/toast'
import { useI18n } from '../i18n'
import { listGallery, newId, type GalleryItem } from '../services/chatStore'
import { EXPORT_EXT, exportDoc, type ExportFormat } from '../services/composeStudio'
import { BotError } from '../services/botApi'
import { generateImage, snapDimension, validateImageFile } from '../services/imageGen'
import { canShareFiles, saveBlob, shareImage } from '../services/share'
import { STYLES, styleDirective, readOverlay, type Overlay, type StyleId } from '../services/studio'
import { removeBackground, type RemoveStage } from '../services/removeBg'
import { baseBlob, deleteDesign, listDesigns, loadDesign, saveDesign, thumbBlob, type DesignItem, type SavedMeta } from '../services/studioStore'
import {
  EMOJI, LAYOUTS, LOOKS, NEUTRAL, SHAPES, SIZES, isAdjusted, addLayer, autoTitle, canRedo, canUndo, duplicateLayer, hasContent, layerFromOverlay, moveLayer, newDoc, newSticker, newText, record, redo, removeLayer,
  sizeFor, startHistory, undo, updateLayer, type Adjust, type Doc, type Layer, type ShapeKind, type StickerLayer, type TextLayer,
} from '../services/studioDoc'

type Tab = 'add' | 'layers' | 'edit' | 'background' | 'export'
const EXPORT_KEY = 'forked:studio:export'
interface ExportPrefs { format: ExportFormat; quality: number; scale: 1 | 2 }
const readExport = (): ExportPrefs => { try { const o = JSON.parse(localStorage.getItem(EXPORT_KEY) || '{}') as Partial<ExportPrefs>; return { format: o.format === 'jpeg' || o.format === 'webp' ? o.format : 'png', quality: typeof o.quality === 'number' ? Math.min(1, Math.max(0.4, o.quality)) : 0.92, scale: o.scale === 2 ? 2 : 1 } } catch { return { format: 'png', quality: 0.92, scale: 1 } } }
const SHAPE_ICON: Record<ShapeKind, typeof Square> = { rect: Square, circle: Circle, star: Star, heart: Heart, arrow: ArrowRight, burst: Sparkles, bubble: MessageSquare }
const SHAPE_NAME: Record<ShapeKind, string> = { rect: 'Label', circle: 'Circle', star: 'Star', heart: 'Heart', arrow: 'Arrow', burst: 'Burst', bubble: 'Bubble' }

const MARK_KEY = 'forked:studio:watermark'
const bitmapOf = async (src: string | Blob) => createImageBitmap(typeof src === 'string' ? await (await fetch(src)).blob() : src)

/** "My images": the person's saved designs, and their generated pictures to use as a background. */
function MyImages({ userId, start, activeId, onPick, onOpenDesign, onDeleted, onClose }: {
  userId: string; start: 'designs' | 'pictures'; activeId?: string
  onPick: (url: string) => void; onOpenDesign: (id: string) => void; onDeleted: (id: string) => void; onClose: () => void
}) {
  const { t, locale } = useI18n()
  const { toast } = useToast()
  const [tab, setTab] = useState(start)
  const [items, setItems] = useState<GalleryItem[]>([])
  const [more, setMore] = useState(false)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [designs, setDesigns] = useState<DesignItem[]>([])
  const [dMore, setDMore] = useState(false)
  const [dState, setDState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const started = useRef({ designs: false, pictures: false })
  const load = useCallback(async (from: number) => {
    setState('loading')
    try {
      const page = await listGallery(userId, from)
      setItems((l) => (from ? [...l, ...page.items.filter((i) => !l.some((x) => x.id === i.id))] : page.items))
      setMore(page.more); setState('ready')
    } catch { setState('failed') }
  }, [userId])
  const loadDesigns = useCallback(async (from: number) => {
    setDState('loading')
    try {
      const page = await listDesigns(from)
      setDesigns((l) => (from ? [...l, ...page.items.filter((i) => !l.some((x) => x.id === i.id))] : page.items))
      setDMore(page.more); setDState('ready')
    } catch { setDState('failed') }
  }, [])
  // Each list is fetched the first time its tab is shown.
  useEffect(() => {
    if (started.current[tab]) return
    started.current[tab] = true
    void (tab === 'designs' ? loadDesigns(0) : load(0))
  }, [tab, load, loadDesigns])
  const remove = async (d: DesignItem) => {
    if (!window.confirm(t('Delete this design?'))) return
    try { await deleteDesign(d.id); setDesigns((l) => l.filter((x) => x.id !== d.id)); onDeleted(d.id) } catch { toast({ kind: 'error', title: t('Could not delete the design') }) }
  }
  return (
    <Modal open onClose={onClose} title={t('My images')} wide>
      <Seg label={t('Show')} current={tab} options={[['designs', 'Designs'], ['pictures', 'Pictures']]} pick={setTab} />
      {tab === 'designs' && <>
        {dState === 'ready' && !designs.length && <p className="muted">{t('No saved designs yet. Press Save to keep one here.')}</p>}
        <ul className="sx__pick">
          {designs.map((d) => (
            <li key={d.id} className={`sx__design ${d.id === activeId ? 'is-on' : ''}`}>
              <button type="button" onClick={() => onOpenDesign(d.id)} aria-label={`${t('Open design')}: ${d.title || t('Untitled design')}`}>
                {d.thumbUrl ? <img src={d.thumbUrl} alt="" loading="lazy" decoding="async" /> : <span className="sx__design-empty" aria-hidden="true"><ImagePlus size={22} /></span>}
              </button>
              <span className="sx__design-name" dir="auto" title={d.title}>{d.title || t('Untitled design')}</span>
              <time className="mono muted">{new Date(d.updatedAt).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}</time>
              <button type="button" className="icon-btn sx__design-del" onClick={() => void remove(d)} aria-label={t('Delete')} title={t('Delete')}><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
        {dState === 'loading' && <div role="status" className="row"><span className="spinner" aria-hidden="true" /> <span className="muted">{t('Loading…')}</span></div>}
        {dState === 'failed' && <div className="row"><span className="muted">{t('Could not load your designs')}</span><Button size="sm" onClick={() => void loadDesigns(designs.length)}>{t('Try again')}</Button></div>}
        {dState === 'ready' && dMore && <Button onClick={() => void loadDesigns(designs.length)}>{t('Show more')}</Button>}
      </>}
      {tab === 'pictures' && <>
        {state === 'ready' && !items.length && <p className="muted">{t('No images yet. Ask Forked AI to create one.')}</p>}
        <ul className="sx__pick">
          {items.map((i) => (
            <li key={i.id}><button type="button" onClick={() => onPick(i.url)} aria-label={String(i.gen.enhanced ?? i.gen.prompt ?? t('Image'))}><img src={i.url} alt="" loading="lazy" decoding="async" /></button></li>
          ))}
        </ul>
        {state === 'loading' && <div role="status" className="row"><span className="spinner" aria-hidden="true" /> <span className="muted">{t('Loading…')}</span></div>}
        {state === 'failed' && <div className="row"><span className="muted">{t('Could not load your images')}</span><Button size="sm" onClick={() => void load(items.length)}>{t('Try again')}</Button></div>}
        {state === 'ready' && more && <Button onClick={() => void load(items.length)}>{t('Show more')}</Button>}
      </>}
    </Modal>
  )
}

function layerLabel(l: Layer, t: (s: string) => string) {
  if (l.kind === 'text') return l.text.trim().slice(0, 28) || t('Text')
  return l.shape === 'emoji' ? t('Sticker') : t(SHAPE_NAME[l.shape])
}

export default function ImageStudio() {
  const { t } = useI18n()
  const { toast } = useToast()
  const { userId } = useAuth()
  const loc = useLocation()
  const [h, setH] = useState(() => startHistory<Doc>({ ...newDoc(), layers: LAYOUTS[0].make({ title: '', subtitle: '' }) }))
  const doc = h.present
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('add')
  const [picking, setPicking] = useState<'designs' | 'pictures' | null>(null)
  const [busy, setBusy] = useState<'generate' | 'options' | 'restyle' | 'cutout' | 'export' | 'save' | 'open' | null>(null)
  // The saved copy this page is editing (null until the first Save), and what was last saved: the layers, and which background picture.
  const [meta, setMeta] = useState<SavedMeta | null>(null)
  const [savedDoc, setSavedDoc] = useState<Doc | null>(null)
  const savedBase = useRef<ImageBitmap | undefined>(undefined)
  // The name the person typed ('' = take it from the first words of the design).
  const [customTitle, setCustomTitle] = useState('')
  const failedSave = useRef<{ doc: Doc; title: string } | null>(null)
  const [aiPrompt, setAiPrompt] = useState('')
  const [style, setStyle] = useState<StyleId | ''>('')
  const [room, setRoom] = useState(true)
  // Whether Download and Share stamp the Forked logo. On unless the person turned it off (remembered in this browser).
  const [mark, setMark] = useState(() => { try { return localStorage.getItem(MARK_KEY) !== '0' } catch { return true } })
  const toggleMark = (on: boolean) => { setMark(on); try { localStorage.setItem(MARK_KEY, on ? '1' : '0') } catch { /* private mode: the choice lasts until the page closes */ } }
  const [exp, setExp] = useState<ExportPrefs>(readExport)
  const setExport = (p: Partial<ExportPrefs>) => setExp((x) => { const n = { ...x, ...p }; try { localStorage.setItem(EXPORT_KEY, JSON.stringify(n)) } catch { /* private mode */ } return n })
  // Four different pictures for one description, shown side by side to pick from.
  const [options, setOptions] = useState<{ url: string }[] | null>(null)
  const abort = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const change = useCallback((fn: (d: Doc) => Doc, key?: string) => setH((x) => record(x, fn(x.present), key)), [])
  const selected = useMemo(() => doc.layers.find((l) => l.id === selectedId), [doc.layers, selectedId])
  const patchSelected = useCallback((p: Partial<Layer>, key?: string) => { if (selectedId) change((d) => updateLayer(d, selectedId, p), key ? `${selectedId}:${key}` : undefined) }, [change, selectedId])
  const select = (id: string | null, edit = true) => { setSelectedId(id); if (id && edit) setTab('edit') }

  // The words of the layouts, in the page's language.
  const words = useMemo(() => ({ title: t('Your title'), subtitle: t('Subtitle') }), [t])
  useEffect(() => { setH((x) => (x.past.length || x.future.length ? x : startHistory({ ...x.present, layers: LAYOUTS[0].make(words) }))) }, [words])

  const setBase = useCallback((bmp: ImageBitmap, fitSize: boolean) => {
    change((d) => ({ ...d, base: bmp, ...(fitSize ? sizeFor(bmp.width, bmp.height) : {}) }))
  }, [change])
  const fail = useCallback((title: string, body?: string) => toast({ kind: 'error', title: t(title), body: body ? t(body) : undefined }), [toast, t])

  const openUrl = useCallback(async (url: string) => {
    try { setBase(await bitmapOf(url), true); setPicking(null) } catch { fail('Could not open this image') }
  }, [setBase, fail])

  // Arriving from a chat picture: it becomes the background, and its words become a layer.
  const handoff = useRef(false)
  useEffect(() => {
    const s = loc.state as { src?: string; overlay?: unknown } | null
    if (!s?.src || handoff.current) return
    handoff.current = true
    void (async () => {
      try {
        const bmp = await bitmapOf(s.src!)
        const o = readOverlay(s.overlay)
        change((d) => ({ ...d, base: bmp, ...sizeFor(bmp.width, bmp.height), layers: o ? [layerFromOverlay(o)] : [] }))
      } catch { fail('Could not open this image') }
    })()
  }, [loc.state, change, fail])

  const upload = async (f?: File) => {
    if (!f) return
    const bad = validateImageFile(f)
    if (bad) return fail(bad)
    try { setBase(await bitmapOf(f), true) } catch { fail('Could not open this image', 'Try a PNG or JPEG picture.') }
  }

  const generate = async () => {
    if (!aiPrompt.trim() || busy) return
    const ctrl = new AbortController(); abort.current = ctrl; setBusy('generate')
    try {
      const prompt = [aiPrompt.trim(), styleDirective(style || undefined), room ? 'clean uncluttered area for a title; no text, letters or logos in the image' : 'no text, letters or logos in the image'].filter(Boolean).join('. ')
      const r = await generateImage({ prompt, enhance: 'auto', width: snapDimension(doc.w), height: snapDimension(doc.h), sessionId: crypto.randomUUID(), signal: ctrl.signal })
      setBase(await bitmapOf(r.url), false)
    } catch (e) {
      if (!(e instanceof BotError && e.code === 'aborted')) fail('Could not create the image', e instanceof Error ? e.message : undefined)
    } finally { abort.current = null; setBusy(null) }
  }

  const fullPrompt = () => [aiPrompt.trim(), styleDirective(style || undefined), room ? 'clean uncluttered area for a title; no text, letters or logos in the image' : 'no text, letters or logos in the image'].filter(Boolean).join('. ')
  const generateOptions = async () => {
    if (!aiPrompt.trim() || busy) return
    const ctrl = new AbortController(); abort.current = ctrl; setBusy('options')
    try {
      const prompt = fullPrompt()
      const runs = await Promise.allSettled(Array.from({ length: 4 }, () => generateImage({ prompt, enhance: 'auto', quality: 'fast', width: snapDimension(doc.w), height: snapDimension(doc.h), sessionId: crypto.randomUUID(), signal: ctrl.signal })))
      const ok = runs.flatMap((r) => (r.status === 'fulfilled' ? [{ url: r.value.url }] : []))
      if (ctrl.signal.aborted) return
      if (!ok.length) fail('Could not create the image')
      else setOptions(ok)
    } finally { abort.current = null; setBusy(null) }
  }
  // Keeps the composition of the current picture and applies the description to it.
  const restyle = async () => {
    if (!aiPrompt.trim() || !doc.base || busy) return
    const ctrl = new AbortController(); abort.current = ctrl; setBusy('restyle')
    try {
      const ref = await baseBlob(doc.base)
      const r = await generateImage({ prompt: fullPrompt(), references: [ref], enhance: 'auto', width: snapDimension(doc.w), height: snapDimension(doc.h), sessionId: crypto.randomUUID(), signal: ctrl.signal })
      setBase(await bitmapOf(r.url), false)
    } catch (e) {
      if (!(e instanceof BotError && e.code === 'aborted')) fail('Could not create the image', e instanceof Error ? e.message : undefined)
    } finally { abort.current = null; setBusy(null) }
  }
  // Cuts the subject out of the background picture, on this device (nothing is uploaded).
  const [cutStage, setCutStage] = useState<RemoveStage | null>(null)
  const cutout = async () => {
    if (!doc.base || busy) return
    setBusy('cutout'); setCutStage('runtime')
    try {
      const out = await removeBackground(doc.base, setCutStage)
      setBase(out, false)
      toast({ kind: 'success', title: t('Background removed'), body: t('The picture is now transparent. Pick any color, gradient or picture behind it.') })
    } catch (e) {
      fail(e instanceof Error && e.message === 'model' ? 'Could not load the background tool' : 'Could not remove the background', e instanceof Error && e.message === 'model' ? 'Check your connection and try again.' : 'Try a picture with a clear subject.')
    } finally { setBusy(null); setCutStage(null) }
  }
  const adjust: Adjust = doc.adjust ?? NEUTRAL
  const setAdjust = (p: Partial<Adjust>, key?: string) => change((d) => { const n = { ...(d.adjust ?? NEUTRAL), ...p }; return { ...d, adjust: isAdjusted(n) ? n : undefined } }, key ? `adj:${key}` : undefined)

  const output = async (share: boolean) => {
    setBusy('export')
    try {
      const blob = await exportDoc(doc, { watermark: mark, format: exp.format, quality: exp.quality, scale: exp.scale })
      const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : EXPORT_EXT.png // a browser that cannot encode the chosen format hands back a PNG
      const name = `forked-design-${Date.now()}.${ext}`
      if (!share || !(await shareImage(blob, name))) saveBlob(blob, name)
    } catch { fail('Could not export the image') } finally { setBusy(null) }
  }

  const fallbackTitle = t('Untitled design')
  const title = customTitle.trim().replace(/\s+/g, ' ').slice(0, 80) || autoTitle(doc.layers, fallbackTitle)
  const changed = h.past.length > 0 || h.future.length > 0
  const dirty = !!userId && ((changed && doc !== savedDoc) || (!!meta && title !== meta.title))
  // Closing the tab with unsaved work asks first.
  useEffect(() => {
    if (!dirty) return
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', on)
    return () => window.removeEventListener('beforeunload', on)
  }, [dirty])

  const save = async (auto = false) => {
    if (!userId || busy) return
    setBusy('save')
    try {
      const rendered = await exportDoc(doc)
      const thumb = await thumbBlob(rendered)
      // undefined: the picture is the one already stored; null: it was removed; a Blob: a new one.
      const base = doc.base === savedBase.current ? undefined : doc.base ? await baseBlob(doc.base) : null
      const next = await saveDesign(userId, { id: meta?.id ?? newId(), title, doc, prev: meta, base, thumb })
      setMeta(next); setSavedDoc(doc); savedBase.current = doc.base; failedSave.current = null
      if (!auto) toast({ kind: 'success', title: t('Saved to My images') })
    } catch (e) {
      // A failed automatic save is not retried until something changes, so a broken connection does not repeat the error.
      failedSave.current = { doc, title }
      fail('Could not save the design', e instanceof Error && e.message.startsWith('This design is too large') ? 'This design is too large to save.' : undefined)
    } finally { setBusy(null) }
  }
  // Saves by itself a few seconds after the last change (never an untouched layout, and not while something else is running).
  const saveNow = useRef(save)
  useEffect(() => { saveNow.current = save })
  const worth = hasContent(doc)
  useEffect(() => {
    if (!dirty || busy || !worth) return
    const f = failedSave.current
    if (f && f.doc === doc && f.title === title) return
    const timer = window.setTimeout(() => void saveNow.current(true), 3000)
    return () => window.clearTimeout(timer)
  }, [dirty, busy, worth, doc, title])

  const openDesign = async (id: string) => {
    if (busy) return
    if (dirty && id !== meta?.id && !window.confirm(t('Open this design? Unsaved changes will be lost.'))) return
    setBusy('open')
    try {
      const r = await loadDesign(id)
      setH(startHistory(r.doc)); setMeta(r.meta); setSavedDoc(r.doc); savedBase.current = r.doc.base; setCustomTitle(r.meta.title)
      setSelectedId(null); setTab('add'); setPicking(null)
    } catch { fail('Could not open this design') } finally { setBusy(null) }
  }

  const add = (l: Layer) => { change((d) => addLayer(d, l)); select(l.id) }
  const duplicate = (id: string) => { const r = duplicateLayer(doc, id); if (r.id) { change(() => r.doc); select(r.id, tab !== 'layers') } }
  const remove = (id: string) => { change((d) => removeLayer(d, id)); if (selectedId === id) setSelectedId(null) }
  const fresh = (layers: Layer[]) => { change((d) => ({ ...d, base: undefined, layers })); setSelectedId(null); setMeta(null); setCustomTitle('') }

  // Keyboard: arrows nudge, Delete removes, Escape deselects, Ctrl+Z / Ctrl+Y undo and redo.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); setH((x) => (e.shiftKey ? redo(x) : undo(x))); return }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); setH(redo); return }
      if (!selectedId) return
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(selectedId); return }
      if (e.key === 'Escape') { setSelectedId(null); return }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(selectedId); return }
      const step = e.shiftKey ? 0.05 : 0.01
      const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
      const m = d[e.key]
      if (!m) return
      e.preventDefault()
      const l = doc.layers.find((x) => x.id === selectedId)
      if (l) change((x) => updateLayer(x, l.id, { x: Math.min(1, Math.max(0, l.x + m[0])), y: Math.min(1, Math.max(0, l.y + m[1])) }), `${l.id}:key`)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  const text = selected?.kind === 'text' ? (selected as TextLayer) : undefined
  const sticker = selected?.kind === 'sticker' ? (selected as StickerLayer) : undefined
  const sizeId = SIZES.find((s) => s.w === doc.w && s.h === doc.h)?.id ?? 'custom'

  return (
    <div className="sx">
      <header className="sx__head">
        <h1 className="sx__title"><Wand2 size={20} aria-hidden="true" /> {t('Image Studio')}</h1>
        <div className="sx__actions">
          <button type="button" className="icon-btn" onClick={() => setH(undo)} disabled={!canUndo(h)} aria-label={t('Undo')} title={t('Undo')}><Undo2 size={18} /></button>
          <button type="button" className="icon-btn" onClick={() => setH(redo)} disabled={!canRedo(h)} aria-label={t('Redo')} title={t('Redo')}><Redo2 size={18} /></button>
          {userId && <button type="button" className="icon-btn" onClick={() => setPicking('designs')} aria-label={t('My images')} title={t('My images')}><FolderOpen size={18} /></button>}
          <Button size="sm" icon={<FilePlus2 size={16} />} onClick={() => fresh(LAYOUTS[0].make(words))}>{t('New design')}</Button>
          {userId && <Button size="sm" icon={<Save size={16} />} disabled={busy === 'save' || busy === 'open'} onClick={() => void save(false)}>{busy === 'save' ? t('Saving…') : dirty || !meta ? t('Save') : t('Saved')}</Button>}
          {canShareFiles() && <Button size="sm" icon={<Share2 size={16} />} disabled={busy === 'export'} onClick={() => void output(true)}>{t('Share')}</Button>}
          <Button size="sm" variant="primary" icon={<Download size={16} />} disabled={busy === 'export'} onClick={() => void output(false)}>{t('Download')}</Button>
        </div>
      </header>
      {userId && (
        <label className="sx__name">
          <span className="muted">{t('Design name')}</span>
          <input className="input" dir="auto" maxLength={80} value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder={autoTitle(doc.layers, fallbackTitle)} />
        </label>
      )}

      <div className="sx__main">
        <div className="sx__stage">
          <StudioCanvas doc={doc} selectedId={selectedId} onSelect={select} onChange={change} />
        </div>

        <aside className="sx__panel" aria-label={t('Tools')}>
          <div className="seg sx__tabs" role="tablist">
            {([['add', 'Add'], ['layers', 'Layers'], ['edit', 'Edit'], ['background', 'Background'], ['export', 'Export']] as [Tab, string][]).map(([id, name]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>{t(name)}{id === 'layers' && doc.layers.length ? ` (${doc.layers.length})` : ''}</button>
            ))}
          </div>

          {tab === 'add' && (
            <div className="studio__form">
              <p className="muted sx__hint">{t('Drag a layer, or tap a place to send the selected one there. Pinch with two fingers to resize and turn.')}</p>
              <Button icon={<Type size={16} />} onClick={() => add(newText(t('Your text'), { y: 0.5 }))}>{t('Add text')}</Button>
              <div className="field"><span>{t('Stickers')}</span>
                <div className="sx__grid">{EMOJI.map((g) => <button key={g} type="button" className="sx__emoji" aria-label={g} onClick={() => add(newSticker('emoji', { glyph: g }))}>{g}</button>)}</div>
              </div>
              <div className="field"><span>{t('Shapes')}</span>
                <div className="sx__grid">{SHAPES.map((s) => { const I = SHAPE_ICON[s]; return <button key={s} type="button" className="sx__shape" aria-label={t(SHAPE_NAME[s])} title={t(SHAPE_NAME[s])} onClick={() => add(newSticker(s))}><I size={20} /></button> })}</div>
              </div>
              <div className="field"><span>{t('Ready layouts')}</span>
                <div className="studio__designs">{LAYOUTS.map((l) => <button key={l.id} type="button" className="chip" onClick={() => { change((d) => ({ ...d, layers: l.make(words) })); setSelectedId(null) }}>{t(l.label)}</button>)}</div>
              </div>
              <label className="field"><span>{t('Canvas size')}</span>
                <select className="input" value={sizeId} onChange={(e) => { const s = SIZES.find((x) => x.id === e.target.value); if (s) change((d) => ({ ...d, w: s.w, h: s.h })) }}>
                  {sizeId === 'custom' && <option value="custom">{doc.w}×{doc.h}</option>}
                  {SIZES.map((s) => <option key={s.id} value={s.id}>{t(s.label)} · {s.w}×{s.h}</option>)}
                </select>
              </label>
              <label className="studio__check"><input type="checkbox" checked={mark} onChange={(e) => toggleMark(e.target.checked)} /> {t('Add the Forked logo to downloads')}</label>
            </div>
          )}

          {tab === 'layers' && (
            <div className="studio__form">
              {!doc.layers.length && <p className="muted">{t('No layers yet. Add text or a sticker.')}</p>}
              <ul className="sx__layers">
                {[...doc.layers].reverse().map((l) => (
                  <li key={l.id} className={l.id === selectedId ? 'is-on' : ''}>
                    <button type="button" className="sx__layer" onClick={() => select(l.id)} dir="auto">
                      <span className="sx__layer-icon" aria-hidden="true">{l.kind === 'text' ? <Type size={16} /> : l.shape === 'emoji' ? l.glyph : (() => { const I = SHAPE_ICON[l.shape]; return <I size={16} /> })()}</span>
                      <span className="sx__layer-name">{layerLabel(l, t)}</span>
                    </button>
                    <button type="button" className="icon-btn" onClick={() => change((d) => moveLayer(d, l.id, 'up'))} aria-label={t('Bring forward')} title={t('Bring forward')}><ArrowUp size={15} /></button>
                    <button type="button" className="icon-btn" onClick={() => change((d) => moveLayer(d, l.id, 'down'))} aria-label={t('Send backward')} title={t('Send backward')}><ArrowDown size={15} /></button>
                    <button type="button" className="icon-btn" onClick={() => duplicate(l.id)} aria-label={t('Duplicate')} title={t('Duplicate')}><Copy size={15} /></button>
                    <button type="button" className="icon-btn" onClick={() => remove(l.id)} aria-label={t('Delete')} title={t('Delete')}><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'edit' && (
            <div className="studio__form">
              {!selected && <p className="muted">{t('Tap a layer on the picture, or pick one from Layers.')}</p>}
              {text && <>
                <TextControls o={text} patch={(p: Partial<Overlay>) => patchSelected(p as Partial<Layer>, Object.keys(p)[0])} />
                <Slider label={t('Opacity')} value={text.opacity * 100} min={10} max={100} onChange={(v) => patchSelected({ opacity: v / 100 }, 'opacity')} />
              </>}
              {sticker && <>
                {sticker.shape !== 'emoji' && <Swatches label={t('Color')} value={sticker.color} onChange={(color) => patchSelected({ color }, 'color')} />}
                <Slider label={t('Horizontal position')} value={sticker.x * 100} min={0} max={100} onChange={(v) => patchSelected({ x: v / 100 }, 'x')} />
                <Slider label={t('Vertical position')} value={sticker.y * 100} min={0} max={100} onChange={(v) => patchSelected({ y: v / 100 }, 'y')} />
                <Slider label={t('Size')} value={sticker.size * 100} min={4} max={100} onChange={(v) => patchSelected({ size: v / 100 }, 'size')} />
                <Slider label={t('Rotation')} value={sticker.rotate} min={-180} max={180} onChange={(v) => patchSelected({ rotate: v }, 'rotate')} />
                <Slider label={t('Opacity')} value={sticker.opacity * 100} min={10} max={100} onChange={(v) => patchSelected({ opacity: v / 100 }, 'opacity')} />
                {sticker.shape !== 'emoji' && <>
                  <Slider label={t('Outline')} value={sticker.outline * 100} min={0} max={20} onChange={(v) => patchSelected({ outline: v / 100 }, 'outline')} />
                  {sticker.outline > 0 && <Swatches label={t('Outline color')} value={sticker.outlineColor} onChange={(outlineColor) => patchSelected({ outlineColor }, 'outlineColor')} />}
                </>}
                <label className="studio__check"><input type="checkbox" checked={sticker.shadow} onChange={(e) => patchSelected({ shadow: e.target.checked })} /> {t('Shadow')}</label>
              </>}
              {selected && <div className="row studio__save">
                <Button size="sm" icon={<Copy size={15} />} onClick={() => duplicate(selected.id)}>{t('Duplicate')}</Button>
                <Button size="sm" icon={<Trash2 size={15} />} onClick={() => remove(selected.id)}>{t('Delete')}</Button>
                <Button size="sm" icon={<X size={15} />} onClick={() => setSelectedId(null)}>{t('Done')}</Button>
              </div>}
            </div>
          )}

          {tab === 'background' && (
            <div className="studio__form">
              <div className="field"><span>{t('Picture')}</span>
                <div className="studio__designs">
                  {userId && <Button size="sm" icon={<ImagePlus size={15} />} onClick={() => setPicking('pictures')}>{t('My images')}</Button>}
                  <Button size="sm" icon={<Upload size={15} />} onClick={() => file.current?.click()}>{t('Upload')}</Button>
                  {doc.base && <Button size="sm" icon={<X size={15} />} onClick={() => change((d) => ({ ...d, base: undefined }))}>{t('Remove picture')}</Button>}
                </div>
                <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
              </div>

              <div className="field"><span>{t('Create a background with AI')}</span>
                <textarea className="input" dir="auto" rows={3} value={aiPrompt} maxLength={600} onChange={(e) => setAiPrompt(e.target.value)} placeholder={t('Describe the picture, for example: a quiet desert at sunset')} />
              </div>
              <div className="studio__designs" role="group" aria-label={t('Style')}>
                {STYLES.map((s) => <button key={s.id} type="button" className={`chip ${style === s.id ? 'chip--blue' : ''}`} aria-pressed={style === s.id} onClick={() => setStyle(style === s.id ? '' : s.id)}>{t(s.label)}</button>)}
              </div>
              <label className="studio__check"><input type="checkbox" checked={room} onChange={(e) => setRoom(e.target.checked)} /> {t('Leave room for the text')}</label>
              {busy === 'generate'
                ? <div className="row"><span className="spinner" aria-hidden="true" /> <span className="muted" role="status">{t('Creating…')}</span><Button size="sm" onClick={() => abort.current?.abort()}>{t('Cancel')}</Button></div>
                : busy === 'options' || busy === 'restyle'
                  ? <div className="row"><span className="spinner" aria-hidden="true" /> <span className="muted" role="status">{t(busy === 'options' ? 'Creating 4 options…' : 'Restyling…')}</span><Button size="sm" onClick={() => abort.current?.abort()}>{t('Cancel')}</Button></div>
                  : <div className="studio__designs">
                    <Button variant="primary" icon={<Wand2 size={16} />} disabled={!aiPrompt.trim()} onClick={() => void generate()}>{t('Create picture')}</Button>
                    <Button icon={<Images size={16} />} disabled={!aiPrompt.trim()} onClick={() => void generateOptions()}>{t('Create 4 options')}</Button>
                    {doc.base && <Button icon={<Sparkles size={16} />} disabled={!aiPrompt.trim()} onClick={() => void restyle()}>{t('Restyle this picture')}</Button>}
                  </div>}
              <p className="muted sx__hint">{t('The picture is made at the canvas size. Words are added by the site as real text, so Arabic stays correct.')}</p>

              {doc.base && (
                <div className="field studio__adjust"><span><Scissors size={14} aria-hidden="true" /> {t('Remove the background')}</span>
                  {busy === 'cutout'
                    ? <div className="row"><span className="spinner" aria-hidden="true" /> <span className="muted" role="status">{t(cutStage === 'runtime' ? 'Loading the tool…' : cutStage === 'model' ? 'Loading the model (first time only)…' : 'Removing the background…')}</span></div>
                    : <Button size="sm" icon={<Scissors size={15} />} disabled={!!busy} onClick={() => void cutout()}>{t('Remove background')}</Button>}
                  <p className="muted sx__hint">{t('Works on this device: your picture is not uploaded. It works best with a clear subject such as a person or a product.')}</p>
                </div>
              )}
              {doc.base && (
                <div className="field studio__adjust"><span><SlidersHorizontal size={14} aria-hidden="true" /> {t('Adjust the picture')}</span>
                  <div className="studio__designs" role="group" aria-label={t('Looks')}>
                    {LOOKS.map((l) => <button key={l.id} type="button" className="chip" onClick={() => setAdjust({ ...NEUTRAL, flipH: adjust.flipH, flipV: adjust.flipV, turns: adjust.turns, ...l.adjust })}>{t(l.label)}</button>)}
                  </div>
                  <Slider label={t('Brightness')} value={adjust.brightness} min={40} max={160} onChange={(v) => setAdjust({ brightness: v }, 'b')} />
                  <Slider label={t('Contrast')} value={adjust.contrast} min={40} max={180} onChange={(v) => setAdjust({ contrast: v }, 'c')} />
                  <Slider label={t('Color intensity')} value={adjust.saturate} min={0} max={220} onChange={(v) => setAdjust({ saturate: v }, 's')} />
                  <Slider label={t('Hue')} value={adjust.hue} min={-180} max={180} onChange={(v) => setAdjust({ hue: v }, 'h')} />
                  <Slider label={t('Warmth (sepia)')} value={adjust.sepia} min={0} max={100} onChange={(v) => setAdjust({ sepia: v }, 'se')} />
                  <Slider label={t('Black & white')} value={adjust.gray} min={0} max={100} onChange={(v) => setAdjust({ gray: v }, 'g')} />
                  <Slider label={t('Blur')} value={adjust.blur} min={0} max={24} onChange={(v) => setAdjust({ blur: v }, 'bl')} />
                  <Slider label={t('Soft fade')} value={adjust.fade} min={0} max={100} onChange={(v) => setAdjust({ fade: v }, 'f')} />
                  <Slider label={t('Dark edges')} value={adjust.vignette} min={0} max={100} onChange={(v) => setAdjust({ vignette: v }, 'v')} />
                  <div className="studio__designs">
                    <Button size="sm" icon={<RotateCcw size={15} />} onClick={() => setAdjust({ turns: ((adjust.turns + 3) % 4) as Adjust['turns'] })} aria-label={t('Turn left')}>{t('Turn left')}</Button>
                    <Button size="sm" icon={<RotateCw size={15} />} onClick={() => setAdjust({ turns: ((adjust.turns + 1) % 4) as Adjust['turns'] })} aria-label={t('Turn right')}>{t('Turn right')}</Button>
                    <Button size="sm" icon={<FlipHorizontal2 size={15} />} onClick={() => setAdjust({ flipH: !adjust.flipH })} aria-pressed={adjust.flipH}>{t('Flip')}</Button>
                    <Button size="sm" icon={<FlipVertical2 size={15} />} onClick={() => setAdjust({ flipV: !adjust.flipV })} aria-pressed={adjust.flipV}>{t('Flip up-down')}</Button>
                    {isAdjusted(doc.adjust) && <Button size="sm" icon={<X size={15} />} onClick={() => change((d) => ({ ...d, adjust: undefined }))}>{t('Reset')}</Button>}
                  </div>
                </div>
              )}
              <Swatches label={t('Background color')} value={doc.bg.color} onChange={(color) => change((d) => ({ ...d, bg: { ...d.bg, color } }), 'bgc')} />
              <label className="studio__check"><input type="checkbox" checked={!!doc.bg.color2} onChange={(e) => change((d) => ({ ...d, bg: { ...d.bg, color2: e.target.checked ? '#ffd23f' : undefined } }))} /> {t('Gradient')}</label>
              {doc.bg.color2 && <>
                <Swatches label={t('Second color')} value={doc.bg.color2} onChange={(color2) => change((d) => ({ ...d, bg: { ...d.bg, color2 } }), 'bgc2')} />
                <Seg label={t('Gradient direction')} current={doc.bg.direction} options={[['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['diagonal', 'Diagonal']]} pick={(direction) => change((d) => ({ ...d, bg: { ...d.bg, direction } }))} />
              </>}
              {doc.base && <p className="muted sx__hint">{t('A picture covers the color. Remove it to see the color.')}</p>}
            </div>
          )}
          {tab === 'export' && (
            <div className="studio__form">
              <Seg label={t('File type')} current={exp.format} options={[['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']]} pick={(format) => setExport({ format })} />
              {exp.format !== 'png' && <Slider label={t('Quality')} value={exp.quality * 100} min={40} max={100} onChange={(v) => setExport({ quality: v / 100 })} />}
              <Seg label={t('Size')} current={String(exp.scale) as '1' | '2'} options={[['1', `${doc.w}×${doc.h}`], ['2', `${doc.w * 2}×${doc.h * 2} (2x)`]]} pick={(v) => setExport({ scale: v === '2' ? 2 : 1 })} />
              <label className="studio__check"><input type="checkbox" checked={mark} onChange={(e) => toggleMark(e.target.checked)} /> {t('Add the Forked logo to downloads')}</label>
              <p className="muted sx__hint">{t('PNG is sharpest and keeps text crisp. JPG and WebP make smaller files. 2x is for printing and large screens.')}</p>
              <Button variant="primary" icon={<Download size={16} />} disabled={busy === 'export'} onClick={() => void output(false)}>{t('Download')}</Button>
            </div>
          )}
        </aside>
      </div>
      {options && (
        <Modal open title={t('Pick a picture')} wide onClose={() => setOptions(null)}>
          <div className="sx__options">
            {options.map((o, i) => <button key={o.url} type="button" className="sx__option" onClick={() => { void openUrl(o.url); setOptions(null) }} aria-label={`${t('Use picture')} ${i + 1}`}><img src={o.url} alt={`${t('Option')} ${i + 1}`} loading="lazy" /></button>)}
          </div>
        </Modal>
      )}
      {picking && userId && (
        <MyImages userId={userId} start={picking} activeId={meta?.id} onPick={(u) => void openUrl(u)} onOpenDesign={(id) => void openDesign(id)}
          onDeleted={(id) => { if (meta?.id === id) { setMeta(null); setSavedDoc(null); savedBase.current = undefined; setCustomTitle('') } }} onClose={() => setPicking(null)} />
      )}
    </div>
  )
}
