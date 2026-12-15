import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useI18n } from '../../i18n'
import type { Slide } from '../../utils/office'

/** Slide-by-slide preview: title, bullets and text of each slide (layout and artwork of an uploaded deck are not reproduced). */
export function SlidesView({ slides }: { slides: Slide[] }) {
  const { t } = useI18n()
  const [i, setI] = useState(0)
  if (!slides.length) return <p className="fv-note">{t('This presentation has no slides.')}</p>
  const n = Math.min(i, slides.length - 1)
  const s = slides[n]
  const title = slides.length > 0 && n === 0 && !s.bullets.length
  return (
    <div className="sl">
      <div className="sl-stage">
        <article className={`sl-slide ${title ? 'is-title' : ''}`} dir="auto" aria-live="polite">
          <h3>{s.title || `${t('Slide')} ${n + 1}`}</h3>
          {s.body.map((b, k) => <p key={k}>{b}</p>)}
          {s.bullets.length > 0 && <ul>{s.bullets.map((b, k) => <li key={k}>{b}</li>)}</ul>}
        </article>
      </div>
      <div className="fv-pager">
        <button type="button" className="icon-btn" disabled={n === 0} onClick={() => setI(n - 1)} aria-label={t('Previous slide')}><ChevronLeft size={15} /></button>
        <span className="mono">{n + 1} / {slides.length}</span>
        <button type="button" className="icon-btn" disabled={n >= slides.length - 1} onClick={() => setI(n + 1)} aria-label={t('Next slide')}><ChevronRight size={15} /></button>
      </div>
      <div className="sl-strip" role="tablist" aria-label={t('Slides')}>
        {slides.map((x, k) => <button key={k} type="button" role="tab" aria-selected={k === n} className={k === n ? 'is-on' : ''} onClick={() => setI(k)} dir="auto"><b>{k + 1}</b><span>{x.title || '…'}</span></button>)}
      </div>
    </div>
  )
}
