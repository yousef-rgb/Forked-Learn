import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { RES_CATS, RESOURCES, type ResCat } from '../data/resources'
import { useI18n } from '../i18n'

/** Dashboard page body: the 100 best free learning resources, filterable by topic. Links open in a new tab. */
export function Resources() {
  const { t, lang } = useI18n()
  const [cat, setCat] = useState<ResCat | 'all'>('all')
  const ar = lang === 'ar'
  const list = RESOURCES.map((r, i) => ({ ...r, n: i + 1 })).filter((r) => cat === 'all' || r.cat === cat)
  return (
    <>
      <div className="res__filters" role="group" aria-label={t('Filter resources')}>
        <button type="button" className={`res__pill ${cat === 'all' ? 'is-on' : ''}`} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>{t('All')} ({RESOURCES.length})</button>
        {RES_CATS.map((c) => (
          <button key={c.id} type="button" className={`res__pill ${cat === c.id ? 'is-on' : ''}`} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{ar ? c.ar : c.en}</button>
        ))}
      </div>
      <ul className="res__grid">
        {list.map((r) => (
          <li key={r.url} className="res__item">
            <a className="res__card" href={r.url} target="_blank" rel="noopener noreferrer">
              <span className="res__top"><span className="res__num mono" aria-hidden="true">{String(r.n).padStart(2, '0')}</span><span className="chip chip--green">{t('Free')}</span></span>
              <strong className="res__name" dir="ltr">{r.name}</strong>
              <span className="res__type">{ar ? r.type.ar : r.type.en}</span>
              <span className="res__desc">{ar ? r.ar : r.en}</span>
              <span className="res__go">{t('Open resource')} <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> ({t('opens in a new tab')})</span></span>
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}
