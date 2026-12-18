import { useCallback, useEffect, useRef, useState } from 'react'
import { drawOverlay, loadOverlayFont, type TextBox } from '../../services/composeImage'
import { MAX_OVERLAY_TEXT, TEXT_DESIGNS, newOverlay, type Overlay } from '../../services/studio'
import { Button, Modal } from '../ui'
import { useI18n } from '../../i18n'

const COLORS = ['#ffffff', '#0b1020', '#ffd23f', '#2563ff', '#e5484d', '#1fa971', '#ff5fd2', '#7df9ff']
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function Swatches({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  const { t } = useI18n()
  return (
    <div className="field"><span>{label}</span>
      <div className="studio__colors" role="group" aria-label={label}>
        {COLORS.map((c) => <button key={c} type="button" aria-pressed={value === c} aria-label={c} className={value === c ? 'is-on' : ''} style={{ background: c }} onClick={() => onChange(c)} />)}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: ${t('Custom')}`} title={t('Custom')} />
      </div>
    </div>
  )
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    // Sliders run left to right in both languages, so "right" on the control is "right" on the picture.
    <label className="field"><span>{label}</span><input type="range" dir="ltr" min={min} max={max} value={Math.round(value)} onChange={(e) => onChange(Number(e.target.value))} /></label>
  )
}

/**
 * The picture itself is the editor: drag the words with a finger or the mouse, tap or click a place to send them there,
 * pinch with two fingers to resize, or nudge with the arrow keys. What is drawn here is exactly what gets saved.
 */
function TextCanvas({ url, o, patch }: { url: string; o: Overlay; patch: (p: Partial<Overlay>) => void }) {
  const { t } = useI18n()
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<TextBox | null>(null)
  const [picture, setPicture] = useState<ImageBitmap | null>(null)
  const [fontReady, setFontReady] = useState(0)
  const [failed, setFailed] = useState(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const grab = useRef({ dx: 0, dy: 0 })
  const pinch = useRef<{ distance: number; size: number } | null>(null)

  useEffect(() => {
    let alive = true, bmp: ImageBitmap | undefined
    void fetch(url).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); bmp = await createImageBitmap(await r.blob()); if (alive) setPicture(bmp); else bmp.close() })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; bmp?.close() }
  }, [url])
  useEffect(() => { let alive = true; void loadOverlayFont(o).then(() => { if (alive) setFontReady((n) => n + 1) }); return () => { alive = false } }, [o.font, o.text]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext('2d')
    if (!c || !ctx || !picture) return
    if (c.width !== picture.width || c.height !== picture.height) { c.width = picture.width; c.height = picture.height }
    ctx.drawImage(picture, 0, 0)
    box.current = drawOverlay(ctx, c.width, c.height, o)
  }, [picture, o, fontReady])

  /** Pointer position as a share of the picture. */
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, size: o.size }
      return
    }
    const p = at(e), b = box.current, c = canvas.current
    // Grabbing the words keeps the finger where it took hold; anywhere else moves them to that spot.
    const onText = !!b && !!c && Math.abs(p.x * c.width - b.cx) <= b.w / 2 && Math.abs(p.y * c.height - b.cy) <= b.h / 2
    if (onText) grab.current = { dx: b.cx / c.width - p.x, dy: b.cy / c.height - p.y }
    else { grab.current = { dx: 0, dy: 0 }; patch({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) }) }
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current) {
      if (pointers.current.size < 2) return
      const [a, b] = [...pointers.current.values()]
      patch({ size: clamp((pinch.current.size * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.distance, 0.03, 0.25) })
      return
    }
    const p = at(e)
    patch({ x: clamp(p.x + grab.current.dx, 0, 1), y: clamp(p.y + grab.current.dy, 0, 1) })
  }
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (!pointers.current.size) pinch.current = null
  }
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const m = d[e.key]
    if (!m) return
    e.preventDefault()
    patch({ x: clamp(o.x + m[0], 0, 1), y: clamp(o.y + m[1], 0, 1) })
  }

  return (
    <div className="studio__stage">
      {failed
        ? <p className="muted" role="alert">{t('This image is no longer available.')}</p>
        : <canvas ref={canvas} className="studio__canvas" tabIndex={0} role="application" aria-label={t('Drag the text, or use the arrow keys')}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} />}
      <p className="muted studio__hint">{t('Drag the text, or tap a place in the picture. Pinch with two fingers to resize.')}</p>
    </div>
  )
}

/** Write Arabic (or any) words over a picture and design them. */
export function TextEditor({ url, value, onSave, onClose }: { url: string; value?: Overlay; onSave: (o: Overlay | undefined) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [o, setO] = useState<Overlay>(() => value ?? newOverlay())
  const patch = useCallback((p: Partial<Overlay>) => setO((x) => ({ ...x, ...p })), [])
  const seg = <V extends string>(label: string, current: V, options: [V, string][], pick: (v: V) => void) => (
    <div className="field"><span>{label}</span>
      <div className="seg studio__seg" role="radiogroup" aria-label={label}>
        {options.map(([v, name]) => <button key={v} type="button" role="radio" aria-checked={current === v} className={current === v ? 'is-on' : ''} onClick={() => pick(v)}>{t(name)}</button>)}
      </div>
    </div>
  )
  return (
    <Modal open onClose={onClose} title={t('Write on image')} wide>
      <div className="studio">
        <TextCanvas url={url} o={o} patch={patch} />
        <div className="studio__form">
          <label className="field"><span>{t('Text')}</span>
            <textarea className="input" dir="auto" rows={2} value={o.text} maxLength={MAX_OVERLAY_TEXT} onChange={(e) => patch({ text: e.target.value })} />
          </label>
          <div className="field"><span>{t('Design')}</span>
            <div className="studio__designs">
              {TEXT_DESIGNS.map((d) => <button key={d.id} type="button" className="chip" onClick={() => patch(d.style)}>{t(d.label)}</button>)}
            </div>
          </div>
          {seg(t('Font'), o.font, [['heading', 'Title font'], ['body', 'Body font']], (font) => patch({ font }))}
          <Slider label={t('Horizontal position')} value={o.x * 100} min={0} max={100} onChange={(v) => patch({ x: v / 100 })} />
          <Slider label={t('Vertical position')} value={o.y * 100} min={0} max={100} onChange={(v) => patch({ y: v / 100 })} />
          <Slider label={t('Text size')} value={o.size * 100} min={3} max={25} onChange={(v) => patch({ size: v / 100 })} />
          <Slider label={t('Line width')} value={o.width * 100} min={30} max={100} onChange={(v) => patch({ width: v / 100 })} />
          <Slider label={t('Rotation')} value={o.rotate} min={-45} max={45} onChange={(v) => patch({ rotate: v })} />

          <Swatches label={t('Text color')} value={o.color} onChange={(color) => patch({ color })} />
          <label className="studio__check"><input type="checkbox" checked={!!o.color2} onChange={(e) => patch({ color2: e.target.checked ? (o.color === '#ffd23f' ? '#e5484d' : '#ffd23f') : undefined })} /> {t('Gradient')}</label>
          {o.color2 && <>
            <Swatches label={t('Second color')} value={o.color2} onChange={(color2) => patch({ color2 })} />
            {seg(t('Gradient direction'), o.direction, [['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['diagonal', 'Diagonal']], (direction) => patch({ direction }))}
          </>}

          {seg(t('Background'), o.bg, [['none', 'None'], ['band', 'Band'], ['box', 'Box']], (bg) => patch({ bg }))}
          {o.bg !== 'none' && <>
            <Swatches label={t('Background color')} value={o.bgColor} onChange={(bgColor) => patch({ bgColor })} />
            <Slider label={t('Background opacity')} value={o.bgOpacity * 100} min={10} max={100} onChange={(v) => patch({ bgOpacity: v / 100 })} />
          </>}

          <Slider label={t('Outline')} value={o.outline * 100} min={0} max={30} onChange={(v) => patch({ outline: v / 100 })} />
          {o.outline > 0 && <Swatches label={t('Outline color')} value={o.outlineColor} onChange={(outlineColor) => patch({ outlineColor })} />}
          <label className="studio__check"><input type="checkbox" checked={o.shadow} onChange={(e) => patch({ shadow: e.target.checked })} /> {t('Shadow')}</label>

          <div className="row studio__save">
            <Button variant="primary" onClick={() => { onSave(o.text.trim() ? o : undefined); onClose() }}>{t('Save')}</Button>
            {value && <Button onClick={() => { onSave(undefined); onClose() }}>{t('Remove text')}</Button>}
          </div>
        </div>
      </div>
    </Modal>
  )
}

/** Drag the handle to compare the picture an edit started from with its result. */
export function Compare({ before, after, onClose }: { before: string; after: string; onClose: () => void }) {
  const { t } = useI18n()
  const [at, setAt] = useState(50)
  return (
    <Modal open onClose={onClose} title={t('Before and after')} wide>
      {/* The frame follows the result; the original is fitted into the same box. */}
      <div className="compare" dir="ltr">
        <img src={after} alt={t('After')} />
        <img src={before} alt={t('Before')} className="compare__before" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
        <span className="compare__line" style={{ left: `${at}%` }} aria-hidden="true" />
        <span className="chip compare__tag compare__tag--before">{t('Before')}</span>
        <span className="chip compare__tag compare__tag--after">{t('After')}</span>
        <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={t('Before and after')} />
      </div>
    </Modal>
  )
}
