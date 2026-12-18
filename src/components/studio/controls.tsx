import { MAX_OVERLAY_TEXT, TEXT_DESIGNS, type Overlay } from '../../services/studio'
import { useI18n } from '../../i18n'

export const COLORS = ['#ffffff', '#0b1020', '#ffd23f', '#2563ff', '#e5484d', '#1fa971', '#ff5fd2', '#7df9ff']

export function Swatches({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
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

export function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    // Sliders run left to right in both languages, so "right" on the control is "right" on the picture.
    <label className="field"><span>{label}</span><input type="range" dir="ltr" min={min} max={max} value={Math.round(value)} onChange={(e) => onChange(Number(e.target.value))} /></label>
  )
}

export function Seg<V extends string>({ label, current, options, pick }: { label: string; current: V; options: [V, string][]; pick: (v: V) => void }) {
  const { t } = useI18n()
  return (
    <div className="field"><span>{label}</span>
      <div className="seg studio__seg" role="radiogroup" aria-label={label}>
        {options.map(([v, name]) => <button key={v} type="button" role="radio" aria-checked={current === v} className={current === v ? 'is-on' : ''} onClick={() => pick(v)}>{t(name)}</button>)}
      </div>
    </div>
  )
}

/** Everything that styles a piece of text. The chat editor and the studio page share it. */
export function TextControls({ o, patch, position = true }: { o: Overlay; patch: (p: Partial<Overlay>) => void; position?: boolean }) {
  const { t } = useI18n()
  return (
    <>
      <label className="field"><span>{t('Text')}</span>
        <textarea className="input" dir="auto" rows={2} value={o.text} maxLength={MAX_OVERLAY_TEXT} onChange={(e) => patch({ text: e.target.value })} />
      </label>
      <div className="field"><span>{t('Design')}</span>
        <div className="studio__designs">
          {TEXT_DESIGNS.map((d) => <button key={d.id} type="button" className="chip" onClick={() => patch(d.style)}>{t(d.label)}</button>)}
        </div>
      </div>
      <Seg label={t('Font')} current={o.font} options={[['heading', 'Title font'], ['body', 'Body font']]} pick={(font) => patch({ font })} />
      {position && <>
        <Slider label={t('Horizontal position')} value={o.x * 100} min={0} max={100} onChange={(v) => patch({ x: v / 100 })} />
        <Slider label={t('Vertical position')} value={o.y * 100} min={0} max={100} onChange={(v) => patch({ y: v / 100 })} />
      </>}
      <Slider label={t('Text size')} value={o.size * 100} min={3} max={25} onChange={(v) => patch({ size: v / 100 })} />
      <Slider label={t('Line width')} value={o.width * 100} min={30} max={100} onChange={(v) => patch({ width: v / 100 })} />
      <Slider label={t('Rotation')} value={o.rotate} min={-45} max={45} onChange={(v) => patch({ rotate: v })} />

      <Swatches label={t('Text color')} value={o.color} onChange={(color) => patch({ color })} />
      <label className="studio__check"><input type="checkbox" checked={!!o.color2} onChange={(e) => patch({ color2: e.target.checked ? (o.color === '#ffd23f' ? '#e5484d' : '#ffd23f') : undefined })} /> {t('Gradient')}</label>
      {o.color2 && <>
        <Swatches label={t('Second color')} value={o.color2} onChange={(color2) => patch({ color2 })} />
        <Seg label={t('Gradient direction')} current={o.direction} options={[['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['diagonal', 'Diagonal']]} pick={(direction) => patch({ direction })} />
      </>}

      <Seg label={t('Background')} current={o.bg} options={[['none', 'None'], ['band', 'Band'], ['box', 'Box']]} pick={(bg) => patch({ bg })} />
      {o.bg !== 'none' && <>
        <Swatches label={t('Background color')} value={o.bgColor} onChange={(bgColor) => patch({ bgColor })} />
        <Slider label={t('Background opacity')} value={o.bgOpacity * 100} min={10} max={100} onChange={(v) => patch({ bgOpacity: v / 100 })} />
      </>}

      <Slider label={t('Outline')} value={o.outline * 100} min={0} max={30} onChange={(v) => patch({ outline: v / 100 })} />
      {o.outline > 0 && <Swatches label={t('Outline color')} value={o.outlineColor} onChange={(outlineColor) => patch({ outlineColor })} />}
      <label className="studio__check"><input type="checkbox" checked={o.shadow} onChange={(e) => patch({ shadow: e.target.checked })} /> {t('Shadow')}</label>
    </>
  )
}
