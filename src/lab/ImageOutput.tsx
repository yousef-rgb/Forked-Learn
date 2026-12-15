import { useState } from 'react'
import { Copy, Download, FastForward, Maximize2, RotateCcw } from 'lucide-react'
import { Modal } from '../components/ui'
import { useToast } from '../store/toast'
import { useI18n } from '../i18n'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Turns a Code Lab picture (PNG / SVG, base64) into a PNG blob. */
async function toPng(mime: string, data: string): Promise<Blob> {
  const src = `data:${mime};base64,${data}`
  if (mime === 'image/png') return (await fetch(src)).blob()
  const img = new Image()
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('image')); img.src = src })
  const w = img.naturalWidth || 800, h = img.naturalHeight || 600
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('canvas')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('blob'))), 'image/png'))
}

function save(href: string, name: string) {
  const a = document.createElement('a'); a.href = href; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
}

/** A plot / image from Matplotlib, PIL, NumPy, canvas or SVG, with replay, skip, zoom, copy and download buttons. */
export function ImageOutput({ mime, data, n }: { mime: string; data: string; n: number }) {
  const { t } = useI18n()
  const { toast } = useToast()
  const [run, setRun] = useState(0)
  const [playing, setPlaying] = useState(() => !reduced())
  const [zoom, setZoom] = useState(false)
  const src = `data:${mime};base64,${data}`
  const isSvg = mime.includes('svg')
  const base = `plot-${n}`

  const replay = () => { setRun((r) => r + 1); setPlaying(!reduced()) }
  const skip = () => setPlaying(false)
  const downloadNative = () => save(src, `${base}.${isSvg ? 'svg' : 'png'}`)
  const downloadPng = async () => {
    try { save(URL.createObjectURL(await toPng(mime, data)), `${base}.png`) }
    catch { toast({ kind: 'error', title: t('Could not download') }) }
  }
  const copy = async () => {
    try {
      const blob = await toPng(mime, data)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      toast({ kind: 'success', title: t('Image copied') })
    } catch { toast({ kind: 'error', title: t('Could not copy') }) }
  }

  return (
    <figure className="gfx__fig">
      <div className={`gfx__imgwrap${playing ? ' is-reveal' : ''}`}>
        <img key={run} className="lab__img" src={src} alt={t('Plot output')} onAnimationEnd={() => setPlaying(false)} />
      </div>
      <figcaption className="gfx__tools">
        <button type="button" className="icon-btn lab__ib" onClick={replay} aria-label={t('Replay')} title={t('Replay')}><RotateCcw size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={skip} disabled={!playing} aria-label={t('Skip animation')} title={t('Skip animation')}><FastForward size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={() => setZoom(true)} aria-label={t('Full screen')} title={t('Full screen')}><Maximize2 size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={() => void copy()} aria-label={t('Copy image')} title={t('Copy image')}><Copy size={16} /></button>
        <button type="button" className="icon-btn lab__ib" onClick={() => void downloadPng()} aria-label={t('Download PNG')} title={t('Download PNG')}><Download size={16} /></button>
        {isSvg && <button type="button" className="btn btn--sm" onClick={downloadNative}>{t('Download SVG')}</button>}
      </figcaption>
      <Modal open={zoom} onClose={() => setZoom(false)} title={t('Plot output')} wide>
        <img className="lab__img lab__img--zoom" src={src} alt={t('Plot output')} />
      </Modal>
    </figure>
  )
}
