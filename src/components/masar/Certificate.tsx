import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TrackId } from '../../data/masar'
import type { Lang } from '../../i18n'

/**
 * The Masar certificate artwork (A4 landscape, 1123 × 794 design px). All the text on it comes from data:
 * the learner's name, the completion date and the certificate number are props; everything else is fixed per course and language.
 */
export const CERT_W = 1123
export const CERT_H = 794

const TEXT = {
  en: { eyebrow: 'Masar · Learning Path', title: 'Certificate of Completion', lead: 'This certificate is proudly presented to', body: 'for successfully completing all the lessons and quizzes of the',
        l: '10 Lessons', q: '10 Quizzes', datelab: 'Date of completion', role: 'CEO', idlabel: 'Certificate No.' },
  ar: { eyebrow: 'مسار · مسار التعلّم', title: 'شهادة إتمام', lead: 'تُمنح هذه الشهادة بكل فخر إلى', body: 'تقديرًا لإتمام جميع دروس واختبارات كورس',
        l: '10 دروس', q: '10 اختبارات', datelab: 'تاريخ الإتمام', role: 'الرئيس التنفيذي', idlabel: 'رقم الشهادة' },
}
const COURSE: Record<TrackId, { icon: string; acc: string; light: string; ink: string; en: [string, string]; ar: [string, string] }> = {
  cs: { icon: 'globe', acc: '#015fff', light: '#8cb6ff', ink: '#fff', en: ['Computer Science', 'Explore how computers, software, and networks work.'], ar: ['علوم الحاسب', 'اكتشف كيف تعمل الحواسيب والبرمجيات والشبكات.'] },
  python: { icon: 'brain', acc: '#f9ab00', light: '#fbd98a', ink: '#101418', en: ['Python', 'Learn Python fundamentals and put them into practice.'], ar: ['بايثون', 'تعلّم أساسيات بايثون وطبّقها خطوةً بعد خطوة.'] },
  js: { icon: 'code', acc: '#db3a2f', light: '#f4a9a3', ink: '#fff', en: ['JavaScript', 'From your first program to interactive websites and apps.'], ar: ['جافاسكريبت', 'من أول برنامج إلى صفحات الويب والتطبيقات التفاعلية.'] },
}

/** DD / MM / YYYY with Latin digits, from the viewer's local calendar day. */
export function certDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'DD / MM / YYYY'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())} / ${p(d.getMonth() + 1)} / ${d.getFullYear()}`
}

export interface CertificateData { track: TrackId; name: string; date: string; certNo: string }

export const Certificate = forwardRef<HTMLDivElement, CertificateData & { lang: Lang; reveal?: boolean }>(function Certificate({ track, lang, name, date, certNo, reveal }, ref) {
  const t = TEXT[lang]
  const c = COURSE[track]
  const nameRef = useRef<HTMLDivElement>(null)

  // Long names shrink until they fit inside the frame; recomputed once the fonts are really loaded.
  const fit = () => {
    const el = nameRef.current
    if (!el) return
    el.style.fontSize = ''
    let fs = parseFloat(getComputedStyle(el).fontSize)
    while (el.scrollWidth > 800 && fs > 20) { fs -= 2; el.style.fontSize = `${fs}px` }
  }
  useLayoutEffect(fit, [name, lang])
  useEffect(() => { let on = true; void document.fonts?.ready.then(() => { if (on) fit() }); return () => { on = false } }, [name, lang])

  const style = { '--acc': c.acc, '--acc-light': c.light, '--acc-ink': c.ink } as React.CSSProperties
  return (
    <div ref={ref} className={`cf ${reveal ? 'cf--reveal' : ''}`} data-lang={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} style={style}>
      <div className="cf-grid" />
      <div className="cf-frame">
        <div className="cf-bars"><i /><i /><i /><i /></div>
        <span className="cf-corner cf-c1" /><span className="cf-corner cf-c2" /><span className="cf-corner cf-c3" /><span className="cf-corner cf-c4" />

        <div className="cf-top">
          <div className="cf-logo"><img src="/pixel/flag.png" alt="" /><span>Forked Learn</span></div>
          <div className="cf-id">{t.idlabel} <b>{certNo}</b></div>
        </div>

        <div className="cf-main">
          <div className="cf-eyebrow"><img src="/pixel/masar.png" alt="" /><span>{t.eyebrow}</span></div>
          <h1 className="cf-title">{t.title}</h1>
          <p className="cf-lead">{t.lead}</p>
          <div className="cf-name" ref={nameRef} dir="auto">{name}</div>
          <div className="cf-neon" />
          <p className="cf-body">{t.body}</p>
          <div className="cf-course">
            <img src={`/pixel/${c.icon}.png`} alt="" />
            <div><h2>{c[lang][0]}</h2><p>{c[lang][1]}</p></div>
            <div className="cf-chips"><span className="cf-chip">{t.l}</span><span className="cf-chip">{t.q}</span></div>
          </div>
        </div>

        <div className="cf-foot">
          <div className="cf-sign">
            <div className="cf-val" dir="ltr">{date}</div>
            <div className="cf-rule" />
            <div className="cf-lab">{t.datelab}</div>
          </div>
          <div className="cf-seal"><img src="/pixel/trophy.png" alt="" /><img className="cf-star cf-s1" src="/pixel/star.png" alt="" /><img className="cf-star cf-s2" src="/pixel/star.png" alt="" /></div>
          <div className="cf-sign">
            <div className="cf-val"><img src="/cert/signature.png" alt="" /></div>
            <div className="cf-rule" />
            <div className="cf-who">Youssef Eltayel</div>
            <div className="cf-role">{t.role}</div>
          </div>
        </div>

        <img className="cf-deco" src="/pixel/star.png" style={{ width: 34, left: 96, top: 150, transform: 'rotate(-8deg)' }} alt="" />
        <img className="cf-deco" src="/pixel/star.png" style={{ width: 34, right: 96, top: 150, transform: 'rotate(8deg)' }} alt="" />
        <img className="cf-deco" src="/pixel/crown.png" style={{ width: 64, left: 50, top: 300, transform: 'rotate(-10deg)' }} alt="" />
        <img className="cf-deco" src="/pixel/rocket.png" style={{ width: 78, right: 44, top: 290 }} alt="" />
        <span className="cf-sq" style={{ background: 'var(--cyan)', left: 62, top: 430 }} />
        <span className="cf-sq" style={{ background: 'var(--magenta)', left: 92, top: 456 }} />
        <span className="cf-sq" style={{ background: 'var(--yellow)', right: 70, top: 446 }} />
        <span className="cf-sq" style={{ background: 'var(--green)', right: 104, top: 422 }} />
        <div className="cf-grass" />
      </div>
    </div>
  )
})

/** Scales the certificate to the width of its container (it is always laid out at 1123 × 794 first, so nothing reflows). */
export function CertificateFit(props: CertificateData & { lang: Lang; reveal?: boolean; className?: string }) {
  const { className = '', ...rest } = props
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.5)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const on = () => setScale(el.clientWidth / CERT_W)
    on()
    const ro = new ResizeObserver(on)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className={`cf-fit ${className}`}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0, width: CERT_W, height: CERT_H }}>
        <Certificate key={`${rest.lang}-${rest.reveal ? 'r' : 's'}`} {...rest} />
      </div>
    </div>
  )
}
