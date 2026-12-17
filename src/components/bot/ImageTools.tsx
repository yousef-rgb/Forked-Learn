import { useEffect, useState } from 'react'
import { useComposed } from '../../services/composeImage'
import { MAX_OVERLAY_TEXT, newOverlay, type Overlay } from '../../services/studio'
import { Button, Modal } from '../ui'
import { useI18n } from '../../i18n'

const COLORS = ['#ffffff', '#0b1020', '#ffd23f', '#2563ff', '#e5484d', '#1fa971']

/** Write Arabic (or any) words over a picture; the preview is exactly what gets downloaded and shared. */
export function TextEditor({ url, value, onSave, onClose }: { url: string; value?: Overlay; onSave: (o: Overlay | undefined) => void; onClose: () => void }) {
  const { t } = useI18n()
  const [o, setO] = useState<Overlay>(() => value ?? newOverlay())
  const [shown, setShown] = useState(o)
  // Redraw shortly after the last change, not on every keystroke.
  useEffect(() => { const id = window.setTimeout(() => setShown(o), 150); return () => window.clearTimeout(id) }, [o])
  const preview = useComposed(url, shown)
  const set = <K extends keyof Overlay>(k: K, v: Overlay[K]) => setO((x) => ({ ...x, [k]: v }))
  return (
    <Modal open onClose={onClose} title={t('Write on image')} wide>
      <div className="studio">
        <img className="studio__preview" src={preview} alt={t('Preview')} />
        <div className="studio__form">
          <label className="field"><span>{t('Text')}</span>
            <textarea className="input" dir="auto" rows={2} value={o.text} maxLength={MAX_OVERLAY_TEXT} onChange={(e) => set('text', e.target.value)} />
          </label>
          <label className="field"><span>{t('Position')}</span><input type="range" min={5} max={95} value={Math.round(o.y * 100)} onChange={(e) => set('y', Number(e.target.value) / 100)} /></label>
          <label className="field"><span>{t('Text size')}</span><input type="range" min={3} max={20} value={Math.round(o.size * 100)} onChange={(e) => set('size', Number(e.target.value) / 100)} /></label>
          <div className="field"><span>{t('Color')}</span>
            <div className="studio__colors" role="radiogroup" aria-label={t('Color')}>
              {COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={o.color === c} aria-label={c} className={o.color === c ? 'is-on' : ''} style={{ background: c }} onClick={() => set('color', c)} />)}
            </div>
          </div>
          <div className="seg" role="radiogroup" aria-label={t('Font')}>
            {(['heading', 'body'] as const).map((f) => <button key={f} type="button" role="radio" aria-checked={o.font === f} className={o.font === f ? 'is-on' : ''} onClick={() => set('font', f)}>{f === 'heading' ? t('Title font') : t('Body font')}</button>)}
          </div>
          <label className="studio__check"><input type="checkbox" checked={o.band} onChange={(e) => set('band', e.target.checked)} /> {t('Band behind the text')}</label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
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
