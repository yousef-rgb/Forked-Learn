import { useMemo, useState } from 'react'
import { Check, Plus, Search } from 'lucide-react'
import { useI18n } from '../i18n'
import { DOMAINS, JS_PACKAGES, PY_PACKAGES, type PkgDomain } from './packages'
import type { LabLang } from './templates'

interface Row { key: string; name: string; domain: PkgDomain; text: string; how: string; snippet: string }

/** Browse the packages Code Lab can load, and add the import line to the editor. Nothing is installed here: packages load when the code runs. */
export function PackagesPanel({ lang, code, onInsert }: { lang: LabLang; code: string; onInsert: (snippet: string) => void }) {
  const { t, lang: ui } = useI18n()
  const [q, setQ] = useState('')
  const [dom, setDom] = useState<PkgDomain | 'all'>('all')

  const rows = useMemo<Row[]>(() => (lang === 'python'
    ? PY_PACKAGES.map((p) => ({ key: p.module, name: p.dist, domain: p.domain, text: ui === 'ar' ? p.ar : p.en, how: p.src === 'pyodide' ? t('Built for Pyodide') : p.src === 'builtin' ? t('Built in') : t('PyPI · micropip'), snippet: p.snippet }))
    : JS_PACKAGES.map((p) => ({ key: p.name, name: p.name, domain: p.domain, text: ui === 'ar' ? p.ar : p.en, how: t('npm · jsDelivr'), snippet: p.snippet }))), [lang, ui, t])

  const domains = useMemo(() => DOMAINS.filter((d) => rows.some((r) => r.domain === d.id)), [rows])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => (dom === 'all' || r.domain === dom) && (!s || r.name.toLowerCase().includes(s) || r.key.toLowerCase().includes(s) || r.text.toLowerCase().includes(s)))
  }, [rows, q, dom])

  return (
    <div className="pk">
      <p className="pk__note">
        {lang === 'python'
          ? t('Packages load by themselves from your import lines. For any other pure-Python package from PyPI, add a line such as  # pip: tabulate  at the top. PyTorch, TensorFlow and Transformers cannot run in the browser: use scikit-learn or XGBoost here, or TensorFlow.js in JavaScript. Pictures: plt.show() or show(image).')
          : t('Write normal import lines: packages load from jsDelivr when you run. Any npm package that works in a browser can be used; packages that need Node.js (fs, net…) cannot. Pictures: createCanvas() then await show(canvas).')}{' '}
        {t('The first load needs internet; later runs use the browser cache.')}
      </p>
      <div className="pk__tools">
        <label className="pk__search"><Search size={16} aria-hidden="true" /><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search packages…')} aria-label={t('Search packages…')} /></label>
        <div className="pk__chips" role="group" aria-label={t('Field')}>
          <button type="button" className={`chip ${dom === 'all' ? 'chip--done' : 'chip--soft'}`} aria-pressed={dom === 'all'} onClick={() => setDom('all')}>{t('All')}</button>
          {domains.map((d) => <button key={d.id} type="button" className={`chip ${dom === d.id ? 'chip--done' : 'chip--soft'}`} aria-pressed={dom === d.id} onClick={() => setDom(d.id)}>{ui === 'ar' ? d.ar : d.en}</button>)}
        </div>
      </div>
      <ul className="pk__list">
        {shown.map((r) => {
          const has = code.includes(r.snippet)
          return (
            <li key={r.key} className="pk__item">
              <div className="pk__main">
                <span className="pk__name mono" dir="ltr">{r.name}</span>
                <span className="pk__how chip chip--soft">{r.how}</span>
                <span className="pk__desc">{r.text}</span>
              </div>
              <button type="button" className="btn btn--sm" disabled={has} onClick={() => onInsert(r.snippet)} aria-label={`${t('Add import')}: ${r.name}`}>{has ? <Check size={14} /> : <Plus size={14} />}{has ? t('Added') : t('Add import')}</button>
            </li>
          )
        })}
        {shown.length === 0 && <li className="pk__empty">{t('No packages match your search.')}</li>}
      </ul>
    </div>
  )
}
